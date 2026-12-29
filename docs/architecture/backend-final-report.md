# Backend Final Report — Requirement Classification
**Status:** Backend assignment — **v1.2.2** (Remediation & Cross-Document Consistency applied; awaiting Product implementation-readiness approval — **not approved for implementation**)
**Date:** 2026-12-29
**Inputs:** Domain Model Specification v1.0, PRD v1.0, Backend Agent Brief v1.0, UX Design v1.2, Backend Architecture Review v1.1, v1.2.2 remediation brief
**Repository evidence base:** `origin/main` @ `e7f7846`

Classification key: **Existing** = implemented and compliant today **[Verified]** · **Extension** = exists, needs changes · **New** = missing **[Proposed]** · **Deferred** = P1/out of v1 · **Product Decision** = needs Product input. Nothing is classified compliant because of planned work.

## 1. Mandatory domain invariants (Brief §4)

| # | Invariant | Class | Evidence & resolution |
|---|---|---|---|
| 1 | Task first-class, one Project | New | No `tasks` table in migrations 001–016 **[Verified]**. Design §2. |
| 2 | Cycle per Task, many Cycles | New | Design §3. |
| 3 | Run binds Task + immutable Workflow Version | Existing (version) + New (Task) | Version binding exists (`runs` FK, `002/003` **[Verified]**); Task binding new. |
| 4 | Run in 0..1 Cycle, assignable later incl. terminal runs | New | Append-only `run_cycle_assignments` events (ADR-003, ADR-017, PD-RC-1…8). |
| 5 | Test Case/Suite persistent Project assets | New | Ephemeral typed outputs only today (`v4_types.go`, `step_outputs` **[Verified]**). Design §4. |
| 6 | Case versions immutable once used | New | Trigger-protected version rows + execution FK (design §4/§5). |
| 7 | Test Execution binds case version ↔ run | New | Design §5, `UNIQUE(workspace, project, run, test_case, test_case_version)` — one logical Execution per concrete Test Case Version per Run (Product P0-2). |
| 8 | Attempt persisted; retry = new Attempt | New | Transient gateway `AttemptId` only today. Design §5. |
| 9 | Orchestration retry ≠ Attempt retry | Existing (Temporal) + New (Attempt retry) | Temporal retries exist and stay technical (PD-RS-5); no automatic run-level retry (PD-RS-3/4, ADR-012). |
| 10 | Run completion ≠ QA Pass | Existing | Projection states are orchestration-only; QA Decision is a separate new entity. |
| 11 | Failure ≠ Defect | New | Separate tables; no auto-Defect (PD-FD-5). |
| 12 | QA Decision human-confirmed, exact scope | New | Drafts separate; decisions immutable, human-only, exactly-one-scope CHECK; supersession sequenced and same-target (ADR-006/010). |
| 13 | Waiver independent, auditable | New | Design §10; `TestWaiverNeverMutatesTargets`. |
| 14 | Agent Team: humans + AI, explicit authority | New | Workspace-scoped versioned registry pinned at publish; authority intersection (ADR-011, PD-AT-1…6). |
| 15 | Published Workflow Versions immutable | Existing | `versions` + `reject_change` (`002_registry.sql` **[Verified]**). Unchanged. |
| 16 | Evidence at most precise scope | Extension → New entity | Legacy `artifacts` are job-scoped with 7-day TTL and `UNIQUE(job,kind)` **[Verified]**; new `evidence` + `evidence_parts` entity with resolver-enforced precision (ADR-004, PD-EV-7/8). |

## 2. FR coverage (PRD §6)

