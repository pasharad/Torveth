# Backend v1.2.2 — Change Log
**Status:** v1.2.2 deliverable A — remediation of the v1.2.1 Backend Design Package against the Product Domain Model v1.0, PRD v1.0, UX Design v1.2 and repository evidence at `origin/main` @ `e7f7846`.
**Date:** 2026-12-29
**Scope:** documentation only. No application code, Go source, migrations or OpenAPI edits were made in this milestone.

Each entry: Finding ID · previous behavior/design · corrected behavior/design · documents/sections changed · DDL/API/transaction/test impact · Product decision dependency.

## P0 findings

### P0-1 — Run–Cycle Assignment vs Cycle Completion race
- **Previous (v1.2.1):** membership operations used a per-Run advisory lock only; Cycle completion checked membership without locking the Cycle row; closed-Cycle membership was an application pre-check; the `run_cycle_assignments` self-FK omitted `workspace`/`project`/`test_cycle`.
- **Corrected:** global lock order — (1) per-Run advisory lock, (2) Cycle row locks `FOR UPDATE` in ascending id order (source+destination for reassignment), (3) Task row where needed; completion locks its Cycle row `FOR UPDATE`, checks all member Runs after the lock, and updates status in the same transaction; database trigger `enforce_open_cycle` holds `FOR SHARE` on the Cycle row, rejects inserts into closed Cycles (`cycle_closed`) and enforces one unrevoked `assigned` event per Run (`run_cycle_assigned`, `assignment_not_current`); self-FK is composite `(workspace, project, run, test_cycle, revoked_assignment)`; `rca_one_revocation` partial unique index.
- **Documents:** Domain Design §3.1–§3.2, §16, §17; ADR-003, ADR-017; API Contracts §2–§3; Execution Design §2, §9; Implementation Plan Phase 1; UX Impact §1.
- **DDL/API/transaction/test:** trigger + view + indexes; 409 `cycle.closed` / `cycle.runs_active` / `run.cycle_assigned` / `assignment.already_revoked`; explicit transaction pseudocode; Phase 1 concurrency tests (Assign vs Complete, Reassign vs Complete, concurrent Reassign ×2, phantom membership, double revoke).
- **Product decision dependency:** none.

### P0-2 — Task Status × Run Start Eligibility matrix
- **Previous:** prose listed prohibited statuses without a complete matrix; `qa_complete` was not explicitly barred from starting Runs.
- **Corrected:** complete 8-row matrix (draft, open, in_progress, ready_for_qa, in_qa, qa_complete, on_hold, cancelled + archived) with Run start, required transition, Run–Cycle assignment, and capability per row; `qa_complete` requires explicit Reopen (`422 task.run_ineligible` with `reason:"qa_complete"`); race-safe via task-row `FOR SHARE`/`FOR UPDATE`.
- **Documents:** Domain Design §2.2; API Contracts §1, §3; Execution Design §2; ADR-008 (matrix reference); Implementation Plan Phase 1; UX Impact §2.
- **DDL/API/transaction/test:** task-row lock; 422 `task.run_ineligible` with `reason`; 409 `task.terminal`; matrix unit tests + race test.
- **Product decision dependency:** none (recommended interpretation adopted — QA Complete blocks new Runs until explicit Reopen).

### P0-3 — Canonical Capability Registry and six-role matrix
- **Previous:** registry omitted `workspace.principals`; `report.generate` lacked a role mapping; API mixed role-first and capability checks; `failure.propose` was shown as a human role grant; `member_grants` had no revoke effect.
- **Corrected:** one 29-row registry (ID, resource, action, scope, description, defaults, actor type, endpoints) including `workspace.principals`, `report.generate`, `evidence.retention`, `requirement.manage`, `workspace.audit`, `report.export`; complete 6-role × 29-capability matrix with no blank cells; `failure.propose` is Agent-only (no human role); capability-first authorization with explicit precedence (Owner/Admin always hold all; explicit grant/revoke overrides defaults; only Owner/Admin write grants; audited); `member_grants.effect` added; moved to migration `017`.
- **Documents:** Domain Design §12, §12.1, §12.2; ADR-005; API Contracts §0, §14; Execution Design §8; Integration Design §0; Implementation Plan Phase 1; UX Impact §3.
- **DDL/API/transaction/test:** `member_grants(workspace, principal, grant_name, effect, set_by, set_at, reason)`; `POST W/members/{actor}/grants` with `effect`; 422 `grant.unknown_capability` / `grant.not_revocable`; authorization tests for all six roles.
- **Product decision dependency:** none.

