# Backend Implementation Plan — Torveth
**Status:** Backend assignment — **v1.2.3** (v1.2.3 targeted consistency remediation applied; **no implementation begins before Product's explicit implementation-readiness approval**)
**Date:** 2026-12-29

## 0. Milestone branching

Per `AGENTS.md`: each phase is a `milestone/<name>` branch off the latest `origin/main`, PR'd and maintainer-merged before the next phase. Phases branch off their merged dependency. No Phase PR may merge without Product's implementation-readiness approval having been granted for the package.

## 1. Migration sequencing (canonical identifiers)

Follows `internal/control/migrations/NNN_name.sql` forward-only, checksummed, single-transaction convention (`internal/control/migrate.go`). Identical identifiers in `backend-domain-design.md` §1.

| Migration | Phase | Contents |
|---|---|---|
| `017_tasks_cycles_grants.sql` | 1 | `member_grants`, `idempotency_keys`, `audit` actor columns + `torveth-system` principal, `tasks`, `test_cycles`, `run_cycle_assignments` (+ trigger/view), `runs` extensions (`task`, `timeout_seconds`) |
| `018_test_assets.sql` | 2 | `test_cases`, `test_case_versions`, `case_review_events`, `test_suites`, `test_suite_versions`, `suite_review_events`, `test_executions`, `test_attempts` |
| `019_manual_evidence.sql` | 3 | `manual_activities`, `manual_activity_submissions`, `evidence_uploads`, `evidence_upload_parts`, `evidence`, `evidence_parts` |
| `020_quality.sql` | 4 | `failures`, `failure_classifications`, `defects`, `defect_links`, `defect_confirmation_history`, `qa_decision_drafts`, `qa_decisions`, `qa_decision_supersessions`, `waivers` |
| `021_teams_reports.sql` | 5 | `agent_teams`, `agent_team_versions`, `versions.team_pins`, `requirement_inventories`, `requirement_inventory_items`, `qa_reports`, `report_jobs` |
| `022_integrations.sql` | 6 (P1) | `integrations`, `integration_jobs`, `task_external_mappings`, `task_external_changes`, `defect_external_mappings` |

**Numbering basis:** the last existing migration at `origin/main` @ `e7f7846` is **`016_admin_step_types.sql`** **[Verified]**. If other migrations land first, numbers shift monotonically — the **names and order** are the contract, not the absolute numbers.

**v1.2.2 changes to sequencing:** (a) `member_grants` and `idempotency_keys` moved from the old `021` into `017` (Phase 1 endpoints are capability-checked and idempotent — A-1); (b) `requirement_inventories`/`requirement_inventory_items`/`report_jobs` added to `021`; (c) no `runs.cancel_reason` (immutable `runs`, A-2).

## 2. Phase 1 — Tasks, Cycles, Run binding, capability grants (P0)

- **Depends on:** Product's explicit implementation-readiness approval (pending). No unresolved Product decision blocks Phase 1.
- **Migration:** `017_tasks_cycles_grants.sql`.
- **Domain operations:** Task create/edit/transition/reopen/archive/unarchive with the exact transition validator (Domain Design §2.1); Run-start eligibility matrix (P0-2, §2.2); Cycle lifecycle incl. completion gate (PD-RC-6) and locking protocol (P0-1, §3.2); Run–Cycle assign/reassign/revoke event APIs; `effectiveCapabilities(role, grants)` resolver + grant administration; idempotency store; typed actor/audit.
- **API endpoints:** §1 Tasks (create/list/detail/update/transition/reopen/archive/unarchive), §2 Cycles (create/list/detail/activate/cancel/complete), §3 Runs (start extended, detail extended, `POST P/runs/{run}/cycle`, `/cycle/revoke`, `/cycle-history`, `GET P/cycles/{cycle}/runs`, cancel extended), §14 `POST W/members/{actor}/grants`, `GET P/me/permissions`, `GET W/audit` filters.
- **Authorization:** capability-first `requireCapability` on every new endpoint (`task.manage`, `run.start`, `run.cancel`, `workspace.grants`, `workspace.read`, `workspace.audit`); `GET P/me/permissions` returns the caller's effective capabilities applicable in the project.
- **Audit events:** `task.create|update|transition|reopen|archive|unarchive`, `cycle.create|activate|cancel|complete`, `run.start|cycle_assign|cycle_reassign|cycle_revoke|cancel|timeout`, `member.grant|member.revoke`.
- **Concurrency guarantees:** Cycle-row lock + `enforce_open_cycle` trigger (assign vs complete, reassign vs complete, reassign ×2, revoke vs complete); Task row `FOR SHARE`/`FOR UPDATE` (run start vs transition); advisory-lock ordering (ADR-017); idempotency key replay/conflict.
- **Unit tests:** transition matrix every edge incl. resume-from-hold and reopen; eligibility matrix every status × archived; `effectiveCapabilities` default/grant/revoke precedence; grant not-revocable for Owner/Admin; task-id normalization; cycle lock-order helper.
- **Database integration tests:** migration on seeded dev DB; trigger `cycle_closed` / `run_cycle_assigned` / `assignment_not_current`; assign vs complete race (two sessions → exactly one outcome: assign wins then complete 409 `cycle.runs_active`, or complete wins then assign 409 `cycle.closed`); reassign vs complete (source/destination); concurrent reassign ×2; concurrent assign ×2 → one 201, one 409; phantom-membership test (membership insert blocked behind completion lock); revocation double-revoke; run-start vs transition-to-qa_complete; idempotency same-key/different-body.
- **HTTP contract tests:** every endpoint success + every documented error code (401/403/404/409/422); Task×Run-start eligibility responses (`reason`); cycle-history pagination.
- **Authorization tests:** per capability positive/negative for all six roles (default matrix) + explicit grant/revoke; no role bypass.
- **OpenAPI changes:** all §1–§3 and §14 paths/schemas/errors in `docs/control.openapi.yaml`, same PR, with rendered diff summary.
- **Domain Mapping changes:** Task, Cycle, Run–Cycle membership, capability grants, idempotency → implemented.
- **Exit criteria:** all DoD items (§4) met; all concurrency races above have automated tests; no unresolved Product decision touches Phase 1.

## 3. Phase 2 — Test Cases/Suites, Executions, Attempts (P0)

- **Depends on:** Phase 1.
- **Migration:** `018_test_assets.sql`.
- **Domain operations:** case/suite CRUD with immutable versions + append-only review events (P0-4, transition matrix, `expected_status`); effective-status + `latest_approved` derivation; suite version creation + dry-run resolution; run-start resolution snapshot in plan; `test_executions` (dedup per case version) + atomic execution+attempt-1 creation; attempt lifecycle + finality (ADR-015); retry transaction (ADR-021); `from-step-output`.
- **API endpoints:** §4 Test Cases & Suites (all incl. review actions + review-history + resolve), §5 Executions & Attempts (list/detail/attempts/retry/start/complete/cancel).
- **Authorization:** `case.edit`, `case.approve`, `run.start`, `workspace.read` (capability-first).
- **Audit events:** `case.create|version.create|version.submit_review|version.approve|version.reject|version.deprecate|version.archive|archive|import_from_output`, `suite.*`, `attempt.retry|start|complete|cancel`.
- **Concurrency guarantees:** review serialization (exclusive version-row lock, seq allocation, 409 `case.review_conflict`, idempotent replay); retry serialization (execution-row lock, `one_active_attempt`, 409 `attempt.active_exists`); execution-ensure uniqueness; attempt terminal freeze.
- **Unit tests:** effective-status derivation (all event sequences); `latest_approved` ignores draft/rejected/newer unapproved; review transition matrix; finality rule for executions with ≥1 completed attempt (in-progress with prior completed → latest-completed only; cancelled-later attempt skipped; retry re-opens finalized; prior finalization preserved).
- **Database integration tests:** concurrent review approve vs reject (one 201, other 409 `case.review_conflict`); concurrent identical approve (idempotent 200/one event); seq uniqueness; version immutability trigger; concurrent retry ×2 (one 201, other 409 `attempt.active_exists`); retry while active → 409; execution identity (multi-suite membership → one execution; two versions → two executions); active-attempt partial index; finality transitions.
- **HTTP contract tests:** all §4/§5 endpoints + errors; derived fields (`reviewer`, `approved_at`, `effective_status`) not columns; response schema.
- **Authorization tests:** `case.edit` vs `case.approve` separation; `run.start` retry; negative roles.
- **OpenAPI changes:** §4/§5 in same PR + diff summary.
- **Domain Mapping changes:** Test Case/Suite/Execution/Attempt → implemented.
- **PD-FC-1 (OPEN):** blocked only — all-cancelled finality branch, its `final_outcome NOT NULL` CHECK (and option-B `finalization_reason`), its API shape, its tests (and option-C run/cycle-completion gate change). **Everything else in Phase 2 proceeds** once Phase 1 is merged; the all-cancelled slice is a small follow-up PR after Product ratifies.

## 4. Phase 3 — Manual Activities & Evidence (P0)

- **Depends on:** Phase 2.
- **Migration:** `019_manual_evidence.sql`.
- **Domain operations:** `manual-test` step kind + wait signal; activity assign/submit/cancel; submission→new manual Attempt + new Submission (P0-7); evidence upload protocol (init/chunk/complete, 512 KiB chunks, ≤64 MiB, ≤128 parts, digest verify, resume, orphan GC); direct ≤512 KiB path; scope resolver; policy-or-infinity (no TTL); evidence-incomplete + override; retention expire/delete.
- **API endpoints:** §6 Manual Activities, §7 Evidence (uploads, chunks, complete, direct create, get/content, list, expire, delete).
- **Authorization:** `activity.assign`, `activity.submit`, `evidence.override`, `evidence.retention`, upload capability per scope.
- **Audit events:** `activity.assign|submit|cancel`, `evidence.upload|commit|read|expire|delete`, `evidence.override`.
- **Concurrency guarantees:** activity-row lock (submission_no); execution-row lock (attempt_no); chunk idempotency; complete transaction; retention transaction (state then part delete under guard).
- **Unit tests:** digest/part math; chunk size validation; scope resolver precision (broader → suggested scope); evidence_complete computation from pinned policy; override rules.
- **Database integration tests:** migration; concurrent submit → two consecutive submissions/attempts; same-Idempotency-Key replay → one; part CHECK rejection; digest mismatch leaves session open; delete part while active rejected; expiry removes parts keeps metadata; no 7-day TTL.
- **HTTP contract tests:** upload lifecycle, resume, 410 on expired content, 413/415/422 errors; manual submission response.
- **Authorization tests:** assign/submit/override/retention per role.
- **OpenAPI changes:** §6/§7 + diff summary.
- **Domain Mapping changes:** Manual Activity, Evidence → implemented.
- **Exit criteria:** DoD; upload resume and concurrency tests green.

## 5. Phase 4 — Failures, Defects, QA Decisions, Waivers (P0)

- **Depends on:** Phase 3.
- **Migration:** `020_quality.sql`.
- **Domain operations:** Failure creation rules (ADR-014); classification proposal/confirm/reclassify with seq; analyzer wiring (`failure.propose` agent-only); Defect CRUD + full transition matrix + append-only confirmation history (P1-8) + resolver-validated links; QA Decision drafts + confirm + sequenced same-target supersession (P0-6); Waiver lifecycle.
- **API endpoints:** §8 Failures, §9 Defects, §10 QA Decisions, §11 Waivers.
- **Authorization:** `failure.propose` (agent path), `failure.classify`, `defect.manage`, `defect.confirm`, `decision.propose` (agent path), `qa.decide`, `waiver.request|approve|revoke`.
- **Audit events:** `failure.record`, `classification.propose|confirm|reclassify`, `defect.create|update|confirm|reject|defer|resolve|close|reopen|transition|link|unlink`, `decision.recommend|decide`, `waiver.request|approve|revoke`.
- **Concurrency guarantees:** failure-row lock (classification seq); defect-row lock (confirmation seq); target-row lock (decision_seq/supersession_seq, 409 `decision.supersession_conflict`); same-target composite FKs; supersession trigger; waiver state idempotency.
- **Unit tests:** creation-rule matrix; classification transition rules; defect transition matrix (every edge, capability, reason); effective-confirmation derivation; supersession linearity; waiver CHECKs.
- **Database integration tests:** concurrent classification; concurrent defect transitions; concurrent QA decisions on same target (one wins, loser 409 or explicit supersession); cross-target supersession rejected by FK; self-supersession rejected; double supersession rejected; equal-timestamp ordering by sequence; append-only triggers; `TestWaiverNeverMutatesTargets`.
- **HTTP contract tests:** all §8–§11 endpoints + errors; agent-kind spoofing rejected 422.
- **Authorization tests:** per capability incl. agent-only `failure.propose` and `decision.propose` (human token → 403; client actor fields → 422 `actor.forbidden_field`).
- **OpenAPI changes:** §8–§11 + diff summary.
- **Domain Mapping changes:** Failure/Classification/Defect/Decision/Waiver → implemented.

## 6. Phase 5 — Agent Teams, Requirement Inventories, Reports & Metrics (P0)

- **Depends on:** Phases 2–4 (metrics read executions/attempts/failures/defects/decisions).
- **Product gate (placed at Phase 5 entry):** metric formulas are **Draft / Pending Product Sign-off**. Metric **infrastructure** (envelope, N/A semantics, `metrics-draft-N` tags, report snapshot) may be implemented in Phase 5; **freezing `calc_version` or declaring formulas final requires explicit Product sign-off** and is not part of the Phase 5 exit criteria. The gate does not block Teams, Requirement inventory or report infrastructure.
- **Migration:** `021_teams_reports.sql`.
- **Domain operations:** workspace-scoped agent teams + immutable versions; publish-time `team_pins`; authority intersection; requirement inventories (declaration, dedup, invalidation — P0-10); report scope validation, preview (REPEATABLE READ), immutable snapshot, provenance, async `report_jobs` (P0-11, P1-12); nine metrics per final report §5.
- **API endpoints:** §12 Agent Teams, §13 Requirement inventories / Reports / Metrics, `GET P/reports/{id}` etc.
- **Authorization:** `team.manage`, `requirement.manage`, `report.generate`, `report.export` (P1), `workspace.read`.
- **Audit events:** `team.version.create|approve`, `requirement.inventory.create|invalidate`, `report.preview|generate`, `metric.read`.
- **Concurrency guarantees:** team `base_version` CAS; inventory immutability; snapshot immutability trigger; report job state.
- **Unit tests:** metric formulas against the definition table incl. the example sequences (M5 finalized unit; M7 final outcome; M8 finalized only; M6 historical; M9 effective confirmation at snapshot time; M1/M2 inventory completeness → N/A); scope validation; provenance digest.
- **Database integration tests:** migration; report immutability; later state changes do not alter stored snapshot; async job completion; inventory item dedup; team pinning.
- **HTTP contract tests:** all §12/§13 endpoints + errors (422 `report.scope_invalid`, 409 scope conflicts); N/A envelopes.
- **Authorization tests:** `report.generate` not available to Viewer/Builder/Operator; `team.manage`; `requirement.manage`.
- **OpenAPI changes:** §12/§13 + diff summary.
- **Domain Mapping changes:** Agent Team, Requirement inventory, Report, Metrics → implemented.
- **Exit criteria:** DoD; metric tests green with `metrics-draft-N` tags; formula freeze explicitly **not** claimed.

## 7. Phase 6 — External integrations (P1, separate from core)

- **Depends on:** Phases 1 & 4. Kept P1 and separate.
- **Migration:** `022_integrations.sql`.
- **Domain operations:** integrations registry (one **active** per provider+kind, disabled history retained — P1-9); integration jobs (poll_scan window dedup, sync_item change dedup, retry-in-place, manual refresh transaction with deterministic 200-reused/202-created response and cursor atomicity — P1-6, R8); cursors; read-only Task import + shadow metadata + change history + conflict metadata (P1-10); Defect external mapping with read-only shadow sync and link-existing-only outbound (P1-7).
- **API endpoints:** integration config CRUD, manual refresh/retry, `POST P/tasks/import`, `POST P/tasks/{task}/refresh-source`, `POST P/defects/{defect}/link-external`, mapping reads.
- **Authorization:** `integration.manage` (Owner/Admin only).
- **Audit events:** `integration.create|update|disable`, `integration.refresh`, `integration.job.retry`, `task.import`, `defect.link_external`, sync conflict events (`actor_type='system'`).
- **Concurrency guarantees:** partial unique index one active config; job dedup unique + inflight scan index; integration-row lock for manual refresh (deterministic 200 reused / 202 created) and for cursor update + scan completion in one transaction (R8).
- **Unit tests:** dedup_key construction per case; conflict detection 3-way; cursor advance; retry backoff.
- **Database integration tests:** migration; duplicate tick returns existing job; new window runs; unchanged data no writes; new external change new job; failed job retried in place; enable second config → 409; local Task fields never overwritten.
- **HTTP contract tests:** endpoints + 409/422/429.
- **Authorization tests:** Owner/Admin only.
- **OpenAPI changes:** integration endpoints + diff summary.
- **Domain Mapping changes:** integration entities → implemented (P1).

## 8. Definition of done per phase

**OpenAPI policy:** each implementation phase updates `docs/control.openapi.yaml` **in the same PR** and includes a rendered diff summary (added paths/schemas/error codes). A phase is not done if endpoints exist in code but not in the spec, or vice versa.

A phase is done when **all** hold:
1. Migration applied and covered by a migration test on a seeded dev DB.
2. All endpoints of the phase implemented with HTTP tests (success + every documented error code).
3. Concurrency tests for every race the design documents (Phase 1: assign/complete/reassign; Phase 2: review, retry; Phase 3: submission, upload; Phase 4: decisions, classifications, defects; Phase 5: report snapshots; Phase 6: polling dedup).
4. Authorization (capability) tests per the Canonical Capability Registry, including negative cases per role.
5. Integration tests where cross-component behavior changes (Temporal worker, reconciler).
6. Audit actions emitted for every mutation, asserted in tests.
7. `docs/control.openapi.yaml` updated in the same PR with a diff summary.
8. `backend-domain-mapping.md` classification updated for implemented items.
9. Full check suite green; PR per `AGENTS.md` with scope and verification results; merging left to the maintainer.

## 9. Deferred / separate milestones

- Personal Model Profiles (Product Decision, PRD §9.9). Configurable Task transitions (PRD §9.1). QA Decision delegation. Report export/delivery (P1). Webhooks, write-back (out of v1). PD-FC-1 follow-up slice (after ratification).

## 10. Risk register (cross-phase)

| Risk | Impact | Mitigation |
|---|---|---|
| Plan snapshot change breaks existing runs | High | additive fields only; reconcile suite covers both shapes; no backfill |
| Immutability triggers widened | Medium | only documented whitelisted columns (in-progress attempt, evidence retention); per-phase review |
| Metric formulas disputed | Medium | `metrics-draft-N` until sign-off; freeze is the gate, not the infrastructure |
| Cycle lock contention | Low | lock held only for the short membership/completion transaction; documented global order |
| PD-FC-1 delays Phase 2 | Low | only the all-cancelled slice blocked; rest of Phase 2 proceeds |
| OpenAPI drift | Medium | same-PR OpenAPI update + diff summary enforced by DoD |
| Grant seeding from legacy roles | Low | explicit resolver; approval grants never derived from editor |
| Integration polling dedup mistakes | Medium | explicit case table (P1-6) + tests |
