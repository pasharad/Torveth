# Backend Domain Mapping — Torveth
**Status:** Backend assignment — **v1.2.3** (v1.2.3 targeted consistency remediation applied; awaiting Product implementation-readiness approval — **not approved for implementation**)
**Date:** 2026-12-29
**Input authority:** `00-Domain-Model-Specification.md`, `01-Product-Requirements-Document.md`, `03-Backend-Agent-Brief.md`, UX Design v1.2, Backend Architecture Review v1.1, v1.2.2 remediation brief
**Repository evidence base:** `origin/main` @ `e7f7846`

## 1. Current backend at a glance

- **Stack:** Go 1.25 control plane, PostgreSQL (pgx), Temporal orchestration, HTTP/JSON + SSE (`docs/control.openapi.yaml` v0.7.0 **[Verified]**), mTLS runner gateway. No stack change (ADR-001).
- **Binaries:** `cmd/control` (serve/worker/migrate/provision/gateway/enroll), `cmd/runner` (mTLS worker runner, `http`/`pytest`/`playwright` adapters) **[Verified]**.
- **Key packages:** `internal/control` (API, store, migrations **001–016**, dispatch/reconcile/gateway), `internal/fixture`, `internal/graph`, `internal/steps` (closed catalog + typed JSON Schemas; workspace custom step types since `016`), `internal/runtime`, `internal/runner`.
- **Persistence discipline:** forward-only checksummed migrations (`internal/control/migrations`, one transaction under lock, `migrate.go`); history protected by `reject_change()` triggers (`runs`, `versions`, `components`, `audit`, `artifacts`, `step_outputs` **[Verified]**).
- **Existing authorization:** `members.role ∈ {admin, owner, editor, viewer, removed}` (016 promoted owners to admin **[Verified]**); `authorize(required)` is role-rank based (`internal/control/access.go` **[Verified]**). The v1.2.2 capability model is **New** (not yet implemented).

## 2. Canonical entity → current implementation

Classification key: **Existing** = implemented and compliant today **[Verified]** · **Extension** = exists but needs changes · **New** = missing **[Proposed]** · **Deferred** = P1/out of v1 · **Product Decision** = flagged for Product.

| Canonical entity | Current implementation | Classification (v1.2.2) |
|---|---|---|
| Workspace | `workspaces` (`001_identity.sql`), members/roles (`004`, `016`) | Existing |
| Project | `projects` (`001`, `+description` 005) | Existing |
| **Task** | None — runs start against project+version only; no Task table/route | New (design §2) |
| Workflow | `drafts` (graph jsonb, revision CAS, `002_registry.sql`) | Existing |
| Workflow Version | `versions` (immutable trigger, digest, `agent_pins`, `config`, `step_types`) | Existing |
| Workflow Run | `runs` (immutable, `UNIQUE(workspace,request_key)`) + `projections` + `run_events` + Temporal | Existing; **Extension**: Task binding, timeout field (no `test_cycle`, no `retry_policy`, no `cancel_reason` column — reasons live in `run_events`) |
| Test Cycle | None | New (design §3) |
| Run–Cycle membership | None | New — append-only assignment events with Cycle-row locking + trigger (design §3, ADR-003, ADR-017) |
| Test Case | Ephemeral typed outputs only (`test-suite-v1.json`, `step_outputs`) | New (design §4); existing schemas reused as content format |
| Test Case versioning/approval | None — no version persistence, no version-scoped approval | New (design §4; immutable content + append-only, serialized review events — ADR-013) |
| Test Suite | Ephemeral `TestSuiteOutput` only | New (design §4; immutable versions + run-start resolution snapshot — ratified ADR-007) |
| Test Execution | Implicit in `jobs`/node reports; no logical execution entity | New (design §5; `evidence_policy` pinned; explicit finality — ADR-015) |
| Test Attempt | Transient gateway `AttemptId` only; no durable attempt rows | New (design §5; lifecycle split from outcome; one active attempt; ADR-009/021) |
| Evidence | Legacy `artifacts`/`artifact_objects` (job-scoped, 7-day TTL, `UNIQUE(job,kind)`, 512 KiB) + embedded `Evidence{...}` in reports | **New canonical entity**: `evidence` + `evidence_parts` (design §7, ADR-004/016); legacy artifacts are a separate subsystem, not reused |
| Failure | `analysis-v1` typed output + `failure-analyzer` step; no persisted Failure rows | New (design §8) |
| Failure Classification | Schema values only; no proposal/confirm/history persistence | New (design §8) |
| Defect | None | New (design §9; full transition matrix + append-only confirmation history — P1-8) |
| Defect external mapping | None | New, **Deferred** (P1, integration design §4) |
| QA Decision | Workflow approval decisions only (`decide.go`) — approval gates, not QA Decisions | New (design §10; drafts separate, sequenced supersession — ADR-006/010) |
| Waiver | None | New (design §10) |
| Agent (AI) | `agents` + immutable `agent_versions` + per-node `agent_pins` (`013_agents.sql`) | Existing |
| Agent Team | None (individual agents only) | New (design §11; workspace-scoped versioned registry pinned at publish — ADR-011) |
| Actor | `principals` (human); `audit.actor` nullable FK to `principals`; no actor type | Extension: typed-actor pattern + `audit.actor_type`/`actor_agent` + `torveth-system` principal (design §14) |
| Step Type | Closed catalog + workspace `step_types` (`016_admin_step_types.sql`) | Existing; **Extension**: `manual-test` node kind |
| Environment / Runner | `qa_targets`, `environments`, `runners`, `jobs` (`007_execution.sql`), mTLS gateway leases, `OUTCOME_UNKNOWN` expiry | Existing |
| QA Report | Embedded in `projections.report` / `step_outputs` | New: immutable snapshot entity + async jobs + requirement inventories (design §13, ADR-018/019) |
| Metrics | None | New (final report §5; `calc_version` sign-off is a Product gate) |
| Members/permissions | `members` admin/owner/editor/viewer/removed (`004`, `016`), role-rank `authorize` | Existing storage; **Extension**: `member_grants` capability registry (design §12, ADR-005) |
| Idempotency store | None | New: `idempotency_keys` (`017`) |
| Requirement inventory | None | New (`021`; P0-10, ADR-018; immutable content + supersession/invalidation state, R7) |
| Task import / sync | None | New, **Deferred** P1 (integration design §3) |

