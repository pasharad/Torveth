# Backend Final Report — Requirement Classification
**Status:** Backend assignment — v1.0, 2026-12-29
**Inputs:** Domain Model Specification v1.0, PRD v1.0, Backend Agent Brief v1.0
**Repository evidence base:** `origin/main` @ `e7f7846` (recon @ `906a7f7`)

Classification key: **C** = existing and compliant · **E** = existing but needs extension · **N** = missing/new · **B** = blocked by technical constraint · **P** = requires Product decision.

## 1. Mandatory domain invariants (Brief §4)

| # | Invariant | Class | Evidence & proposal |
|---|---|---|---|
| 1 | Task first-class, one Project | **N** | No `tasks` table (`migrations/`), no routes. Proposal: domain design §1.1, API §1. |
| 2 | Cycle per Task, many Cycles | **N** | No cycle entity. Domain design §1.2, API §2. |
| 3 | Run binds Task + immutable Workflow Version | **E** | Version binding ✓ (`runs` FK, `versions` trigger); Task binding missing. Extend `runs` (design §1.3). |
| 4 | Run in 0..1 Cycle, assignable later | **N** | `run_cycle_assignments` (design §1.3, ADR-003). |
| 5 | Test Case/Suite persistent Project assets | **N** | Only ephemeral typed outputs (`internal/fixture/v4_types.go`, `test-suite-v1.json`). Design §1.4–1.5, API §4. |
| 6 | Test Case versions immutable once used | **N** | New `test_case_versions` with `reject_change` trigger (design §1.4). |
| 7 | Test Execution binds case version ↔ run | **N** | `test_executions` (design §1.6), `UNIQUE(run,test_case)`. |
| 8 | Attempt persisted; retry = new Attempt | **N** | Only transient gateway `AttemptId` (`internal/fixture/gateway.go`). `test_attempts` immutable append-only (design §1.7). |
| 9 | Orchestration retry ≠ Attempt retry | **E** | Temporal retries exist (`MaximumAttempts:3`, `dag.go:220`); product retry absent. Three-mechanism model (execution design §5). |
| 10 | Run completion ≠ QA Pass | **C** | Projection states are orchestration-only; no quality verdict inferred (`reconcile.go`). QA Decision remains separate (new §1.10). |
| 11 | Failure ≠ Defect | **N** | Neither entity persists today; separate tables, no auto-creation (design §1.8–1.9, Brief §10). |
| 12 | QA Decision human-confirmed, exact scope | **N** | `qa_decisions` with exactly-one-scope CHECK + mandatory `decided_by` (ADR-006, design §1.10). |
| 13 | Waiver independent, auditable | **N** | `waivers` (design §1.11), no mutation of Failure/Defect. |
| 14 | Agent Team: humans + AI, explicit authority | **N** | Only individual `agents`/`agent_versions` (`013_agents.sql`). `agent_teams(_members)` (design §1.12). |
| 15 | Published Workflow Versions immutable | **C** | `versions` + `reject_change` trigger (`002_registry.sql`); agent pins at publish. |
| 16 | Evidence at most precise scope | **E** | `artifacts` exist but job-scoped only; no scope/policy. `evidence` entity with precise-scope validation (design §1.14). |

## 2. FR coverage (PRD §6)

| FR | Class | Notes |
|---|---|---|
| FR-01 Workspace/Project | **C** | Workspace/project/members/read-only viewer all implemented (`001/004 migrations`, `access.go`). Granular permissions: **E** (ADR-005). |
| FR-02 Task management | **N** (+P) | Import/sync P1 needs Product decisions (integration design §6). |
| FR-03 Workflow authoring/versioning | **C** | Draft revision CAS, validate, publish, immutable versions all present. Templates exist (`015`). |
| FR-04 Workflow Run | **E** | Published-version-only start ✓, idempotency ✓, states ✓ (missing explicit Waiting-for-Human vs Approval disambiguation → execution design §9), cancel ✓ (add reason), timeout/retry policy fields **N**. |
| FR-05 Test Cycle | **N** | All P0 items via API §2. |
| FR-06 Test Case/Suite | **N** (+P) | Suite versioning strategy = ADR-007, needs Product confirmation (PRD §9.2). |
| FR-07 Executions/Attempts | **N** | Outcomes/actor/timestamps/evidence refs per design §1.7; flaky detection P1 later. |
| FR-08 Manual Test Activity | **N** | Only Approval gates exist today (`decide.go`). Distinct activity + no-decision completion (API §6). |
| FR-09 Agent Teams | **N** | Builds on `agents`; authority intersection enforcement. |
| FR-10 Evidence | **E** | Store exists; policy/scope/retention/override new (API §7, ADR-004; retention defaults **P**, PRD §9.7). |
| FR-11 Failure analysis | **E** | `analysis-v1` + `failure-analyzer` step exist; persistence/history/confirm flow new (design §1.8). |
| FR-12 Defect management | **N** | Internal entity + links + optional mapping (integration design). |
| FR-13 QA Decision & Waiver | **N** | Supersession rules **P** (PRD §9.5) — append-only v1 proposed. |
| FR-14 Reporting/metrics | **E** | Reports only as step outputs today; snapshot + numerator/denominator/N/A metrics new (API §13; formula sign-off **P** before freeze). |
| FR-15 Audit & access | **E** | Audit table + server-side checks exist; actor_type + action filters + permissions extension (design §1.15). |