### P0-4 — Concurrent Test Case / Suite Review
- **Previous:** review used `FOR SHARE` on the version row; concurrent reviewers could both proceed; no `expected_status`; transition matrix not stated explicitly; "already approved cannot be rejected" not stated.
- **Corrected:** exclusive `FOR UPDATE` on the exact version row; sequence allocated under that lock; `expected_status` required (409 `case.review_conflict` on mismatch; 422 `case.invalid_review_transition` on statically invalid edges); explicit transition matrix for Test Case and Suite versions (approved → reject is forbidden; rejected → approve/submit forbidden; rejected stays rejected; edit creates new Draft); Idempotency-Key replay returns stored response; `reviewer`/`approved_at` derived (P1-7).
- **Documents:** Domain Design §4, §16; ADR-013; API Contracts §4; Implementation Plan Phase 2; UX Impact §4.
- **DDL/API/transaction/test:** no DDL change beyond CHECK `reject` reason; API `expected_status`; transaction pseudocode; concurrent approve/reject, concurrent identical approve, seq tests.
- **Product decision dependency:** none.

### P0-5 — Open Product Decision PD-FC-1 (all-cancelled attempts)
- **Previous:** schema `CHECK((lifecycle='finalized') = (final_outcome IS NOT NULL))` and the finality rule embodied option A while labelled "not frozen".
- **Corrected:** schema constrains only what all options share (`in_progress ⇒ final_outcome IS NULL`; `finalized ⇔ finalized_at IS NOT NULL`); option-neutral DDL; A/B/C decision record with semantics/DDL/API/UX/retry/metrics/risks; recommendation A labelled **Proposed — Not Ratified**; exact list of blocked Phase 2 parts; everything else unblocked.
- **Documents:** Domain Design §0.1, §5, §5.1, §5.5; ADR-015; API Contracts §5; Execution Design §4; Final Report §6; Implementation Plan Phase 2; Open Decisions §1; UX Impact §5; Findings Matrix P0-5.
- **DDL/API/transaction/test:** CHECK removed from base schema; finality branch marked pending; tests for all-cancelled deferred; no frozen assumption.
- **Product decision dependency:** **PD-FC-1 open**.

### P0-6 — QA Decision supersession DDL and invariants
- **Previous:** `qa_decision_supersessions` referenced `workspace`/`project` without defining those columns; no same-target enforcement; ordered by `decided_at`; no cycle/self protection beyond a CHECK; no concurrent-safety protocol.
- **Corrected:** `qa_decisions` gains `target_kind`, `target_id`, `decision_seq` (per-target UNIQUE) and `UNIQUE(workspace, project, id, target_kind, target_id)`; `qa_decision_supersessions` gains `workspace`, `project`, `target_kind`, `target_id`, `supersession_seq`, `reason NOT NULL`; composite FKs enforce same workspace/project/target for both decisions; `PRIMARY KEY(superseding)`, `UNIQUE(superseded)`, `CHECK(superseding <> superseded)`; `guard_supersession` trigger enforces `superseding.decision_seq = superseded.decision_seq + 1` and `supersession_seq`; target-row `FOR UPDATE` serializes; append-only trigger; view `qa_current_decisions`.
- **Documents:** Domain Design §10, §16, §17; ADR-010; API Contracts §10; Implementation Plan Phase 4; UX Impact §6.
- **DDL/API/transaction/test:** corrected DDL + trigger + view; API `supersedes`/`reason` with 409 codes; transaction pseudocode; concurrent decision, cross-target FK, self-supersession, equal-timestamp ordering tests.
- **Product decision dependency:** none.