| FR | Class | Notes |
|---|---|---|
| FR-01 Workspace/Project | Existing + Extension (grants) | Capability registry + `member_grants` extend (ADR-005). |
| FR-02 Task management | New (+ Deferred import) | Import read-only, P1, no webhooks/write-back. |
| FR-03 Workflow authoring/versioning | Existing | Draft CAS, validate, publish, immutable versions present. No change. |
| FR-04 Workflow Run | Existing + Extension | Task gate (complete matrix, P0-2), timeout+precedence, cancel reason in `run_events`; no automatic retry. |
| FR-05 Test Cycle | New | Design §3 incl. assignment events and locking protocol (ADR-017). |
| FR-06 Test Case/Suite | New | Immutable version content + append-only, serialized review events (ADR-013); deterministic `latest_approved`; run-start resolution snapshot (ratified ADR-007). |
| FR-07 Executions/Attempts | New | Lifecycle separated from outcome (ADR-009); explicit finality (ADR-015); retry serialization (ADR-021). PD-FC-1 open. |
| FR-08 Manual Test Activity | New | Distinct from Approval; submission bound to an Attempt; resubmission = new Attempt + new Submission (P0-7). |
| FR-09 Agent Teams | New | ADR-011. |
| FR-10 Evidence | Extension → New entity | ADR-004/016: canonical `evidence` + `evidence_parts`; legacy artifacts separate; no TTL inheritance; full upload protocol. |
| FR-11 Failure analysis | Extension (schema exists) → New (persistence) | `analysis-v1` + analyzer step exist; persistence/history/confirm new; failed never assumes `product_failure` (ADR-014). |
| FR-12 Defect management | New (+ Deferred mapping) | Internal entity + explicit confirm + full transition matrix (P1-8); external mapping P1. |
| FR-13 QA Decision & Waiver | New | Sequenced supersession events with same-target integrity (ADR-010). |
| FR-14 Reporting/metrics | New | All nine metrics with full metadata; requirement inventory (P0-10); scope/preview/snapshot (P0-11); formula sign-off gate (Phase 5). |
| FR-15 Audit & access | Existing + Extension | Audit table + server-side checks exist; actor types, filters, capability grants extend. |

## 3. Execution correctness (Brief §7)

| Requirement | Class | Notes |
|---|---|---|
| Run binds immutable version | Existing | FK + trigger. |
| Execution binds immutable case version | New | Composite FK to trigger-protected rows. |
| Durable new Attempt on retry | New | Execution-row lock + `UNIQUE(test_execution, attempt_no)` + `one_active_attempt`. |
| Outcome/classification queryable after restart | New | All facts transactional in PostgreSQL (ADR-002). |
| Infra errors ≠ product Fail | New | `error` + mandatory `error_kind`; excluded from all product-Fail metrics. |
| Idempotent, auditable cancellation | Existing | Verified `cancel.go`; reason in `run_events`. |
| Duplicate delivery safety | Extension | Run/result idempotency existing; UNIQUE guards extended. |
| Retry-safe evidence upload | New | Digest-verified chunk protocol (contracts §7). |
| Server-side state validation | New | Single transition-validator package (ADR-008). |
| Server-side authorization | Existing + Extension | Capability-first `requireCapability` (ADR-005). |

## 4. Security & governance (Brief §8)

Workspace/Project boundaries: Existing **[Verified]** (`authorize` returns missing for a project outside the workspace). Credential encryption + plaintext drop: Existing (`migrations/011/012` **[Verified]**). Secrets never in payloads: Existing. Viewer read-only: Existing. Decision/Waiver explicit permissions: New grants (`qa.decide`, `waiver.approve`). Scoped auditable integration tokens: Deferred (P1). Actor-type audit: Extension (design §14); system principal `torveth-system` seeded disabled (anti-spoofing, contracts §0).

## 5. Metrics — full specifications (Review §H; v1.2.2 corrections P1-2…P1-5, P0-10)

**All nine formulas are marked `Draft / Pending Product Sign-off`.** Until Product signs off, every computed value carries `calc_version = "metrics-draft-N"` (monotonically bumped draft tag) and `metrics_version = "metrics-draft-N"`; metric infrastructure (snapshot persistence, envelope, N/A semantics, report generation) may be built, but **no `calc_version` is frozen and no formula is final before sign-off**. The Product formula sign-off gate is placed **before Phase 5 implementation** (plan §Phase 5).

Every response carries `{metric, value, numerator, denominator, unit, scope, exclusions, time_window, calc_version, insufficient_data, reason?}`. Insufficient data (denominator 0 or required data absent) → `value:"N/A", insufficient_data:true` — never 0.