## 3. Run/execution state and correctness today (verified @ `e7f7846`)

- Run start idempotency ✓ (`UNIQUE(workspace,request_key)` + Temporal `REJECT_DUPLICATE`). Runs bind immutable versions ✓ (FK + trigger).
- Cancellation idempotent ✓ (`cancel.go` re-request; jobs cascaded QUEUED→CANCELLED, RUNNING→OUTCOME_UNKNOWN). Extension: reason recorded in `run_events` (not on immutable `runs`).
- Temporal activity retries ✓ (technical only — PD-RS-5). Automatic product retry: does not exist today, and v1 will not add it (PD-RS-3/4).
- Reconciliation ✓ incl. `OUTCOME_UNKNOWN` for lost workers/app errors. Run-level timeout: **New** (PD-RS-6; Run-level only — never a synthetic Attempt, P0-9).
- Waiting-for-Human exists as Approval only (`decide.go`) — **Extension** to disambiguate Manual Activity.
- **Restart-queryability of attempt outcomes/classifications: New** — nothing persists today.

## 4. Existing test coverage relevant to new work

- `internal/control`, `internal/runtime`, `internal/fixture`, plus `contracts`, `internal/graph`, `internal/steps`, `internal/runner` (counts are [Reported]; the suites exist **[Verified]**).
- No tests exist for any New entity; the implementation plan attaches migration, API, concurrency, authorization, and integration tests to each phase.

## 5. Reuse / Extension / New / Deferred summary

- **Reuse:** workspace/project/membership/auth/audit skeleton; draft→publish→immutable-version pipeline; run start idempotency, projections, SSE, reconcile; environments/runners/jobs/gateway; agents+versions+pins; step catalog + typed schemas.
- **Extend:** runs (task/timeout at insert only; membership stays event-only); audit (actor types, system principal); step catalog (`manual-test`); members (capability grants in `017`).
- **New:** Task, Test Cycle, run-cycle events, Test Case/Suite + versions + review events, Test Execution/Attempt, Manual Activity + Submissions, Evidence (`evidence`/`evidence_parts`), Failure/Classification, Defect (+confirm, transitions), QA Decision drafts/decisions/supersessions, Waiver, Agent Team versions, Requirement inventory, QA Reports + report jobs, metrics, idempotency store.
- **Deferred (P1):** Defect external sync, Task import (read-only), report export/delivery, personal Model Profiles (Product Decision), configurable task transitions (Product Decision).
- **Product Decisions pending:** PD-FC-1 (all-cancelled executions); metric formula sign-off; evidence retention configured policy values; QA Decision reopen/supersession refinements; multiple same-provider integrations.
