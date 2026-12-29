# Backend Final Report — Requirement Classification
**Status:** Backend assignment — v1.2.1 (Final Product Corrections applied; awaiting Product implementation-readiness approval)
**Date:** 2026-12-29
**Inputs:** Domain Model Specification v1.0, PRD v1.0, Backend Agent Brief v1.0, Backend Architecture Review v1.1
**Repository evidence base:** `origin/main` @ `e7f7846`

Classification key (Review §7): **Existing** = implemented and compliant today · **Extension** = exists, needs changes · **New** = missing · **Deferred** = P1/out of v1 · **Product Decision** = needs Product input. Nothing is classified compliant because of planned work (Review §7).

## 1. Mandatory domain invariants (Brief §4)

| # | Invariant | Class | Evidence & v1.1 resolution |
|---|---|---|---|
| 1 | Task first-class, one Project | New | No `tasks` table (migrations 001–015 have none). Design §2. |
| 2 | Cycle per Task, many Cycles | New | Design §3. |
| 3 | Run binds Task + immutable Workflow Version | Existing (version) + New (Task) | Version binding exists (`runs` FK, `002/003`); Task binding new (design §2/§3). |
| 4 | Run in 0..1 Cycle, assignable later incl. terminal runs | New | Append-only `run_cycle_assignments` events (ADR-003, PD-RC-1…8). |
| 5 | Test Case/Suite persistent Project assets | New | Ephemeral typed outputs only today (`v4_types.go`, `step_outputs`). Design §4. |
| 6 | Case versions immutable once used | New | Trigger-protected version rows + execution FK (design §4/§5). |
| 7 | Test Execution binds case version ↔ run | New | Design §5, `UNIQUE(run,test_case,test_case_version)` — one logical Execution per concrete Test Case Version per Run (Product P0-2); multiple suite memberships deduplicate to the same execution. |
| 8 | Attempt persisted; retry = new Attempt | New | Transient gateway `AttemptId` only today (`internal/fixture/gateway.go`). Design §5. |
| 9 | Orchestration retry ≠ Attempt retry | Existing (Temporal) + New (Attempt retry) | Temporal retries exist (`dag.go:220`) and stay technical (PD-RS-5); automatic run-level retry removed (PD-RS-3/4, ADR-012). |
| 10 | Run completion ≠ QA Pass | Existing | Projection states are orchestration-only; no quality inference anywhere in `reconcile.go`. QA Decision remains a separate new entity. |
| 11 | Failure ≠ Defect | New | Both new, separate tables; no auto-Defect (PD-FD-5). |
| 12 | QA Decision human-confirmed, exact scope | New | Drafts structurally separate; decisions immutable, human-only, exactly-one-scope CHECK (ADR-006/010, PD-QD-1…5). |
| 13 | Waiver independent, auditable | New | Design §10, concrete scope model, `TestWaiverNeverMutatesTargets`. |
| 14 | Agent Team: humans + AI, explicit authority | New | Workspace-scoped versioned registry pinned at publish; authority intersection (ADR-011, PD-AT-1…6). |
| 15 | Published Workflow Versions immutable | Existing | `versions` + `reject_change` (`002_registry.sql`). Unchanged. |
| 16 | Evidence at most precise scope | Extension → New entity | Artifacts exist but job-scoped with 7-day TTL; new `evidence` entity with resolver-enforced precision (PD-EV-7/8). |

## 2. FR coverage (PRD §6)