## 3. Execution correctness (Brief §7)

| Requirement | Class | Notes |
|---|---|---|
| Run binds immutable version | **C** | Existing FK + trigger. |
| Execution binds immutable case version | **N** | New FK to trigger-protected version rows. |
| Durable new Attempt on retry | **N** | `test_attempts` append-only. |
| Outcome/classification queryable after restart | **N/C** | Postgres persistence design (ADR-002); reconcile already restores projection. |
| Infra errors ≠ product Fail | **N** | `error` outcome + `error_kind` + metric exclusions. |
| Idempotent, auditable cancellation | **C** | `cancel.go` verified idempotent + audited; reason field added. |
| Duplicate delivery safety | **E** | Run/result idempotency exists; extend keys to attempts/defects/decisions (execution design §8). |
| Retry-safe evidence upload | **E** | Digest dedup exists in artifact store; resumable upload via redelivery. |
| Server-side state validation | **E** | Transition validator package (ADR-008). |
| Server-side authorization | **C** | `authorize` on all routes; permission flags added. |

## 4. Security & governance (Brief §8)

Workspace/Project boundaries **C**; credential encryption + plaintext drop **C** (`011/012 migrations`); secrets never in payloads **C** (only hashes stored); viewer read-only **C**; Decision/Waiver explicit permissions **E** (ADR-005); scoped, auditable integration tokens **N** (Phase 6); actor-type audit **E** (`audit.actor_type`).

## 5. Metrics (Brief §9 / Domain Model §7)

All nine metrics **N** — no metric endpoints exist. Design: every response carries value/numerator/denominator/scope/exclusions/time_window/calc_version; `N/A` (never 0) on insufficient data; `error` excluded from Pass Rate; unique-defect counting for Defect Yield (API §13, Phase 5). Formula sign-off is a **P** gate.

## 6. Requires Product decision (consolidated)

1. Task transition matrix & configurability (PRD §9.1).
2. Suite versioning strategy (ADR-007 proposed; PRD §9.2).
3. QA Decision supersession/reopen rules (PRD §9.5) — append-only proposed.
4. Evidence retention defaults & legal deletion (PRD §9.7) — blocks ADR-004 follow-up only.
5. Defect sync field authority + conflict policy (integration design §6.1).
6. Task import: auto status mapping (proposed: none in v1).
7. Metric formula sign-off before `calc_version` freeze.
8. Personal vs Workspace Model Profiles (PRD §9.9) — deferred, not designed here.
9. Native Requirement entity vs external refs (PRD §9.3) — v1 stores external refs in case content.

## 7. Blocked by technical constraint

**None.** No documented requirement is technically blocked by the current stack (ADR-001).

## 8. Migration/backfill, API, risk, and test summary per gap

For every **N/E** row above, the proposed change, migration impact, API impact, risk, and test plan are specified in: `backend-domain-design.md` (§7–8 backfill), `backend-api-contracts.md` (per-endpoint error/idempotency/audit), `backend-execution-design.md` (§8 correctness checklist), and the phased `backend-implementation-plan.md` with its risk register and definition-of-done. No broad implementation begins before Product review of the architecture and API contracts (Brief §11).

## Deliverables index

1. `backend-domain-mapping.md` — current ↔ canonical mapping with evidence.
2. `backend-domain-design.md` — entities, constraints, lifecycles, migrations.
3. `backend-api-contracts.md` — endpoints with AuthN/AuthZ/errors/idempotency/audit.
4. `backend-execution-design.md` — Run/Execution/Attempt/retry/timeout/cancel/evidence.
5. `backend-integration-design.md` — Defect mapping + Task import boundaries.
6. `backend-implementation-plan.md` — 6 phases, dependencies, estimates, tests.
7. `backend-adrs.md` — ADR-001…008.
