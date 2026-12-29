# Backend Execution Design — Torveth
**Status:** Backend assignment — v1.2.1 (Final Product Corrections applied; awaiting Product implementation-readiness approval)
**Date:** 2026-12-29
**Scope:** Run, Test Execution, Test Attempt, retry, timeout, cancellation, evidence persistence (Brief §3.4, §7)
**Repository evidence base:** `origin/main` @ `e7f7846`

## 1. Execution flow end-to-end

```
POST P/runs (task + published version [+ cycle, timeout override], Idempotency-Key)
  → validate: version immutable (existing), task run-eligible (PD-TL-2/3),
              cycle same-task & planned|active (PD-RC-5), override permitted by workflow config
  → insert runs row (task, timeout_seconds) + projection PENDING_START
    + optional 'assigned' run_cycle_assignments event in the SAME transaction (PD-RC-1)
    + audit run.start
  → dispatch Temporal RunDAGV4 (existing dispatch.go, REJECT_DUPLICATE)
  → plan snapshot (existing runs.plan jsonb) now freezes, per test-producing node:
      test case id + concrete version (suite members resolved at start — PD-TV-5),
      evidence policy, timeout source
Test-producing nodes:
  → ensure test_executions row (UNIQUE(run,test_case,test_case_version) — deduplicated when multiple suite members resolve to the same (case, version); one logical execution per version per run, Product P0-2) — first attempt created on — first attempt created on
    execution begin (Domain Model 4.9): attempt_no=1, status='queued', NO outcome
  → job on runner (existing gateway lease) or manual activity
  → attempt lifecycle transitions (§3); completion records outcome + recomputes the
    execution's deterministic final projection in the same transaction
Reconcile loop (existing internal/control/reconcile.go) keeps projections aligned;
product tables remain the system of record (ADR-002).
```

## 2. Run ↔ Task/Cycle binding

- `runs.task` is required for new runs and FK-checked (`017`); legacy runs keep `task=NULL`.
- **Cycle membership is event-only** (resolves Review §4.1): no `runs.test_cycle` column; the current cycle derives deterministically from the latest non-revoked `assigned` event (each revocation references the exact assignment event; per-run advisory locking serializes concurrent membership operations; reassignment is one atomic revoke+assign transaction; closed cycles neither receive nor lose membership — full rules in `backend-domain-design.md` §3). The immutable `runs` row is never mutated for membership (PD-RC-7).
- Terminal Runs may be assigned to a Cycle (PD-RC-2) — grouping pre-Cycle runs is a first-class operation.
- Cycle completion is blocked while any currently-assigned Run is non-terminal (PD-RC-6); the check runs in the completion transaction against the derived current-cycle view.

## 3. Attempt lifecycle (revised — resolves Review §4.5)

State machine: `queued → running → completed`; `queued|running → cancelled`.

- **Creation/started require no outcome.** `outcome` is NULL until completion (DB CHECK: `status='completed' ⇔ outcome IS NOT NULL`).
- Sanctioned updates while queued/running: `status, started_at, context, actor columns`. Completion additionally sets `outcome, error_kind, ended_at` (CHECK: `outcome='error' ⇔ error_kind IS NOT NULL`).
- **Immutability point:** once `status` is `completed` or `cancelled`, the row is frozen by the `immutable_attempt_final` trigger; nothing about a terminal attempt is ever overwritten (Domain Model 4.10).
- Full retry history preserved per attempt: retry reason, typed actor, timestamps, execution method, environment/runner context in `context`, evidence via `evidence(scope_kind='attempt')`.
- Attempt state and outcome are **queryable after process restart** because every fact is committed to PostgreSQL transactionally before the caller is acknowledged (Brief §7); the existing reconcile loop restarts in-flight projections without losing completed attempts.

## 4. Test Execution finality (revised per Review v1.2 §2, ADR-015)

The plain `latest_completed_attempt_wins` projection from v1.1 is replaced by an explicit finality model so a previous outcome can never appear final while a retry is running:

