# Backend Domain Mapping — Torveth
**Status:** Backend assignment — v1.2.1 (Final Product Corrections applied; awaiting Product implementation-readiness approval)
**Date:** 2026-12-29
**Input authority:** `00-Domain-Model-Specification.md`, `01-Product-Requirements-Document.md`, `03-Backend-Agent-Brief.md`, Backend Architecture Review v1.1
**Repository evidence base:** `origin/main` @ `e7f7846` (recon @ `906a7f7`)

## 1. Current backend at a glance

- **Stack:** Go 1.25 control plane, PostgreSQL (pgx), Temporal orchestration, HTTP/JSON + SSE (`docs/control.openapi.yaml` v0.7.0), mTLS runner gateway. No stack change is proposed (ADR-001).
- **Binaries:** `cmd/control` (serve/worker/migrate/provision/gateway/enroll), `cmd/runner` (mTLS worker runner, `http`/`pytest`/`playwright` adapters).
- **Key packages:** `internal/control` (API, store, migrations 001–015, dispatch/reconcile/gateway), `internal/fixture` (`RunDAGV3`/`RunDAGV4` + activities), `internal/graph` (compile/validate), `internal/steps` (closed catalog + typed JSON Schemas), `internal/runtime` (gRPC runtime-worker fixture + bbolt journal), `internal/runner`.
- **Persistence discipline:** forward-only checksummed migrations (`internal/control/migrations`, one transaction under lock, `migrate.go`); history protected by `reject_change()` triggers (`runs`, `versions`, `components`, `audit`, `artifacts`, `step_outputs`).

## 2. Canonical entity → current implementation

Classification key: **Existing** = implemented and compliant today · **Extension** = exists but needs changes · **New** = missing · **Deferred** = P1/out of v1 · **Product Decision** = flagged for Product.

| Canonical entity | Current implementation | Classification (v1.1) |
|---|---|---|
| Workspace | `workspaces` (`001_identity.sql`), members/roles (`004`) | Existing |
| Project | `projects` (`001`, `+description` 005) | Existing |
| **Task** | None — runs start against project+version only (`internal/control/start.go`); no Task table/route | New (design §2) |
| Workflow | `drafts` (graph jsonb, revision CAS, `002_registry.sql`) | Existing |
| Workflow Version | `versions` (immutable trigger, digest, `agent_pins`, `config`) | Existing |
| Workflow Run | `runs` (immutable, `UNIQUE(workspace,request_key)`) + `projections` + `run_events` + Temporal | Existing; **Extension**: Task binding, timeout field, cancel reason (no `test_cycle` column, no `retry_policy` — PD-RC-7, PD-RS-7) |
| Test Cycle | None | New (design §3) |
| Run–Cycle membership | None | New — append-only assignment events (design §3, ADR-003) |
| Test Case | Ephemeral typed outputs only (`internal/fixture/v4_types.go`, `test-suite-v1.json`, `step_outputs`) | New (design §4); existing schemas reused as content format |
| Test Case versioning/approval | None — no version persistence, no version-scoped approval | New (design §4; immutable version content + append-only review events — PD-TV-1, Review v1.2 §1/ADR-013) |
| Test Suite | Ephemeral `TestSuiteOutput` only | New (design §4; immutable versions + run-start resolution snapshot — ratified ADR-007) |
| Test Execution | Implicit in `jobs`/node reports; no logical execution entity | New (design §5) |
| Test Attempt | Transient gateway `AttemptId` only (`internal/fixture/gateway.go`); no durable attempt rows | New (design §5; lifecycle split from outcome — ADR-009) |
| Evidence | `artifacts`/`artifact_objects` (job-scoped, 7-day default TTL) + embedded `Evidence{...}` in reports + `evidence.read` grant | Extension → New entity: scope, policy, retention (no TTL inheritance — ADR-004), `manual_activity` scope (PD-EV-7) |
| Failure | `analysis-v1` typed output + `failure-analyzer` step; no persisted Failure rows | New (design §8; creation rules per PD-FD-2/3/4) |
| Failure Classification | Schema values only; no proposal/confirm/history persistence | New (design §8) |
| Defect | None | New (design §9; explicit confirm state + `POST /confirm` for Defect Yield — PD-FD-6) |
| Defect external mapping | None | New, **Deferred** (P1, integration design §4) |
| QA Decision | Workflow approval decisions only (`decide.go`, `Approval{...}`) — approval gates, not QA Decisions | New (design §10; drafts structurally separate, supersession by event — ADR-006/010) |
| Waiver | None | New (design §10; concrete scope_kind model) |
| Agent (AI) | `agents` + immutable `agent_versions` + per-node `agent_pins` (`013_agents.sql`) | Existing |
| Agent Team | None (individual agents only) | New (design §11; workspace-scoped versioned registry pinned at publish — ADR-011) |
| Actor | `principals` (human); AI actions not distinguishable in audit | Extension: canonical typed-actor pattern (design §0/§14) |
| Step Type | Closed catalog `internal/steps/catalog.go` | Existing; **Extension**: `manual-test` node kind |
| Environment / Runner | `qa_targets`, `environments`, `runners` (`007_execution.sql`), mTLS gateway leases, `OUTCOME_UNKNOWN` expiry | Existing |
| QA Report | Embedded in `projections.report` / `step_outputs` | New: snapshot entity (design §13) |
| Metrics | None (no metric endpoints, no formulas persisted) | New (final report §5; `calc_version` sign-off is a **Product Decision** gate) |
| Members/permissions | `members` owner/editor/viewer (`004`) | Existing storage; **Extension**: `member_grants` capability matrix (ADR-005) |
| Task import / sync | None | New, **Deferred** P1, read-only (integration design §3) |

