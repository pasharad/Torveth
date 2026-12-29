# Backend Execution Design — Torveth
**Status:** Backend assignment — v1.0 (proposal, pending Product review)
**Date:** 2026-12-29
**Scope:** Run, Test Execution, Test Attempt, retry, timeout, cancellation, evidence persistence (Brief §3.4, §7)

## 1. Execution flow end-to-end

```
POST P/runs (task + version [+ cycle, timeout, retry_policy], Idempotency-Key)
  → validate version immutable + task in project + cycle eligible
  → insert runs row (task/cycle/timeout/retry_policy) + projection PENDING_START + audit
  → dispatch Temporal RunDAGV4 (existing dispatch.go, reject-duplicate)
  → activities execute nodes; typed outputs persisted (existing step_outputs)
Test-producing nodes (test-executor / suite runner):
  → ensure test_executions rows (bind case version snapshot; UNIQUE(run,test_case))
  → create attempt_no=1, run job on runner (existing gateway lease) or manual activity
  → record attempt outcome + evidence refs in same tx; recompute final_outcome
Reconcile loop (existing) keeps projection aligned; product tables remain source of truth.
```

Key change: the **plan snapshot** computed at run start (already `runs.plan jsonb`) now also freezes, per test-producing node: test case id + version (or suite snapshot with concrete member versions), evidence policy, and retry policy defaults. This makes every historical execution reproducible against immutable versions (invariants 1–2).

## 2. Run ↔ Task/Cycle binding

- `runs.task` NOT NULL for new runs; FK to tasks.
- Cycle binding at start or via `run_cycle_assignments` later (see domain design §1.3). Never multiple simultaneous cycles (latest non-revoked assignment is the current; API 409 on second assignment without `replace:true`).
- Task/Cycle status does **not** gate run start beyond the cycle eligibility rule (planned/active), keeping Task work-status and QA disposition separate (Domain Model 5.1).

## 3. Test Execution creation policy

- Executions are created lazily when a run's node begins executing a test case version (first attempt creation) — matching "the first attempt is created when execution begins" (Domain Model 4.9).
- `UNIQUE(run,test_case)` — the same case re-run within the same run yields a new **Attempt**, never a second Execution.
- The bound `test_case_version` is pinned at execution creation and can never change for that execution (FK to immutable versioned rows, both trigger-protected).
- Suite nodes resolve `latest_approved` members **at run start** into the plan snapshot; the snapshot is what executes — historical contents never change (Domain Model 4.7).

## 4. Attempt outcomes & final-outcome policy

- Outcomes: `passed | failed | blocked | skipped | inconclusive | error` (Domain Model 5.6).
- **`error` is infrastructure/tooling only** — runner lease expiry, gateway errors, tool failures. It is recorded on the attempt with `error_kind`, creates a Failure with classification candidates (environment_dependency / runner_tool), and is **excluded from product Fail in every metric** (Pass Rate denominator = final passed + final failed only).
- Final outcome of an Execution = **last terminal attempt** (terminal = any outcome; all attempts retained). Policy documented as `last_terminal_attempt_wins` (metrics `calc_version` embeds it). Each Execution detail response exposes the policy + all attempt outcomes so no history is hidden.
- Evidence-incomplete flag: attempt records `evidence_incomplete=true` when case evidence_policy=`required` and no evidence attached; outcome still recorded (Domain Model 5.8). Override (permission + reason) clears the flag with an audit entry.

## 5. Retry model — three distinct mechanisms

| Mechanism | Scope | What it does | Persistence |
|---|---|---|---|
| **Temporal activity retry** (existing, `MaximumAttempts:3`) | transient infrastructure calls inside a node | re-executes the activity; does **not** create Test Attempts | Temporal history + job/error records |
| **Run-level retry policy** (`runs.retry_policy`, default `{"max_attempts":1}`) | orchestration-level automatic re-dispatch of a failed run, only if workflow config permits | creates a **new Run** (prior run immutable); intended for infra failures | new runs row, audit `run.retry` |
| **Test Attempt retry** (`POST /test-executions/{e}/attempts`) | product-level re-execution of a logical execution | creates `attempt_no+1` under the same Execution and Run | durable `test_attempts` row, audit `attempt.retry` |

The three are never conflated (invariant: workflow orchestration retry ≠ Test Attempt retry — Domain Model 5.6). Retrying a failed workflow step (Temporal) does not create a Test Attempt unless the test itself re-executes, in which case the runner callback records a new attempt via the normal path.