### P0-7 — Manual Activity Submission cardinality and Attempt relationship
- **Previous:** `manual_activity_submissions` PK `(workspace, project, activity)` allowed one submission per activity while prose suggested resubmission created another attempt; assignment CHECK was inverted (`=` instead of `<>`).
- **Corrected:** submissions keyed by `id` with `UNIQUE(workspace, project, activity, submission_no)` and `UNIQUE(workspace, project, attempt)`; every submission for a bound activity belongs to a specific new manual Attempt created and completed in the same transaction; resubmission = new Attempt + new Submission; history preserved; unbound activities have `attempt NULL`; assignment CHECK fixed to exactly-one.
- **Documents:** Domain Design §6; API Contracts §6; Execution Design §1; Implementation Plan Phase 3; UX Impact §7.
- **DDL/API/transaction/test:** corrected DDL; API 201 `{submission, attempt}`; activity-row lock + execution-row lock; concurrent submit tests.
- **Product decision dependency:** none.

### P0-8 — Canonical Evidence binary storage path
- **Previous:** `evidence` allowed wrapping an existing artifact; Final Report Appendix referenced legacy `artifacts`/`artifact_objects`; direct upload path allowed ≤1 MiB while chunks were fixed at 512 KiB; `evidence.upload` had no FK.
- **Corrected:** canonical storage is `evidence` + `evidence_parts` (512 KiB parts, ≤128, 64 MiB, no TTL); legacy artifacts are a separate subsystem, never written by new Evidence and not migrated; `evidence.artifact` removed, `evidence.upload NOT NULL` FK; staging table `evidence_upload_parts`; direct path limited to **512 KiB** (single part); retention `active|expired|deleted` with `evidence.retention` capability; parts deletable only when parent non-active (trigger); historical completeness stored on the attempt.
- **Documents:** Domain Design §7, §14; ADR-004, ADR-016; API Contracts §7; Execution Design §11; Final Report §1/§5; Domain Mapping §2; Implementation Plan Phase 3; UX Impact §8.
- **DDL/API/transaction/test:** full DDL, triggers, protocol; API limits and errors (413/415/422/410); retention tests; digest/chunk tests.
- **Product decision dependency:** configured retention policy values remain a Product decision; unconfigured = no expiry is settled.

### P0-9 — Run timeout vs Test Failure semantics
- **Previous:** Run timeout described as creating "an infrastructure-classified failure/error record" and a `runs.cancel_reason` column on immutable `runs`; risk of synthetic attempts.
- **Corrected:** explicit table for the six cases (timeout before attempt, timeout during attempt, partial finalization, runner unavailable, Temporal orchestration failure, user cancel); no synthetic Attempt; Run-level problems recorded on projection + `run_events`; execution+attempt-1 created atomically; runner loss → attempt `error`/`infrastructure` (diagnosable, Failure may be created); `runs.cancel_reason` removed (immutable `runs`); `terminal_reason` derived from `run_events`.
- **Documents:** Domain Design §5.3–§5.4, §3.3; API Contracts §3, §5; Execution Design §1, §4, §6–§7; ADR-012; Implementation Plan Phase 1/2; UX Impact §9.
- **DDL/API/transaction/test:** removed `runs.cancel_reason`; `run_events` reason rows; attempt cancellation semantics; tests for the six cases.
- **Product decision dependency:** none (PD-FC-1 affects only the all-cancelled finalization in cases 2/3/5/6).

### P0-10 — Requirement Coverage requires a complete inventory
- **Previous:** M1/M2 used requirement links directly as the denominator.
- **Corrected:** `requirement_inventories` + `requirement_inventory_items` with explicit `declared_complete` declaration, source, `source_version`, scope, item count, digest, state; M1/M2 require an active complete inventory covering the scope else N/A with reason; dedup by normalized `req_key`; provenance recorded in reports; `requirement.manage` capability.
- **Documents:** Domain Design §13.1, §13.2, §12.1; ADR-018; API Contracts §13; Final Report §5; Implementation Plan Phase 5; UX Impact §10.
- **DDL/API/transaction/test:** new tables in `021`; inventory endpoints; metric tests for missing/incomplete/stale/zero/complete inventories.
- **Product decision dependency:** none (product rule preserved).