## 3. Run/execution state and correctness today (verified @ `e7f7846`)

- Run start idempotency ✓ (`UNIQUE(workspace,request_key)` + Temporal `REJECT_DUPLICATE`, `dispatch.go`). Runs bind immutable versions ✓ (FK + trigger).
- Cancellation idempotent ✓ (`cancel.go` re-request on CANCELLED/CANCELLING; audit `run.cancel`; jobs cascaded QUEUED→CANCELLED, RUNNING→OUTCOME_UNKNOWN). Needs **Extension**: reason field.
- Temporal activity retries ✓ (technical only — remain non-product, PD-RS-5). Automatic product retry: **does not exist today, and v1 will not add it** (PD-RS-3/4 — v1.0's proposal removed).
- Reconciliation ✓ incl. `OUTCOME_UNKNOWN` for lost workers/app errors (`reconcile.go`). Run-level timeout: **New** (with documented precedence, PD-RS-6).
- Waiting-for-Human exists as Approval only (`decide.go`) — **Extension** to disambiguate Manual Activity (invariant 10).
- **Restart-queryability of attempt outcomes/classifications: New, not Existing** — nothing persists today (corrected from v1.0's N/C, Review §4.10).

## 4. Existing test coverage relevant to new work

- `internal/control` (24 tests), `internal/runtime` (16 — idempotency/conflict rejection, journal recovery, lost-ack, replay/cancel/resume), `internal/fixture` (23 — DAG branching, restart, gateway lease), plus `contracts`, `internal/graph`, `internal/steps`, `internal/runner`.
- No tests exist for any New entity; the implementation plan attaches migration, API, concurrency, authorization, and integration tests to each phase.

## 5. Reuse / Extension / New / Deferred summary

- **Reuse:** workspace/project/membership/auth/audit skeleton; draft→publish→immutable-version pipeline; run start idempotency, projections, SSE, reconcile; environments/runners/jobs/artifacts/gateway; agents+versions+pins; step catalog + typed schemas as content formats.
- **Extend:** runs (task/timeout/cancel-reason; membership stays event-only); evidence (scope/policy/retention on the existing byte store); audit (actor types); step catalog (`manual-test`); members (grants layer).
- **New:** Task, Test Cycle, run-cycle events, Test Case/Suite + versions, Test Execution/Attempt, Failure/Classification, Defect (+confirm), QA Decision drafts/decisions/supersessions, Waiver, Agent Team versions, QA Reports, metrics.
- **Deferred (P1):** Defect external sync, Task import (read-only), report export/delivery, personal Model Profiles (Product Decision), configurable task transitions (Product Decision).
- **Product Decisions pending:** metric formula sign-off; evidence retention defaults; QA Decision reopen/supersession rule refinements beyond the ratified append-only baseline.