- **Latest completed Attempt / latest completed outcome:** highest `attempt_no` with `status='completed'` and its outcome — exposed as informational/historical fields.
- **Latest active Attempt:** highest `attempt_no` with `status IN ('queued','running')`, or NULL.
- **Execution lifecycle:** `test_executions.lifecycle` — `in_progress` while any attempt is queued/running, else `finalized`.
- **Finalized outcome:** `final_outcome`, set exactly once per finalization per the single rule in `backend-domain-design.md` §5 (cancelled attempts are skipped; the all-cancelled branch is an **open Product decision PD-FC-1** — working assumption `'inconclusive'`, not frozen in schema or tests until ratified; a new retry re-opens the execution to `in_progress` and prior finalization survives in attempt history + audit).
- **API contract guarantee:** execution responses always carry `lifecycle`, `final_outcome`, `latest_completed_attempt`/`latest_completed_outcome`, and `latest_active_attempt` as explicit fields — Frontend never infers finality from attempt ordering (contracts §5).
- While a retry is queued/running: previous attempt results are preserved and readable, the previous completed outcome is exposed **only** as latest-completed information, and `final_outcome` is NULL with `lifecycle='in_progress'`.

## 5. Retry semantics (revised per PD-RS-1…7; resolves Review §4.11)

| Mechanism | In v1? | Scope | Effect | Persistence |
|---|---|---|---|---|
| **Temporal activity retry** (existing `RetryPolicy{MaximumAttempts:3}`, `internal/fixture/dag.go:220`, `v4.go:170`) | ✔ unchanged | transient infrastructure calls inside a node | re-executes an activity; **never reported as a Test Attempt** (PD-RS-5) | Temporal history + job error records only |
| **Test Attempt retry** (`POST /test-executions/{e}/attempts`) | ✔ | product-level re-execution of a logical execution | creates `attempt_no+1` under the same Execution and same Run (PD-RS-1) | durable immutable `test_attempts` row + audit `attempt.retry` |
| **Full Workflow rerun** (`POST P/runs`, new Idempotency-Key) | ✔ | new execution of a workflow version | creates a **separate Workflow Run** (PD-RS-2); prior run untouched | new immutable `runs` row |
| **Automatic Run-level retry creating a new Run** | ✘ out of scope (PD-RS-3/4) | — | removed from v1.0's design: no automatic child-Run behavior, no `runs.retry_policy` column | — |

Retrying a failed workflow step (Temporal activity retry) does not create a Test Attempt; a Test Attempt is created only when the test itself (re-)executes, via the normal execution path (Domain Model 5.6 invariant).

## 6. Timeout model and precedence (PD-RS-6)

- **Node-level (existing):** per-node `timeout_seconds` (HTTP/triage), job lease `expires_at` with expiry sweep; expired RUNNING jobs → `OUTCOME_UNKNOWN` (`internal/control/jobs.go`, gateway heartbeat checks).
- **Run-level (new, in scope):** `runs.timeout_seconds` (1–86400). Enforced by the reconcile loop: non-terminal projection past `started_at + timeout` → `FAILED` with an infrastructure-classified failure/error record and Temporal cancel.
- **Precedence (documented, single rule):** explicit Run override > Workflow default (persisted in the immutable `versions.config` at publish) > system default (no timeout). Overrides are accepted only when the workflow configuration permits them (422 `run.override_denied` otherwise). The run detail reports the resolved value and its source.

## 7. Cancellation

Existing behavior retained (`internal/control/cancel.go` verified against commit `e7f7846`):
1. Idempotent: re-cancel returns the current state (`CANCELLED`/`CANCELLING`) (Brief §7).
2. Transactional: queued jobs → `CANCELLED`; running jobs → `OUTCOME_UNKNOWN`; `run_events` row appended; projection → `CANCELLING`; Temporal cancel in reconcile; terminal `CANCELLED` recorded by reconcile.
3. New: optional `reason` stored on the run via the existing sanctioned update path; actor + reason audited (`run.cancel`).
4. Attempts in `queued|running` at cancellation are transitioned to `status='cancelled'` (no outcome) — never deleted; completed outcomes and evidence remain queryable.

## 8. Correctness checklist (Brief §7, revised)

