# Backend Execution Design — Torveth
**Status:** Backend assignment — **v1.2.3** (v1.2.3 targeted consistency remediation applied; awaiting Product implementation-readiness approval — **not approved for implementation**)
**Date:** 2026-12-29
**Scope:** Run, Test Execution, Test Attempt, retry, timeout, cancellation, evidence persistence (Brief §3.4, §7)
**Repository evidence base:** `origin/main` @ `e7f7846`

## 1. Execution flow end-to-end

```
POST P/runs (task + published version [+ cycle, timeout override], Idempotency-Key)
  → validate: version immutable (existing), task run-eligible (Domain Design §2.2: archived=false and
              status IN open/in_progress/ready_for_qa/in_qa; qa_complete requires explicit Reopen),
              cycle same-task & planned|active, override permitted by workflow config
  → lock order (Domain Design §3.2, ADR-017): lock task FOR SHARE (step 1, eligibility vs concurrent
              transition), then lock cycle FOR UPDATE (step 3) if cycle present (no run advisory lock for a new Run)
  → insert runs row (task, timeout_seconds) + projection PENDING_START
    + optional 'assigned' run_cycle_assignments event in the SAME transaction
    + audit run.start
  → dispatch Temporal RunDAGV4 (existing dispatch.go, REJECT_DUPLICATE)
  → plan snapshot (existing runs.plan jsonb) freezes, per test-producing node:
      test case id + concrete version (suite members resolved at start — PD-TV-5),
      evidence policy, timeout source
Test-producing nodes:
  → ensure execution + attempt 1 ATOMICALLY (one transaction): test_executions row
    (UNIQUE(run,test_case,test_case_version); deduplicated when multiple suite members resolve to the
    same (case, version)) + test_attempts(attempt_no=1, status='queued', NO outcome)
    (an Execution with zero Attempts never exists — P0-9)
  → job on runner (existing gateway lease) or manual activity
  → attempt lifecycle transitions (§3); completion records outcome + recomputes finality in the same
    transaction (§4)
Reconcile loop (existing internal/control/reconcile.go) keeps projections aligned; product tables
remain the system of record (ADR-002).
```

## 2. Run ↔ Task/Cycle binding

- `runs.task` is required for new runs and FK-checked (`017`); legacy runs keep `task=NULL`. `runs.timeout_seconds` set at insert only. **`runs` is never updated** (existing `pinned` trigger); cancel/timeout/orchestration reasons live in `run_events` and `projections`.
- **Task eligibility** (P0-2): run start allowed only when `archived=false` and `status IN ('open','in_progress','ready_for_qa','in_qa')`; `qa_complete` → 422 `task.run_ineligible` (`reason:"qa_complete"`) until explicit reopen; `draft`, `on_hold`, archived → 422 with reason; `cancelled` → 409 `task.terminal`. The eligibility check is done under `SELECT ... FOR SHARE` on the task row (global lock order step 1, Domain Design §3.2); transitions take `FOR UPDATE` (step 1 only).
- **Cycle membership is event-only** (ADR-003). No `runs.test_cycle` column; the current cycle derives from the unique unrevoked `assigned` event (view `run_current_cycle`).
- **Cycle completion and assignment race (P0-1, R1):** every Run/Cycle operation follows the single global lock order — (1) Task row `FOR SHARE` (Task transitions take `FOR UPDATE` only), (2) Run membership advisory lock (assign/reassign/revoke only), (3) Cycle row(s) `FOR UPDATE` in ascending id order (source + destination for reassignment). Completion takes Task `FOR SHARE` then its Cycle row `FOR UPDATE` and checks member Runs after the lock. The `enforce_open_cycle` trigger takes `FOR SHARE` on the Cycle row and rejects inserts into a closed Cycle. Full order table, per-operation pseudocode and the 12-row concurrency scenario matrix: Domain Design §3.2, ADR-017.
- Terminal Runs may be assigned to a Cycle (PD-RC-2). Cycle completion is blocked while any currently-assigned Run is non-terminal (PD-RC-6); the check runs in the completion transaction after the Cycle lock, against `run_current_cycle` joined to `projections` (`COMPLETED`, `FAILED`, `CANCELLED` are terminal). Completion with unresolved Failures requires explicit acknowledgment (`acknowledge_unresolved`).
- **Run–Cycle assignment is allowed on a `qa_complete` Task** (it starts no Run and no Attempt); it is rejected only when the Task is `cancelled` or archived.

