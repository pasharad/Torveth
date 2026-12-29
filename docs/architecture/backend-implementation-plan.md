# Backend Implementation Plan — Torveth
**Status:** Backend assignment — v1.0 (proposal, pending Product review — no implementation begins before approval, Brief §11)
**Date:** 2026-12-29

## 0. Milestone branching

Per `AGENTS.md`: each phase is a `milestone/<name>` branch off latest `origin/main`, PR'd and maintainer-merged before the next phase starts. Phases 2+ branch after their dependency merges.

## Phase 1 — Task & Test Cycle foundations

**Scope:** migrations 016a: `tasks`, `test_cycles`, `run_cycle_assignments`, `runs` extensions (task/cycle/timeout/retry_policy/cancel_reason), audit `actor_type`; endpoints §1–§3 of the API contracts; Task transition validator + state tests; cycle lifecycle; run binding validations; cancel reason; metrics none yet.
**Depends on:** Product approval of these documents.
**Risks:** existing runs grandfathered with `task=NULL` (documented); OpenAPI doc update discipline.
**Estimate:** ~5–7 working days.
**Tests:** http tests for every endpoint (idempotency replays, CAS conflicts, transition matrix table-driven), migration test on a seeded dev DB, reconcile regression suite re-run.

## Phase 2 — Test Cases, Suites, Executions, Attempts

**Scope:** migration 016b: `test_cases(_versions)`, `test_suites(_versions)`; suite→plan snapshot at run start; `test_executions`, `test_attempts`; lazy creation on first test execution; retry endpoint; final-outcome policy; generated-case promotion path (`from-step-output`).
**Depends on:** Phase 1.
**Risks:** plan snapshot format change touches `internal/fixture` inputs (one coordinated change; workflow code only reads the plan it receives); `UNIQUE(run,test_case)` behavior for legacy plan shapes (snapshot-only, no backfill).
**Estimate:** ~7–9 days.
**Tests:** execution-creation policy tests, retry concurrency (parallel duplicate retry → one attempt), attempt immutability trigger test, suite snapshot reproducibility test, `UNIQUE`-constraint integration tests.

## Phase 3 — Evidence & Failures

**Scope:** migration 17a: `evidence` (reusing artifact store), precise-scope validation, evidence policies + incomplete flag + override; `failures`, `failure_classifications` with proposal/confirm/reclassify flow wired to the existing `failure-analyzer` step.
**Depends on:** Phase 2.
**Risks:** artifact size limits (512 KiB parts) — large media follow-up decision (ADR-004); scope validation strictness.
**Estimate:** ~5–6 days.
**Tests:** scope-rejection tests, override permission tests, classification history immutability, analyzer proposal→confirm E2E in the existing live-run test harness.

## Phase 4 — Defects, QA Decisions, Waivers

**Scope:** migration 17b: `defects`, `defect_links`, `qa_decisions` (+drafts), `waivers`; endpoints §9–§11; permission flags on members; exactly-one-scope enforcement; append-only supersession.
**Depends on:** Phase 3.
**Risks:** supersession update requires a narrow exception to the immutability trigger (only `superseded_by` column) — implemented as a dedicated trigger allowing only that column.
**Estimate:** ~6–8 days.
**Tests:** scope ambiguity 422, agent-cannot-decide (permission) test, waiver no-mutation guarantees, idempotent confirmations.

## Phase 5 — Agent Teams, Reports & metrics

**Scope:** `agent_teams(_members)`; publish-time team validation; `qa_reports` snapshots + `GET P/metrics` with the 9 Domain Model §7 metrics (numerator/denominator/exclusions/N/A semantics, `calc_version`); OpenAPI completion to v0.8.
**Depends on:** Phases 2–4 (metrics read executions/failures/defects/decisions).
**Risks:** metric query performance on growing tables (indexes planned); metric formula sign-off needed from Product before `calc_version` freezes.
**Estimate:** ~6–8 days.
**Tests:** metric computation table-driven tests (edge: zero denominators → N/A, error-exclusion, unique-defect counting), snapshot immutability, report generation E2E.

## Phase 6 — External integration (P1, after core)

**Scope:** `integrations`, `integration_jobs`, drainer; Defect mapping/sync; Task import (Jira/GitLab); conflict surfacing. Per `backend-integration-design.md`.
**Depends on:** Phases 1 & 4. Product decision requests in the integration design must be answered first.
**Estimate:** ~8–12 days.
**Tests:** sync job idempotency/retry, conflict visibility, no-auto-creation guarantees, credential isolation tests.

## Deferred / separate milestones (explicit non-goals for this plan)

- Personal Model Profiles (needs UX/precedence decisions, PRD §9.9).
- Configurable Task transitions (PRD §9.1).
- QA Decision delegation policy (Domain Model §9).
- Evidence object store beyond the bounded artifact store (ADR-004).
- Report export/delivery automation (P1).

## Risk register (cross-phase)

| Risk | Impact | Mitigation |
|---|---|---|
| Plan snapshot change breaks existing runs | High | additive fields only; legacy plans validated by reconcile suite; no backfill |
| Immutability trigger exceptions widen | Medium | only `superseded_by` gets a narrow exception; reviewed per phase |
| Metric formulas disputed | Medium | `calc_version` + Product sign-off gate before Phase 5 completion |
| Scope of OpenAPI grows unreviewed | Medium | contracts doc is the review artifact; OpenAPI updated phase-by-phase with diffs |
| `agent_pins`-style publish-time validation for teams | Low | reuse existing publish validation path |

## Definition of done per phase

Migration + endpoints + tests + OpenAPI diff + audit actions + updated `docs/architecture/backend-domain-mapping.md` classification for implemented items; PR with scope and verification results per AGENTS.md.