| FR | Class | Notes |
|---|---|---|
| FR-01 Workspace/Project | Existing + Extension (grants) | Boundary/read-only viewer implemented; capability matrix extends (ADR-005). |
| FR-02 Task management | New (+ Deferred import) | Import read-only, P1, no webhooks/write-back (Review §G). |
| FR-03 Workflow authoring/versioning | Existing | Draft CAS, validate, publish, immutable versions all present (`drafts`, `publish.go`). No change. |
| FR-04 Workflow Run | Existing + Extension | Published-only start, idempotency, states, cancel idempotent exist; Task gate, timeout+precedence, cancel reason new; **no automatic retry** (PD-RS-3/4). |
| FR-05 Test Cycle | New | All P0 via design §3 incl. assignment events. |
| FR-06 Test Case/Suite | New | Immutable version content + append-only review events (Review v1.2 §1, ADR-013); deterministic `latest_approved` (PD-TV-3); run-start resolution snapshot (ratified ADR-007). |
| FR-07 Executions/Attempts | New | Lifecycle separated from outcome (ADR-009); explicit finality model — `lifecycle`/`final_outcome`/latest-completed/latest-active fields exposed, retry never shows a prior outcome as final (Review v1.2 §2, ADR-015). |
| FR-08 Manual Test Activity | New | Distinct from Approval (`waiting_kind`); completes without decision. |
| FR-09 Agent Teams | New | ADR-011. |
| FR-10 Evidence | Extension → New entity | ADR-004: no TTL inheritance; policy-or-infinity; full upload protocol (PD-EV-5/6). |
| FR-11 Failure analysis | Extension (schema exists) → New (persistence) | `analysis-v1` + analyzer step exist; persistence/history/confirm new; creation rules PD-FD-2/3/4 + Review v1.2 §3 (failed outcome never assumes `product_failure`; initial classification `inconclusive`; Outcome and Classification are separate types; no new classification values). |
| FR-12 Defect management | New (+ Deferred mapping) | Internal entity + explicit confirm (PD-FD-6); external mapping P1 read-only. |
| FR-13 QA Decision & Waiver | New | Append-only supersession events (ADR-010). Supersession/reopen semantics beyond the ratified append-only baseline: Product Decision. |
| FR-14 Reporting/metrics | New | All nine metrics with full metadata; formula sign-off: Product Decision gate (Phase 5). |
| FR-15 Audit & access | Existing + Extension | Audit table + server-side checks exist; actor types, filters, capability grants extend. |

## 3. Execution correctness (Brief §7)

| Requirement | Class | Notes |
|---|---|---|
| Run binds immutable version | Existing | FK + trigger. |
| Execution binds immutable case version | New | Composite FK to trigger-protected rows. |
| Durable new Attempt on retry | New | Append-only, UNIQUE(execution, attempt_no). |
| Outcome/classification queryable after restart | New | Corrected from v1.0's N/C — nothing persists today (Review §4.10); all facts transactional in PostgreSQL (ADR-002). |
| Infra errors ≠ product Fail | New | `error` + mandatory `error_kind`; excluded from all product-Fail metrics. |
| Idempotent, auditable cancellation | Existing | Verified `cancel.go`; reason added. |
| Duplicate delivery safety | Extension | Run/result idempotency existing; UNIQUE guards extended to attempts/defects/decisions. |
| Retry-safe evidence upload | New | Digest-verified chunk protocol (contracts §7). |
| Server-side state validation | New | Single transition-validator package (ADR-008). |
| Server-side authorization | Existing + Extension | `authorize` + capability grants. |

## 4. Security & governance (Brief §8)

Workspace/Project boundaries: Existing. Credential encryption + plaintext drop: Existing (`migrations/011/012`). Secrets never in payloads: Existing (hashes only). Viewer read-only: Existing. Decision/Waiver explicit permissions: New grants (`qa.decide`, `waiver.approve` — QA Reviewer+). Scoped auditable integration tokens: Deferred (P1). Actor-type audit: Extension (design §14).

## 5. Metrics — full specifications (Review §H)

All metrics: New. Every response carries `{value, numerator, denominator, scope, exclusions, time_window, calc_version}`; insufficient data (denominator 0 or required relationship missing) → `value:"N/A", insufficient_data:true` — never 0.

**Implementation gate (Product correction P1-9 — infrastructure is separable from formula freeze):** metric **infrastructure** (snapshot persistence, metadata envelopes, N/A semantics, report generation) may be built and metric snapshots/metadata may be prepared in Phase 5, but **no `calc_version` is frozen and no formula is considered final before Product signs off**. Until sign-off, computed values are emitted with `calc_version = "metrics-draft-N"` (monotonically bumped draft tag) and are explicitly not contractually stable. The gate applies to formula semantics only, not to the persistence layer.

**Exact definitions used by the formulas (subject to the same sign-off):**
- **Valid execution** — an execution with ≥1 **completed** attempt (any outcome); used by M2/M4/M9 denominators. Cancelled-only executions are not valid executions (see PD-FC-1 for their finality treatment).
- **Comparable executions (M8)** — executions of the **same `(test_case, version)`** across different Runs within the time window, each with ≥1 completed attempt; outcome comparison uses the finalized outcome (or latest-completed while in progress).
- **Retry recovery (M7)** — an execution whose attempt history contains a completed `failed` attempt followed (higher attempt_no) by a completed `passed` attempt; numerator counts distinct such cases; retries after `error` never count.
- **Evidence completeness (M6)** — among completed attempts on cases with `evidence_policy='required'`, the fraction having all required evidence kinds linked at `scope_kind='attempt'`; numerator/denominator are attempt-level, exclusion = policies ≠ required.
- **Defect Yield (M9)** — distinct defects with an **effective confirmation at report-snapshot time** (`confirmed_at IS NOT NULL`, confirmation not subsequently revoked by rejection/deferral, derived from `defect_confirmation_history`); denominator = distinct cases with ≥1 valid execution.