## 3. Attempt lifecycle

State machine: `queued → running → completed`; `queued|running → cancelled`.

- **Creation/start require no outcome.** `outcome` is NULL until completion (DB CHECK: `status='completed' ⇔ outcome IS NOT NULL`).
- Sanctioned updates while queued/running: `status, started_at, context, evidence_complete, evidence_override_*`. Completion additionally sets `outcome, error_kind, ended_at` (CHECK: `outcome='error' ⇔ error_kind IS NOT NULL`).
- **Immutability point:** once `status` is `completed` or `cancelled`, the row is frozen by `guard_attempt_update()`; nothing about a terminal attempt is ever overwritten (Domain Model 4.10).
- **At most one active attempt per execution** (partial unique index `one_active_attempt`).
- Full retry history preserved per attempt: retry reason, typed actor, timestamps, execution method, environment/runner context, evidence via `evidence(scope_kind='attempt')`.
- Attempt state and outcome are queryable after process restart because every fact is committed to PostgreSQL transactionally before the caller is acknowledged.

## 4. Test Execution finality (ADR-015)

- **Latest completed Attempt / latest completed outcome:** highest `attempt_no` with `status='completed'` and its outcome — exposed as informational/historical fields.
- **Latest active Attempt:** highest `attempt_no` with `status IN ('queued','running')`, or NULL.
- **Execution lifecycle:** `test_executions.lifecycle` — `in_progress` while any attempt is queued/running, else `finalized`.
- **Finalized outcome:** `final_outcome`, set once per finalization per the single rule (Domain Design §5.1): cancelled attempts are skipped; a new retry re-opens the execution to `in_progress` and prior finalization survives in attempt history + audit.
- **PD-FC-1 (all-cancelled executions) is OPEN:** the schema constrains only `in_progress ⇒ final_outcome IS NULL` and `finalized ⇔ finalized_at IS NOT NULL`; the finality branch, the `final_outcome NOT NULL` CHECK, the API shape and tests for all-cancelled executions are **not frozen** until Product ratifies (open-decisions doc §1). No other part of this design depends on the option.
- **API contract guarantee:** execution responses always carry `lifecycle`, `final_outcome`, `latest_completed_attempt`/`latest_completed_outcome`, and `latest_active_attempt` as explicit fields — Frontend never infers finality from attempt ordering (contracts §5).
- While a retry is queued/running: previous attempt results are preserved and readable; the previous completed outcome is exposed **only** as latest-completed information; `final_outcome` is NULL with `lifecycle='in_progress'`.

## 5. Retry semantics (PD-RS-1…7)

| Mechanism | In v1? | Scope | Effect | Persistence |
|---|---|---|---|---|
| **Temporal activity retry** (existing `RetryPolicy{MaximumAttempts:3}`) | ✔ unchanged | transient infrastructure calls inside a node | re-executes an activity; **never reported as a Test Attempt** (PD-RS-5) | Temporal history + job error records only |
| **Test Attempt retry** (`POST /test-executions/{e}/attempts`) | ✔ | product-level re-execution of a logical execution | creates `attempt_no+1` under the same Execution and same Run (PD-RS-1) | durable immutable `test_attempts` row + audit `attempt.retry` |
| **Full Workflow rerun** (`POST P/runs`, new Idempotency-Key) | ✔ | new execution of a workflow version | creates a **separate Workflow Run** (PD-RS-2); prior run untouched | new immutable `runs` row |
| **Automatic Run-level retry creating a new Run** | ✘ out of scope (PD-RS-3/4) | — | no automatic child-Run behavior, no `runs.retry_policy` | — |

**Retry concurrency (P1-1, ADR-021):** the create-attempt transaction locks the execution row `FOR UPDATE`; if an active attempt exists → 409 `attempt.active_exists` (body names it); otherwise allocates `attempt_no = max+1` and inserts `queued` (re-opening a finalized execution in the same transaction). `UNIQUE(test_execution, attempt_no)` and `one_active_attempt` are the database guards. The attempt commits **before** any Temporal start; Temporal start failure leaves the attempt `queued` and reconcile retries the start (PostgreSQL is the source of truth; Temporal never rolls back a committed attempt). Idempotency-Key replay returns the stored attempt.

