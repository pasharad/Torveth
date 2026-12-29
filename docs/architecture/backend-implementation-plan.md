# Backend Implementation Plan — Torveth
**Status:** Backend assignment — v1.2 (final specification corrections; pending Product implementation-readiness review — **no implementation begins before approval**, Review §5)
**Date:** 2026-12-29

## 0. Milestone branching

Per `AGENTS.md`: each phase is a `milestone/<name>` branch off the latest `origin/main`, PR'd and maintainer-merged before the next phase. Phases branch off their merged dependency.

## 1. Migration sequencing (canonical identifiers — reconciled with the repo convention)

Follows the existing `internal/control/migrations/NNN_name.sql` forward-only, checksummed, single-transaction convention (`internal/control/migrate.go`). Identical identifiers are used in `backend-domain-design.md` §1 — one set across both documents (resolves Review §4.9):

| Migration | Phase | Contents |
|---|---|---|
| `016_tasks_cycles.sql` | 1 | tasks, test_cycles, run_cycle_assignments, runs extensions, audit actor columns, system principal |
| `017_test_assets.sql` | 2 | test_cases, test_case_versions, case_review_events, test_suites, test_suite_versions, suite_review_events, test_executions, test_attempts |
| `018_manual_evidence.sql` | 3 | manual_activities, manual_activity_submissions, evidence, evidence_uploads, evidence_parts |
| `019_quality.sql` | 4 | failures, failure_classifications, defects, defect_links, defect_confirmation_history, qa_decision_drafts, qa_decisions, qa_decision_supersessions, waivers |
| `020_teams_reports_grants.sql` | 5 | agent_teams, agent_team_versions, versions.team_pins, member_grants, qa_reports |
| `021_integrations.sql` | 6 (P1) | integrations, integration_jobs, task_external_mappings, task_external_changes, defect_external_mappings |

Migration numbering assumes `015_workflow_templates.sql` remains the last merged migration (verified @ `e7f7846`); if other migrations land first, numbering shifts monotonically — the **names and order** are the contract, not the absolute numbers.

## Phase 1 — Tasks, Cycles, Run binding (P0)

**Scope:** migration `016`; Task CRUD/list/search/transition/reopen/archive endpoints + the exact transition validator (incl. `resumed_status` on-hold model — PD-TL-4/5); Cycle lifecycle incl. completion gate "no non-terminal assigned runs" (PD-RC-6); run start extended with Task eligibility (PD-TL-2/3), optional cycle-at-creation (PD-RC-1), timeout precedence (PD-RS-6), cancel reason; run-cycle assign/reassign/revoke event APIs with revocation-reference integrity, per-run advisory locking and atomic reassignment (PD-RC-2/4/5/8, Review v1.2 §4); audit actor_type + system principal; seed transition table-tests.
**Depends on:** second Product approval of this package.
**Risks:** legacy `runs.task=NULL` grandfathering (documented; only new runs require Task); assignment-view performance (indexed events).
**Estimate:** 6–8 days.
**Tests:** migration test on a seeded dev DB; transition-matrix table tests (every valid/invalid edge incl. resume-from-hold and reopen); cycle completion gate test with live + terminal runs; run-start eligibility (each ineligible status); idempotency replay & 409; **assignment-event concurrency tests** (simultaneous assign to two cycles → exactly one wins, other 409; simultaneous reassignment + revocation race → serialized, no orphaned/duplicate membership; revocation of an already-revoked assignment → 409; reassignment across a completed Cycle → 409 both legs); assignment-event ordering (assign→revoke→assign derivation; current-cycle view correctness); authorization tests per capability; http tests for all endpoints incl. `cycle-history`; existing reconcile suite regression.

## Phase 2 — Test Cases/Suites, Executions, Attempts (P0)