| Requirement | Verdict | Mechanism |
|---|---|---|
| Run binds immutable Workflow Version | Existing | `runs` FK + `versions` trigger (`003_runs.sql`, `002_registry.sql`) |
| Test Execution binds immutable Test Case Version | New | composite FK to trigger-protected `test_case_versions` (`018`) |
| Retry creates a durable new Attempt | New | append-only `test_attempts`, UNIQUE(execution, attempt_no) |
| Attempt outcome/classification queryable after restart | New | all facts in PostgreSQL before ack (ADR-002); existing reconcile restarts projections (`internal/control/reconcile_test.go`, `internal/runtime/recovery_test.go` prove the loop discipline) |
| Infrastructure errors ≠ product Fail | New | `error` outcome + mandatory `error_kind`; excluded from all product-Fail metrics |
| Idempotent, auditable run cancellation | Existing | `cancel.go` + audit `run.cancel` |
| Duplicate delivery must not duplicate Attempts/Defects/Decisions | New (guards) | idempotency keys + UNIQUE constraints on every creation path (§9) |
| Retry-safe, resumable evidence upload | New | digest-verified chunk protocol (`backend-api-contracts.md` §7) |
| Server-side state-transition validation | New | single transition-validator package (ADR-008) |
| Server-side authorization | Existing + New grants | `authorize` + `member_grants` capability checks |

*(v1.0's "N/C" classification for restart-queryability is corrected here to **New**: no Test Execution/Failure data persists today — Review §4.10.)*

## 9. Concurrency & idempotency mechanics

- Run start: `UNIQUE(workspace,request_key)` + Temporal `WORKFLOW_ID_REUSE_POLICY_REJECT_DUPLICATE` (existing `dispatch.go`).
- Attempt creation: `UNIQUE(test_execution, attempt_no)` — concurrent duplicate retry produces exactly one `n+1` row; the loser receives the created attempt.
- Runner result posts: existing duplicate-result detection (digest comparison, `internal/control/gateway.go`) extended to complete attempts idempotently; a replayed completion returns the stored outcome.
- Event dedup: all writes from Temporal activities and runner callbacks carry attempt/lease-scoped idempotency keys; replay of an event finds its UNIQUE-guarded row and returns it without duplicating Attempts, Defects, or Decisions.
- Decision confirmation and Waiver approval are state-idempotent (replay returns current; conflicting second actor → 409).
- Evidence upload: chunk-level idempotency + final digest verification; orphan sessions GC'd at 24h without creating evidence rows.

## 10. Waiting for Human

- **Approval gates:** existing Temporal Update path (`internal/control/decide.go`), projection `WAITING_APPROVAL`.
- **Manual Test Activities:** same projection wait, disambiguated by `waiting_kind:'manual_activity'` in the report; assignment/submission APIs in `backend-api-contracts.md` §6; a Manual Activity completes without any approval decision, and an Approval gate exists without a Manual Activity (invariant 10).
- The workflow definition (step catalog) gains a `manual-test` node kind; the wait mechanism reuses the approval-signal pattern.

## 11. Evidence persistence during execution

- Runner/agent paths attach evidence at **attempt** scope automatically (screenshots, logs, API captures) — the most precise scope known at that point.
- Manual submissions attach at **manual_activity** scope (PD-EV-7); the submission transaction links the resulting attempt evidence too.
- Retention: explicit workspace/project policy or no expiry (never the generic 7-day artifact TTL — PD-EV-2/3, `backend-domain-design.md` §7). Binary expiry keeps metadata + audit queryable.
- Evidence-incomplete flagging (required evidence missing) lives on the attempt/activity; overrides need permission + reason and are audited.

## 12. Failure persistence during execution

Creation rules per domain design §8 (PD-FD-2/3/4, corrected by Review v1.2 §3): failed attempts may auto-create a Failure with initial classification `inconclusive` (never `product_failure`); error attempts create a classified failure only when a diagnosable problem is recorded; inconclusive attempts never auto-create one. The existing `failure-analyzer` step writes agent **proposal** classifications (immutable history rows); authorized humans confirm or reclassify via the API; Outcome and Classification remain separate types. No automatic Defect creation ever occurs (PD-FD-5).

## 13. Orchestration-touching changes (bounded)

1. Typed-output persistence activity gains an optional, idempotent side effect: ensuring the `test_executions`/`test_attempts` rows for the node it just executed.
2. `manual-test` step kind in the closed catalog (`internal/steps`) + a wait signal reusing the approval mechanism.
3. Plan snapshot gains the resolved test-case/suite version list + evidence policy + timeout source (additive fields only; legacy plans remain valid — reconcile suite covers both shapes).

Everything else (Tasks, Cycles, quality entities, grants, reports) is control-plane tables + endpoints only and does not touch Temporal code.