## 6. Timeout, cancellation, orchestration failure, runner loss (P0-9)

| Event | Attempts | Executions | Run / projection | Failure |
|---|---|---|---|---|
| 1. Run timeout before any Attempt starts | none (no execution exists) | none | projection `FAILED`, `run_events` `{"reason":"run_timeout"}`, audit `run.timeout` | none |
| 2. Run timeout while an Attempt is active | active attempt → `cancelled`, no outcome | finality rule (prior completed attempt → its outcome; none → PD-FC-1) | projection `FAILED`, `run_events` `run_timeout` | none auto-created |
| 3. Run timeout after some Executions finalized, others not | active attempts cancelled | finalized keep `final_outcome`; unfinalized finalize per rule | as case 2 | none |
| 4. Runner unavailable (job lease expiry → `OUTCOME_UNKNOWN`) | active attempt → `completed`, `outcome='error'`, `error_kind='infrastructure'` + system rationale | finality rule | job `OUTCOME_UNKNOWN`; reconcile | Failure may be auto-created: `runner_tool_failure`, `confirmed=false` (diagnosable) |
| 5. Temporal orchestration failure | active attempts cancelled (no outcome) | finality rule | projection `FAILED`, `run_events` `{"reason":"orchestration_failure"}` | none |
| 6. User cancels Run | active attempts cancelled | finality rule | existing `cancel.go` path; `run_events` `{"reason":"cancelled_by_user","cancel_reason":…}` | none |

**Rules:** a Run-level timeout/cancel/orchestration failure is a **Run orchestration failure**, recorded on the Run (projection + `run_events`), never as a synthetic Test Attempt, never as a Test Execution outcome, and never as a product Failure classification. An **Attempt infrastructure error** (`outcome='error'`, mandatory `error_kind`) is a real attempt outcome. A **Test Failure** is `outcome='failed'` (or `error` with a diagnosable cause) and is the only thing that may create a Failure record; a **Product Failure Classification** is a human-confirmed classification on a Failure record. Run detail exposes `terminal_reason` derived from `run_events` (`runs` is never updated).

- **Node-level (existing):** per-node `timeout_seconds`, job lease `expires_at` with expiry sweep; expired RUNNING jobs → `OUTCOME_UNKNOWN`.
- **Run-level (new):** `runs.timeout_seconds` (1–86400). Enforced by the reconcile loop: non-terminal projection past `started_at + timeout` → the Run-timeout transaction above (projection `FAILED`, `run_events`, active attempts cancelled, Temporal cancel).
- **Precedence (PD-RS-6):** explicit Run override > Workflow default (`versions.config`) > none (no system default). Overrides accepted only when the workflow configuration permits them (422 `run.override_denied`); the run detail reports `{timeout_seconds, source}` with `source ∈ {"override","workflow","none"}` and `timeout_seconds: null` when `none`.

## 7. Cancellation

Existing behavior retained (`internal/control/cancel.go` **[Verified]**):
1. Idempotent: re-cancel returns the current state (`CANCELLED`/`CANCELLING`).
2. Transactional: queued jobs → `CANCELLED`; running jobs → `OUTCOME_UNKNOWN`; `run_events` row appended; projection → `CANCELLING`; Temporal cancel in reconcile; terminal `CANCELLED` recorded by reconcile.
3. New: optional `reason` stored in the `run_events.report` row (never on immutable `runs`); actor + reason audited (`run.cancel`).
4. Attempts in `queued|running` at cancellation are transitioned to `status='cancelled'` (no outcome); completed outcomes and evidence remain queryable. Pending Manual Activities and Approvals are marked cancelled with actor/timestamp/reason.
5. Executions finalize per the finality rule (no synthetic outcome).

## 8. Correctness checklist (Brief §7)