**Scope:** migration `017`; case/suite CRUD with immutable versions + append-only review events (`case_review_events`/`suite_review_events`) incl. approve/reject (PD-TV-1/2, Review v1.2 §1); deterministic effective-status + `latest_approved` derivation (PD-TV-3); suite version creation + dry-run resolution endpoint; run-start membership resolution snapshot persisted in plan (PD-TV-5/6); `test_executions` (UNIQUE(run,test_case)) with explicit `lifecycle` finality model (ADR-015); attempt lifecycle (queued/running/completed/cancelled) separated from outcome (ADR-009); retry endpoint with finalize-reopen semantics (PD-RS-1); `from-step-output` generated-draft import.
**Depends on:** Phase 1.
**Risks:** plan snapshot shape change — additive fields only, legacy plans validated by the reconcile suite; Typed-outputs activity gains the idempotent execution/attempt-ensure side effect (bounded orchestration touch).
**Estimate:** 8–10 days.
**Tests:** **version immutability + review event tests** (content never mutates on any review action; reject preserves prior approval history; `latest_approved` ignores draft/rejected/newer versions — PD-TV-3; concurrent review actions serialize → 409); Run snapshot reproducibility (later case edits don't change prior run contents); retry concurrency (parallel duplicate retry → one winner); attempt lifecycle CHECKs (outcome required only when completed; error⇒error_kind); **finality tests** (in-progress execution with completed prior attempt exposes latest-completed but not final; later-cancelled attempt doesn't overwrite earlier completed outcome; all-cancelled → `'inconclusive'` finalization; new retry re-opens a finalized execution and prior finalization stays in history); immutability trigger tests; migration + http + authorization tests.

## Phase 3 — Manual Activities & Evidence (P0)

**Scope:** migration `018` incl. `evidence_parts`; `manual-test` step kind + wait mechanism (reusing the approval signal path, disambiguated `waiting_kind`); activity assign/submit/cancel; submission→manual-attempt path; evidence upload protocol (init/chunk/complete with digest verification, resume, orphan GC — PD-EV-5) with **chunks fixed at 512 KiB and `evidence_parts` storage (ADR-016, Review v1.2 §5)**, size/media limits (PD-EV-6), scope set incl. `manual_activity` (PD-EV-7), Go-resolver precise-scope validation (PD-EV-8); policy-or-infinity binary expiry (PD-EV-2/3); evidence-incomplete flagging + override.
**Depends on:** Phase 2.
**Risks:** 128-part bound at 64 MiB (within proven pattern scale); scope resolver strictness.
**Estimate:** 6–8 days.
**Tests:** upload protocol tests (digest mismatch, out-of-order chunk, resume after interruption, orphan expiry without evidence row, part-size CHECK rejection on oversize chunk); scope-rejection tests incl. suggested-scope response; TTL test (no inherited 7-day expiry; configured and unconfigured cases; metadata queryable after expiry); override permission test; manual activity submission creating a manual attempt; http/authorization tests.

## Phase 4 — Failures, Defects, QA Decisions, Waivers (P0)

**Scope:** migration `019`; Failure creation rules (PD-FD-2/3/4 + Review v1.2 §3: failed→Failure with initial classification `inconclusive` — never `product_failure`; error→diagnosed-only; inconclusive→explicit-only); classification proposal/confirm/reclassify history; analyzer agent proposal wiring; Defect CRUD + confirm with append-only confirmation history (Review v1.2 §6) + links (resolver-validated); QA Decision drafts (agent path) + human confirm (PD-QD-1…5) + append-only supersession events (ADR-010); Waiver request/approve/revoke/lazy-expiry with concrete scope model.
**Depends on:** Phase 3 (failures reference attempts; decisions reference evidence).
**Risks:** supersession derivation queries; waiver authorization rules (approver-self revoke).
**Estimate:** 7–9 days.
**Tests:** failure auto-creation matrix (failed → `inconclusive` initial classification, never `product_failure`; error-diagnosed/error-bare/inconclusive); classification history immutability + agent-proposal-never-confirms; agent-cannot-confirm test (draft ≠ decision, 403 on forged agent kind); exactly-one-scope 422; supersession event tests (history preserved, no row mutation); `TestWaiverNeverMutatesTargets` (asserts zero writes outside waivers/audit); defect confirm idempotency + 409; **confirmation history tests (unconfirm via reject/defer keeps history; re-confirm after deferred→open appends new event; creator-with-confirm-grant allowed)**; authorization tests incl. `defect.manage`/`defect.confirm` default consistency; http tests.