**Normative definitions (subject to the same sign-off):**
- **Valid execution** — an execution with ≥1 **completed** attempt (any outcome). Used by M2/M4/M9 denominators.
- **Finalized execution** — `lifecycle='finalized'` (no active attempt). Required by M5/M7/M8. An execution with an active attempt or re-opened by retry is never counted as finalized.
- **Latest completed outcome** is never used as a final result.
- **Comparable executions (M8)** — finalized executions of the same `(test_case, version)` within the window whose `final_outcome ∈ {'passed','failed'}`.
- **Retry recovery (M7)** — decided by the **final outcome** of the logical execution (P1-3).
- **Evidence completeness (M6)** — historical, stored on the attempt at completion from the pinned policy (P1-5).
- **Defect Yield (M9)** — distinct defects effectively confirmed **at report snapshot time** (P1-8).

| # | Metric | Business meaning | Numerator / denominator (unit) | Source entities | Finality / time window | Exclusions & rules | Zero-data behavior |
|---|---|---|---|---|---|---|---|
| M1 | Requirement Design Coverage | Share of testable requirements that have at least one designed test case | Requirements in complete inventory with ≥1 linked Test Case / testable requirements in complete inventory ×100 (requirement) | `requirement_inventories`, `requirement_inventory_items`, `test_case_versions.content.requirement_links` | as of `data_as_of` (snapshot) | requires active `declared_complete` inventory covering scope, else N/A (`requirement_inventory_incomplete/stale/missing`); non-testable excluded; dedup by `req_key` | N/A (inventory absent/incomplete, or 0 testable requirements) |
| M2 | Requirement Execution Coverage | Share of requirements with at least one valid execution | Requirements with ≥1 valid execution / testable requirements in complete inventory ×100 (requirement) | M1 data + `test_executions`/`test_attempts` | executions with ≥1 completed attempt; window on execution `created_at` | requires complete inventory else N/A; executions with only cancelled/active attempts excluded | N/A |
| M3 | Test Case Traceability | Share of test cases linked to a requirement | Latest-approved versions with ≥1 requirement link / latest-approved versions in scope ×100 (Test Case Version) | `test_case_versions`, `case_review_events`, `content.requirement_links` | as of `data_as_of` | archived cases excluded; links deduped by `req_key` | N/A (no approved versions) |
| M4 | Test Execution Rate | Share of eligible test cases that were executed at least once | Test Case Versions with ≥1 valid execution / eligible Test Case Versions in scope ×100 (Test Case Version) | `test_case_versions`, `test_executions` | valid execution = ≥1 completed attempt; window on execution `created_at` | archived/deprecated-only cases excluded | N/A |
| M5 | Pass Rate | Share of finalized results that passed (Error excluded) | Finalized executions with `final_outcome='passed'` / finalized executions with `final_outcome IN ('passed','failed')` ×100 (**finalized Test Execution**) | `test_executions` | **finalized only**; window on `finalized_at` | `error`, `inconclusive`, `blocked`, `skipped` excluded entirely; active/re-opened excluded; Error never product Fail | N/A (denominator 0) |
| M6 | Evidence Completeness | Share of results requiring evidence that had it at finalization | Completed attempts with pinned policy `required` and `evidence_complete=true` / completed attempts with pinned policy `required` ×100 (Attempt) | `test_attempts` (`evidence_policy`, `evidence_complete`, `evidence_override_*`) | historical at attempt completion; window on `ended_at` | policy ≠ required excluded; valid overrides count complete (override count reported separately); current binary availability never used; non-completed attempts excluded | N/A |
| M7 | Retry Recovery Rate | Share of retried failures whose execution finally passed | Finalized executions with ≥1 completed `failed` attempt **and** ≥1 later completed attempt whose `final_outcome='passed'` / finalized executions with ≥1 completed `failed` attempt **and** ≥1 later completed attempt ×100 (Finalized Execution) | `test_executions`, `test_attempts` | **finalized only**; window on `finalized_at` | Failed→Passed→Failed is **not** recovered (final ≠ passed); Failed→Error not recovered; retries after `error` alone never count; cancelled attempts ignored | N/A |
| M8 | Flaky Test Rate | Share of test case versions with both pass and fail results across runs | Test Case Versions with ≥1 finalized `passed` **and** ≥1 finalized `failed` execution / Test Case Versions with ≥2 comparable finalized executions ×100 (Test Case Version) | `test_executions` | **finalized only**; window on `finalized_at` | comparable = same `(test_case, version)`, `final_outcome ∈ {passed, failed}`; active/re-opened/error/inconclusive/blocked/skipped excluded from comparison | N/A |
| M9 | Defect Yield | Confirmed defects per executed test case version | Distinct Defects effectively confirmed at snapshot time, linked into scope / distinct Test Case Versions with ≥1 valid execution ×100 (Defect per Test Case Version) | `defects`, `defect_confirmation_history`, `defect_links`, `test_executions` | effective confirmation as of `data_as_of` (snapshot time-cut) | unconfirmed excluded; confirmed-then-rejected/deferred excluded; unique count (one defect linked to many failures counts once); later confirmation changes affect later snapshots only | N/A |