### P0-11 — Report scope, preview and immutable snapshot
- **Previous:** only a single `POST P/reports` endpoint with "sync computation"; scope validation, preview, provenance and large-dataset behavior unspecified; generation used `workspace.read`.
- **Corrected:** validated scope object; `POST P/reports/preview` read-only in a REPEATABLE READ snapshot; `POST P/reports` requires `report.generate`; immutable `qa_reports` with `provenance`, `calc_version`, `metrics_version`, `schema_version`, `data_as_of`, `snapshot_digest`; async `report_jobs` above threshold (202 + poll); retrieval returns stored snapshot only; export P1.
- **Documents:** Domain Design §13.2, §16; ADR-019; API Contracts §13; Execution Design §1/§8; Final Report §5; Implementation Plan Phase 5; UX Impact §10.
- **DDL/API/transaction/test:** `qa_reports` + `report_jobs` DDL; preview/generate/job endpoints; immutability + snapshot tests.
- **Product decision dependency:** metric formula sign-off (values remain draft).

## P1 findings

### P1-1 — Attempt retry concurrency and idempotency
- **Previous:** `UNIQUE(test_execution, attempt_no)` only; loser "receives the created attempt"; no active-attempt uniqueness; Temporal start failure behavior undefined.
- **Corrected:** execution-row `FOR UPDATE`; 409 `attempt.active_exists` when active; `one_active_attempt` partial unique index; commit-before-Temporal; reconcile retries Temporal start; Idempotency-Key replay returns stored attempt.
- **Documents:** Domain Design §5, §5.2, §16; ADR-021; API Contracts §5; Execution Design §5; Implementation Plan Phase 2.
- **Test impact:** concurrent retry ×2; retry while active; replay.

### P1-2 — M5 Pass Rate measurement unit
- **Corrected:** unit = finalized Test Execution; numerator finalized `passed`; denominator finalized `passed|failed`; window on `finalized_at`; error/inconclusive/blocked/skipped excluded; active/re-opened excluded.
- **Documents:** Final Report §5; Domain Design §13.2; API Contracts §13; Implementation Plan Phase 5.

### P1-3 — M7 Retry Recovery Rate final-outcome semantics
- **Corrected:** recovery decided by `final_outcome='passed'`; denominator = finalized executions with ≥1 completed failed attempt and ≥1 later completed attempt; `failed→passed→failed` not recovered; example sequences.
- **Documents:** Final Report §5; Domain Design §13.2; Implementation Plan Phase 5.

### P1-4 — M8 Flaky Test Rate eligibility
- **Corrected:** finalized executions only; comparable = same `(test_case, version)` with `passed|failed`; numerator requires both; active/re-opened excluded; window on `finalized_at`.
- **Documents:** Final Report §5; Domain Design §13.2; Implementation Plan Phase 5.

### P1-5 — M6 Evidence Completeness historical reconstruction
- **Corrected:** `evidence_policy` pinned on execution/attempt; `evidence_complete` stored at attempt completion; overrides recorded; current binary availability never used; M6 attempt-level with `ended_at` window.
- **Documents:** Domain Design §5, §7, §13.2; API Contracts §5–§7; Execution Design §11; Final Report §5.

### P1-6 — Integration job deduplication
- **Corrected:** explicit case table (duplicate delivery, new interval with unchanged data, retry in place, manual refresh, new external change); `poll_scan` window dedup + inflight partial index; `sync_item` change-key dedup; cursors; retry in place.
- **Documents:** Integration Design §5, §0; ADR references; Implementation Plan Phase 6.

### P1-7 — Test Case Version API derived fields
- **Corrected:** `effective_status`, `reviewer`, `approved_at`, `is_latest_approved`, `is_current_draft` are derived response fields; immutable columns listed; suites identical.
- **Documents:** Domain Design §4; API Contracts §4.

### P1-8 — Defect lifecycle and Defect Yield
- **Corrected:** full 14-row transition matrix (capability, actor, precondition/reason, audit, next states); `defect_confirmation_history` actions; effective-confirmation definition; M9 snapshot semantics; reopen rules.
- **Documents:** Domain Design §9, §13.2; API Contracts §9; Final Report §5; Implementation Plan Phase 4.

### P1-9 — Integration configuration uniqueness
- **Corrected:** partial unique index `WHERE enabled` (one active per workspace/provider/kind; disabled history retained); `UNIQUE(workspace, name)`; 409 `integration.active_exists`.
- **Documents:** Integration Design §3, §7; Implementation Plan Phase 6.

### P1-10 — Task external mapping conflict metadata
- **Corrected:** `base_snapshot`, `local_snapshot`, `external_snapshot`, `proposed_changes`, `conflict`, `conflict_detected_at`, `resolution`, `last_refresh_source`; field authority list; 3-way conflict detection; resolution actions; local fields never overwritten.
- **Documents:** Integration Design §3, §4.