| Requirement | Verdict | Mechanism |
|---|---|---|
| Run binds immutable Workflow Version | Existing | `runs` FK + `versions` trigger (`003_runs.sql`, `002_registry.sql`) |
| Test Execution binds immutable Test Case Version | New | composite FK to trigger-protected `test_case_versions` (`018`) |
| Retry creates a durable new Attempt | New | `test_attempts`, `UNIQUE(test_execution, attempt_no)`, `one_active_attempt`, execution-row lock |
| Attempt outcome/classification queryable after restart | New | all facts in PostgreSQL before ack (ADR-002) |
| Infrastructure errors ≠ product Fail | New | `error` outcome + mandatory `error_kind`; excluded from all product-Fail metrics |
| Idempotent, auditable run cancellation | Existing | `cancel.go` + audit `run.cancel` + `run_events` reason |
| Duplicate delivery must not duplicate Attempts/Defects/Decisions | New (guards) | idempotency keys + UNIQUE constraints on every creation path (§9) |
| Retry-safe, resumable evidence upload | New | digest-verified chunk protocol (contracts §7) |
| Server-side state-transition validation | New | single transition-validator package (ADR-008) |
| Server-side authorization | Existing + New grants | capability-first `requireCapability` (ADR-005) |

## 9. Concurrency & idempotency mechanics

- Run start: `UNIQUE(workspace,request_key)` + Temporal `WORKFLOW_ID_REUSE_POLICY_REJECT_DUPLICATE` (existing `dispatch.go`).
- Attempt creation: execution row `FOR UPDATE` + `UNIQUE(test_execution, attempt_no)` + `one_active_attempt` (§5).
- Runner result posts: existing duplicate-result detection extended to complete attempts idempotently; a replayed completion returns the stored outcome.
- Event dedup: all writes from Temporal activities and runner callbacks carry attempt/lease-scoped idempotency keys; replay finds its UNIQUE-guarded row.
- Decision confirmation, defect transitions, review actions, waiver approval: row lock + monotonic sequence; replay returns current; conflicting second actor → 409.
- Evidence upload: chunk-level idempotency + per-part and whole digest verification; orphan sessions GC'd at 24h without creating evidence rows.
- Cycle membership / completion: Cycle row lock + trigger (§2; Domain Design §3.2).

## 10. Waiting for Human

- **Approval gates:** existing Temporal Update path (`internal/control/decide.go`), projection `WAITING_APPROVAL`.
- **Manual Test Activities:** same projection wait, disambiguated by `waiting_kind:'manual_activity'`; a Manual Activity completes without any approval decision.
- The step catalog gains a `manual-test` node kind; the wait mechanism reuses the approval-signal pattern.

## 11. Evidence persistence during execution

- Runner/agent paths attach evidence at **attempt** scope automatically; manual submissions attach at **manual_activity** scope (PD-EV-7) and link the created attempt's evidence at attempt scope.
- Canonical storage is `evidence` + `evidence_parts` (ADR-004); legacy `artifacts` are not used.
- Retention: no automatic expiry; explicit `evidence.expire` / `evidence.delete` (capability `evidence.retention`) remove parts and keep metadata + audit. Historical completeness (`attempt.evidence_complete`) is computed at attempt completion and never recomputed from current binary availability.
- Evidence-incomplete flagging (required evidence missing) is derived (`evidence_policy='required' AND NOT evidence_complete`); overrides need `evidence.override` + reason and are audited.

## 12. Failure persistence during execution

Creation rules per Domain Design §8: failed attempts may auto-create a Failure with initial classification `inconclusive` (never `product_failure`); error attempts create a classified failure only when a diagnosable problem is recorded; inconclusive/blocked attempts never auto-create one. The existing `failure-analyzer` step writes agent **proposal** classifications (`failure.propose`, agent-only); authorized humans confirm or reclassify (`failure.classify`); Outcome and Classification remain separate types. No automatic Defect creation ever occurs (PD-FD-5).

## 13. Orchestration-touching changes (bounded)

1. Typed-output persistence activity gains an optional, idempotent side effect: ensuring the `test_executions` + `test_attempts` rows (execution + attempt 1 atomically) for the node it just executed.
2. `manual-test` step kind in the closed catalog (`internal/steps`) + a wait signal reusing the approval mechanism.
3. Plan snapshot gains the resolved test-case/suite version list + pinned evidence policy + timeout source (additive fields only; legacy plans remain valid).

Everything else (Tasks, Cycles, quality entities, grants, reports) is control-plane tables + endpoints only.