## 6. Timeout model

- Node-level: existing `timeout_seconds` (1–30) for HTTP/triage; job lease `expires_at` for runner work; expired RUNNING jobs → `OUTCOME_UNKNOWN` (existing).
- Run-level: new `runs.timeout_seconds` (≤86400). Enforced by the reconcile loop: if `now() > started_at + timeout` and state non-terminal → projection `FAILED` with `error_kind='timeout'` + Temporal cancel. Default from workflow config; override only where policy allows (422 otherwise).
- Attempt-level: `started_at/ended_at` recorded; runner lease expiry already covers attempt-level enforcement; manual activities use optional `due` (P1 reminders).

## 7. Cancellation

Existing behavior retained and extended (`internal/control/cancel.go`):
1. Idempotent: re-cancel returns current state (CANCELLED/CANCELLING) — ✔ already compliant.
2. Transactional: QUEUED jobs → CANCELLED; RUNNING jobs → OUTCOME_UNKNOWN; run_events row appended; projection → CANCELLING; Temporal cancel in reconcile; terminal CANCELLED recorded by reconcile.
3. New: `reason` stored on run; actor + reason audited (`run.cancel` already audits actor).
4. Cancellation never deletes attempts/executions — partial outcomes remain queryable with their evidence.

## 8. Concurrency & idempotency correctness (Brief §7 checklist)

- Run start: `UNIQUE(workspace,request_key)` + Temporal `REJECT_DUPLICATE` (existing) ✔.
- Attempt creation: `UNIQUE(test_execution,attempt_no)` — concurrent retry double-click produces exactly one winner ✔.
- Runner result posts: existing duplicate-result detection (digest comparison) extended to record idempotently into attempts ✔.
- Duplicate event delivery (Temporal activity replay, runner resends): all product-record writes are keyed (request/attempt/lease ids) with UNIQUE guards; replays return stored state without duplicating Defects/Decisions/Attempts ✔.
- Evidence upload retry-safe: digest-addressed, `UNIQUE` dedup, resumable by redelivering missing parts ✔.
- State transitions validated server-side in shared Go validators (single source, unit-tested) ✔.
- Authorization enforced server-side (`authorize` + permission flags) ✔.
- **Restart safety:** every product fact (attempt outcome, classification, evidence ref) is committed to PostgreSQL in the same transaction as the state change; after process restart, reconcile + these tables fully reconstruct queryable history. Temporal history is never the sole record (Brief §5).

## 9. Waiting for Human

- Existing `WAITING_APPROVAL` projection state + Temporal Update (`decide.go`) reused for **Approval gates**.
- **Manual Test Activity** adds a parallel pause reason: node kind `manual-test` waiting for activity submission (API contracts §6). Projection gains `waiting_kind: approval|manual_activity` (report jsonb) so the UI distinguishes them (invariant 10). A manual activity may complete without any approval decision; an approval gate may exist without a manual activity.

## 10. Evidence persistence during execution

- Runner/agent paths attach evidence at attempt scope (`scope_kind='attempt'`) automatically for artifacts they produce (screenshots, logs) — the most precise scope known at that point (invariant 11).
- Manual submissions attach at activity/attempt scope with declared kinds.
- Broader-scope attachments are rejected (422) — never silently accepted.
- Bytes live in the existing bounded artifact store (`artifact_objects`, 512 KiB parts) — larger files via multi-part rows or a follow-up object-store decision (flagged in ADR-004).

## 11. Failure & classification during execution

- Failed/error/inconclusive terminal attempts auto-create a Failure row (scope: attempt) with `classification='inconclusive'` unless a classification is supplied by the executing path.
- The `failure-analyzer` step (existing agent step type) writes a **proposal** classification row (agent actor) with rationale + evidence refs; human confirmation via API flips `confirmed=true` and mirrors latest (history preserved).
- Run-step failures (non-test nodes) create node-scoped Failures (scope CHECK requires attempt or node).

## 12. Sequencing with orchestration changes

No changes to Temporal workflow code are required for Task/Cycle/TestExecutions (control-plane side only), except:
- typed output persistence activities gain optional attempt-recording side effects (controlled, idempotent),
- manual-test node support in the step catalog + a wait mechanism reusing the approval pattern.
These are the only orchestration-touching work items; everything else is new control-plane tables + endpoints (risk note in the implementation plan).