| # | Metric | Formula (numerator / denominator) | Required data / relationships | Exclusions | Zero-denominator behavior |
|---|---|---|---|---|---|
| M1 | Requirement Design Coverage | Requirements with ≥1 linked Test Case / testable requirements in scope ×100 | case `content.requirement_links` (external refs) × distinct requirement ids; scope filter | non-testable requirements (marked so by case metadata) | N/A |
| M2 | Requirement Execution Coverage | Requirements with ≥1 valid Test Execution / testable requirements in scope ×100 | M1 data + `test_executions` (≥1 completed attempt) | executions whose only attempts are non-completed | N/A |
| M3 | Test Case Traceability | Test Cases linked to ≥1 requirement / all Test Cases in scope ×100 | `test_case_versions.content` latest approved + requirement_links | archived cases | N/A |
| M4 | Test Execution Rate | Test Cases with ≥1 valid execution / eligible Test Cases in scope ×100 | latest approved versions × `test_executions` | archived/deprecated-only cases | N/A |
| M5 | Pass Rate | final Pass cases / (final Pass + final Fail cases) ×100 | `test_executions.final_outcome` in ('passed','failed') | **outcome='error' executions entirely** (never product Fail), 'inconclusive'/'blocked'/'skipped' | N/A |
| M6 | Evidence Completeness | results with all required evidence / results requiring evidence ×100 | attempts where case `evidence_policy='required'`, joined to `evidence(scope='attempt')` | cases with policy ≠ required | N/A |
| M7 | Retry Recovery Rate | cases moved from valid Fail to Pass after retry / cases retried after valid Fail ×100 | attempt histories: execution had a completed 'failed' attempt, later a 'passed' attempt | retries after 'error'; non-completed attempts | N/A |
| M8 | Flaky Test Rate | cases with inconsistent outcomes across comparable executions / cases with ≥2 comparable executions ×100 | executions of same case across runs within window; comparable = same version, completed | single-execution cases | N/A |
| M9 | Defect Yield | **unique confirmed Defects** / executed Test Cases ×100 | distinct defects with an **effective confirmation at report-snapshot time** — `confirmed_at IS NOT NULL` and the confirmation not subsequently revoked by a rejection/deferral transition (derived from `defect_confirmation_history`) / distinct cases with ≥1 completed attempt | unconfirmed defects; previously-confirmed-then-rejected/deferred defects; duplicate-defect inflation impossible (unique count) | N/A |

Executable test cases (implementation plan Phase 5): zero denominators → N/A; Error exclusion (error-only execution never enters M5 denominators); retry recovery (M7 counts fail→pass, not error→pass); flakiness (M8 inconsistent outcomes detection); unique confirmed defect counting (M9 with one defect linked to many failures counts once; unconfirmed defect counts zero).

## 6. Requires Product decision (consolidated, post-review)

1. Metric formula sign-off before `calc_version` freezes (Phase 5 gate; **infrastructure and draft snapshots may proceed with `metrics-draft-N` tags — only the freeze is gated**, P1-9).
2. Evidence retention **configured policy values, administrative controls and legal-deletion requirements** — the unconfigured behavior is settled (no automatic 7-day expiry, Review v1.2 §5); only what a configured policy should contain remains open.
3. QA Decision reopen/supersession refinements beyond the ratified append-only baseline (Domain Model §9.4 residue).
4. Personal vs Workspace Model Profiles (PRD §9.9) — deferred, not designed here.
5. Configurable Task transition matrices (PRD §9.1) — v1.2 fixes the exact matrix; configurability is future Product Decision.

## 7. Blocked by technical constraint

None. Every requirement above is satisfiable within the current stack (ADR-001).

## 8. Gap detail (change, migration impact, API impact, risk, tests)

For each New/Extension row, the proposed change, DDL, migration identifier, API endpoints with AuthN/AuthZ/idempotency/concurrency/audit, risks and test plans are specified in:
- `backend-domain-design.md` — entities, constraints, lifecycles, migrations `016`–`021`.
- `backend-api-contracts.md` — per-endpoint schemas, error cases, idempotency, pagination, audit codes, upload protocol.
- `backend-execution-design.md` — retry/timeout/cancellation correctness, attempt lifecycle, restart safety.
- `backend-integration-design.md` — read-only import, shadow metadata, dedup, conflict visibility.
- `backend-implementation-plan.md` — phases with dependencies, estimates, and the full test matrix (migration, API, concurrency, authorization, integration).

No implementation begins before Product approves this revised package (Review §7); the OpenAPI file is not edited in this milestone.