## Phase 5 — Agent Teams, Grants, Reports & Metrics (P0)

**Scope:** migration `020`; workspace-scoped agent teams + immutable versions (ADR-011); publish-time `team_pins` resolution; authority intersection enforcement; `member_grants` capability matrix + admin API (ADR-005) with seeding; QA Report snapshots; all nine Domain Model §7 metrics with full metadata (numerator/denominator/scope/exclusions/time_window/calc_version) and N/A semantics.
**Depends on:** Phases 2–4 (metrics read executions/attempts/failures/defects/decisions).
**Risks:** metric formula sign-off is a **Product Decision gate** before `calc_version` freezes; query performance (indexes per design §12/§13).
**Estimate:** 6–8 days.
**Tests:** team version immutability + publish pinning (later edits don't alter published composition); authority intersection test (agent cannot exceed workflow config or grants); grant matrix authorization tests per capability; **metric tests (Review §H + Review v1.2 §3)**: zero denominators → N/A; `error` exclusion from Pass Rate; retry recovery (fail→pass after retry counted; classification state never affects outcome metrics); flakiness (inconsistent outcomes across ≥2 comparable executions); unique **confirmed** defect counting (multiple failures, one defect; unconfirmed defect excluded; rejected-after-confirm excluded); snapshot immutability; report generation E2E.

## Phase 6 — External integrations (P1, separate from core)

**Scope:** migration `021`; integrations registry + encrypted credential reuse; `integration_jobs` drainer with backoff; read-only Task import + shadow metadata + change history + dedup (Review §G); manual refresh + scheduled polling (no webhooks, no write-back); Defect external mapping with read-only shadow sync and visible conflicts.
**Depends on:** Phases 1 & 4. Kept P1 and separate from P0 per Review §5.
**Estimate:** 8–12 days.
**Tests:** sync job idempotency/retry/backoff; dedup on `dedup_key`; read-only guarantees (local Task/Defect substance never modified by sync — asserted by test); conflict visibility; credential isolation; polling scheduler tests.

## Deferred / separate milestones

- Personal Model Profiles (Product Decision, PRD §9.9). Configurable Task transitions (PRD §9.1). QA Decision delegation (Domain Model §9). Evidence object store beyond the bounded artifact store (ADR-004 follow-up, blocked on retention defaults Product Decision). Report export/delivery (P1). Webhooks, write-back (out of v1 per Review §G).

## Risk register (cross-phase)

| Risk | Impact | Mitigation |
|---|---|---|
| Plan snapshot change breaks existing runs | High | additive fields only; reconcile suite covers both shapes; no backfill |
| Immutability triggers widened | Medium | only the documented whitelisted in-progress attempt columns + evidence retention_state; per-phase review |
| Metric formulas disputed | Medium | `calc_version` + Product sign-off gate in Phase 5 |
| Assignment-event view performance | Medium | indexed events + materialized current-cycle view |
| OpenAPI drift | Medium | contracts doc is the review artifact; OpenAPI updated phase-by-phase with diffs (not edited in this milestone per Review §7) |
| Grant seeding from legacy roles | Low | explicit seeding table; approval grants never derived from editor |

## Definition of done per phase

Migration (tested) + endpoints (http tests) + concurrency tests + authorization (grant) tests + integration tests where cross-component + OpenAPI diff + audit actions implemented + `backend-domain-mapping.md` classification updated for the implemented items. PR per `AGENTS.md` with scope and verification results; merging left to the maintainer.