**Example sequences (executable test cases, Phase 5):**
- M5: execution outcomes passed, failed, error, inconclusive, blocked, skipped → numerator 1, denominator 2, error/inconclusive/blocked/skipped excluded; an execution with an active attempt is excluded until finalized.
- M7: `failed→passed` (final passed) = recovered; `failed→passed→failed` (final failed) = denominator 1, numerator 0; `failed→error` (final error) = not recovered; `error→passed` = not in denominator (no completed failed attempt); `failed→cancelled` (final = failed from attempt 1) = no later completed attempt → not in denominator.
- M8: same `(case, version)` finalized passed in run 1 and failed in run 2 → flaky (numerator 1, denominator 1); passed in run 1 + failed in run 2 + one active retry in run 3 → the active execution is ignored; a single finalized passed execution → not in denominator.
- M9: defect confirmed and linked to 3 failures → counted once; unconfirmed → excluded; confirmed then rejected → excluded at that snapshot; re-confirmed later → counted only in later snapshots; defect confirmed after an earlier report → earlier snapshot unchanged.
- M1/M2: no inventory, incomplete inventory, stale inventory, or complete inventory with 0 testable requirements → N/A with reason; complete inventory with 4 testable requirements, 2 linked cases → M1 = 50%.

## 6. Requires Product decision (consolidated, v1.2.2)

Full detail: `backend-v1.2.2-open-product-decisions.md`.
1. **PD-FC-1 — all-cancelled executions** (open; blocks only the listed Phase 2 parts).
2. Metric formula sign-off before `calc_version` freezes (Phase 5 gate; infrastructure and `metrics-draft-N` snapshots proceed).
3. Evidence retention configured policy values, administrative controls and legal-deletion requirements (unconfigured = no automatic expiry, settled).
4. QA Decision reopen/supersession refinements beyond the ratified append-only baseline.
5. Personal vs Workspace Model Profiles (PRD §9.9) — deferred.
6. Configurable Task transition matrices (PRD §9.1) — future; v1.2 fixes the exact matrix.
7. Multiple same-provider Integrations per Workspace — intentionally unsupported in v1 (P1-9); future decision.

## 7. Blocked by technical constraint

None. Every requirement above is satisfiable within the current stack (ADR-001).

## 8. Gap detail (change, migration impact, API impact, risk, tests)

For each New/Extension row, the proposed change, DDL, migration identifier, API endpoints with AuthN/AuthZ/idempotency/concurrency/audit, risks and test plans are specified in:
- `backend-domain-design.md` — entities, constraints, transactions, migrations **`017`–`022`**.
- `backend-api-contracts.md` — per-endpoint schemas, errors, idempotency, pagination, audit codes, upload protocol.
- `backend-execution-design.md` — retry/timeout/cancellation correctness, attempt lifecycle, restart safety.
- `backend-integration-design.md` — read-only import, shadow metadata, polling dedup, conflict visibility.
- `backend-implementation-plan.md` — phases with dependencies, estimates, tests, exit criteria.

No implementation begins before Product approves this package; the OpenAPI file is not edited in this milestone.