### P1-11 — API authorization consistency
- **Corrected:** capability-first on every new endpoint; 401/403/404/409/422/429/5xx semantics; object/tenant policy; actor anti-spoofing; `torveth-system` seeded disabled; every endpoint documents capability, actor, scope, audit.
- **Documents:** API Contracts §0, all sections; Domain Design §14; ADR-005; Implementation Plan DoD.

### P1-12 — Report generation permission and scale
- **Corrected:** `report.generate` capability; preview and generation gated; sync threshold + async `report_jobs`; REPEATABLE READ consistent snapshot.
- **Documents:** API Contracts §13; Domain Design §13.2; ADR-019; Implementation Plan Phase 5.

### P1-13 — Deterministic event ordering
- **Corrected:** sequences for review events, failure classifications, defect confirmation history, run–cycle events, QA decision/supersession, submissions, attempts, audit; timestamps informational.
- **Documents:** Domain Design §0.1, §3–§10, §16; ADR-020; API Contracts §0.

## Additional defects discovered (A-1…A-14)

| ID | Defect in v1.2.1 | Correction | Docs |
|---|---|---|---|
| A-1 | `member_grants` planned in `021`/Phase 5 while Phase 1 endpoints require capabilities | moved to `017`/Phase 1 | Domain Design §1, §12; Implementation Plan §1, Phase 1, Phase 5 |
| A-2 | `runs.cancel_reason` column on table with `reject_change` trigger (could never be written) | removed; reason stored in `run_events` | Domain Design §3.3; Execution Design §6–§7; API Contracts §3 |
| A-3 | Final Report claimed `audit.actor` NOT NULL FK; actual schema nullable FK to `principals` | corrected to [Verified] nullable FK; system principal convention documented | Domain Design §14; API Contracts §0; Final Report §4 |
| A-4 | `evidence.upload`/`artifact` columns unvalidated | `upload NOT NULL` FK; `artifact` removed | Domain Design §7 |
| A-5 | `manual_activities` assignment CHECK inverted (`=` allowed both set or both null) | fixed to `<>` (exactly one target) | Domain Design §6 |
| A-6 | `waivers` CHECK `(linked_kind IS NULL) = (linked_id IS NULL)` conflicted with `policy_exception` | corrected three-way CHECK | Domain Design §10 |
| A-7 | `failure_classifications.classification` used placeholder `...same six values...` | literal six values | Domain Design §8 |
| A-8 | `run_cycle_assignments` self-FK lacked workspace/project/test_cycle scope | composite self-FK + unique target | Domain Design §3.1, §17 |
| A-9 | `test_executions.final_attempt` had no FK / no same-execution guarantee | composite FK to `(workspace, project, test_execution, id)` | Domain Design §5, §17 |
| A-10 | `qa_reports` had no FK, no immutability trigger, no provenance columns | full DDL + `immutable_qar` | Domain Design §13.2 |
| A-11 | `idempotency_keys` referenced but never defined | defined in `017` | Domain Design §15 |
| A-12 | `permit_expiry_update()` referenced but never defined; parts had no deletion guard | `permit_evidence_retention_update()` + `guard_evidence_part_delete()` | Domain Design §7 |
| A-13 | Cycle completion with unresolved Failures had no acknowledgment contract | `acknowledge_unresolved` + 409 `cycle.acknowledgement_required` | Domain Design §3.2; API Contracts §2 |
| A-14 | Domain Mapping said "migrations 001–015"; evidence row implied reuse of artifacts | corrected to 001–016 and canonical evidence | Domain Mapping §1–§2 |

## Terminology changes (normative)

- `latest_completed` is informational only; never a substitute for `final_outcome` (Domain Design §0.1).
- Attempt status vs outcome vs lifecycle vs final outcome vs latest completed/active defined once (§0.1).
- Review: Version content state, Review event, Effective review state, Current Draft version, Latest Approved version (§0.1).
- Report: scope, preview, snapshot, `calc_version`, `metrics_version`, `schema_version` (§0.1, §13.2).
- Integration: configuration, external mapping, polling job, refresh event, shadow metadata, conflict, local system-of-record data (Integration Design §0).
