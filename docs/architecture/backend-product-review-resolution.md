# Backend Product Review Resolution — v1.1
**Status:** Complete response to the Backend Architecture Review (Required Revision v1.1)
**Date:** 2026-12-29
**Purpose:** traceability of every Product decision and technical correction into the revised documents, resolution of every previously identified inconsistency, remaining risks/decisions, and the implementation-readiness assessment.

## 1. Product decisions → implementation map

### Run and Test Cycle (PD-RC)

| Decision | Implementation |
|---|---|
| RC-1 Assignment at creation or after | `backend-domain-design.md` §3 (assignment event in run-start transaction); `backend-api-contracts.md` §3 (`POST P/runs` with `cycle`; `POST P/runs/{run}/cycle`) |
| RC-2 Terminal Runs assignable | API contract §3: no run-state restriction on assignment; domain design §3 |
| RC-3 Zero-or-one Cycle at any time | Highest-`seq` event derivation, ADR-003; enforced `assigned`-event rule |
| RC-4 Reassignment explicit, history preserved | `revoked`+`assigned` in one transaction (`replace:true`); `run_cycle_assignments` append-only |
| RC-5 Completed/cancelled Cycle rejects assignments | 409 `cycle.closed`; design §3 eligibility |
| RC-6 Completion blocked with non-terminal Runs | `POST .../complete` → 409 `cycle.runs_active`; design §3 |
| RC-7 No mutation of immutable `runs` row | No `runs.test_cycle` column (removed from v1.0); event model only |
| RC-8 Fully specified event model, no mutable `revoked` flag | Two event kinds `assigned`/`revoked`; `immutable_rca` trigger; ADR-003 revised |

### Task lifecycle (PD-TL)

| Decision | Implementation |
|---|---|
| TL-1 Task first-class, independent | `tasks` table, design §2; mapping table updated |
| TL-2 No Run for Draft/On Hold/Cancelled/archived | Run-start eligibility gate, 422 `task.run_ineligible`; design §2 |
| TL-3 QA Complete requires explicit reopen | `POST P/tasks/{task}/reopen`; `qa_complete→in_progress` only; design §2 matrix |
| TL-4 On Hold preserves restorable state | `resumed_status` column + CHECK; `on_hold→<resumed_status>`; design §2 |
| TL-5 Precise matrix, no `previous` | Exact matrix table (design §2) + ADR-008; validator is table-driven and tested |
| TL-6 Reopen/cancel/archive/unarchive validated+audited | API contract §1: action codes `task.reopen/archive/unarchive/transition`; 409s defined |

### Retry semantics (PD-RS)

| Decision | Implementation |
|---|---|
| RS-1 Attempt retry = new Attempt, same Execution/Run | Design §5; API §5 retry endpoint |
| RS-2 Full rerun = separate Run | API §3 note: `POST P/runs` with new Idempotency-Key |
| RS-3 Automatic Run-level retry out of v1 | Removed; ADR-012 |
| RS-4 No automatic child-Run retry | Removed from v1.0 design; ADR-012 |
| RS-5 Temporal retries never Test Attempts | Execution design §5 table; classification corrected in mapping §3 |
| RS-6 Run-level timeout in scope, precedence documented | `runs.timeout_seconds`; override > workflow default > system default; reported with source; execution design §6 |
| RS-7 No `retry_policy` implying automatic Runs | Column removed from `016`; ADR-012 |

### Test Case / Suite versioning (PD-TV)

| Decision | Implementation |
|---|---|
| TV-1 Approval belongs to immutable version | `test_case_versions.status` + reviewer; parent case has no status (design §4) |
| TV-2 Editing approved → new Draft; approved stays | `POST .../versions` with `base_version` CAS; previous approved remains (design §4) |
| TV-3 `latest_approved` deterministic | `max(version) WHERE status='approved'`; tested resolver; dry-run resolve endpoint (API §4) |
| TV-4 Suite versions immutable | Trigger on `test_suite_versions` (design §4) |
| TV-5 Run-start resolution snapshot in plan | Design §4; execution design §1/§13 |
| TV-6 Later edits never change historical Runs | Snapshot persistence; reproducibility tests (plan Phase 2) |
| ADR-007 ratified as product decision | ADR-007 status updated to "Ratified by Product"; no longer an open proposal |

### Failure and Defect (PD-FD)

| Decision | Implementation |
|---|---|
| FD-1 Independent entities | Separate tables; no conversion path (design §8/§9) |
| FD-2 Inconclusive never auto-creates Failure | Creation rules matrix (design §8); explicit-only with rationale+evidence |
| FD-3 Failed attempt may create Failure | Auto-created `product_failure` candidate, `confirmed=false` |
| FD-4 Error creates classified Failure only when diagnosable | `error_kind` + initial classification + rationale required (design §8) |
| FD-5 No automatic Defect creation | No code path; asserted by tests; Brief §10 aligned |
| FD-6 Defect Yield counts unique confirmed Defects; persisted confirmation state + API operation | `defects.confirmed_by/confirmed_at`; `POST P/defects/{defect}/confirm` (permission `defect.confirm`); metric M9 numerator = distinct `confirmed_at IS NOT NULL` (final report §5) |

### Evidence (PD-EV)

| Decision | Implementation |
|---|---|
| EV-1 Reuse artifact pipeline in v1 | ADR-004 (revised); bytes via `artifacts`/`artifact_objects` |
| EV-2 No inheritance of 7-day TTL | Evidence insert sets artifact expiry from policy or `'infinity'` (design §7) |
| EV-3 Unconfigured policy → no silent 7-day expiry | Same mechanism; explicit |
| EV-4 Metadata/audit survive binary expiry | `retention_state` + metadata retention; 410 on content only; audited reads |
| EV-5 Complete upload protocol | Contracts §7: init → chunk → complete, digest verification, retry/resume, failure recovery, orphan GC |
| EV-6 Size/media limits | 64 MiB, chunk 256 KiB–4 MiB, media whitelist (contracts §7) |
| EV-7 All scopes incl. Manual Activity | `scope_kind` set incl. `manual_activity` (design §7) |
| EV-8 Enforceable precise-scope, no tautological CHECK | Go resolver + row locks; documented integrity strategy (design §0/§7) |

### Agent Teams (PD-AT)

| Decision | Implementation |
|---|---|
| AT-1 Humans + AI members | `agent_team_versions.members` snapshot (design §11) |
| AT-2 Membership/roles/authority versioned | Immutable version rows; `version+1` on edit |
| AT-3 Published workflow never silently changes composition | Publish-time resolution; frozen versions |
| AT-4 Team version pinned into Workflow Version/plan | `versions.team_pins` (agent_pins pattern) (design §11) |
| AT-5 Authority intersection enforced | Snapshot ∩ workflow config ∩ member_grants; test in plan Phase 5 |
| AT-6 Consistent scope; Project unless evidence shows Workspace convention | **Workspace scope** on repository evidence: `agents` (`013`), `components` (`002`), `workflow_templates` (`015`) are all workspace-scoped registries; endpoints `W/agent-teams/...` (ADR-011) |

### QA Decisions (PD-QD)

| Decision | Implementation |
|---|---|
| QD-1 Recommendations are drafts | `qa_decision_drafts` (design §10) |
| QD-2 Only authorized human confirms in v1 | `decided_by` NOT NULL principal; `decision.confirm` grant |
| QD-3 Structurally separate draft vs decision | Two tables; drafts agent-attributed, decisions human-attributed |
| QD-4 No `recommended_by` on final record | Removed; attribution via `qa_decisions.draft` link |
| QD-5 No Policy entity / `policy_snapshot` | Removed from schema and API |
| QD-6 Immutable decisions; supersession via append-only event | `qa_decision_supersessions` table; full immutability trigger; ADR-010 |

## 2. Technical corrections → implementation map

| Correction (Review §3) | Resolution |
|---|---|
| A. Relational integrity — composite FKs | All three-column references fixed throughout `backend-domain-design.md` (`(workspace, project, id)` PKs ↔ matching FKs; workspace registries `(workspace, id)`); `run_cycle_assignments`, `qa_decision_drafts`, Manual Activities, Team version storage all have complete DDL; polymorphic Actor/Evidence integrity strategy documented (§0); no placeholder types remain |
| B. Attempt/execution lifecycle | `status` (queued/running/completed/cancelled) separate from `outcome`; outcome required iff completed (CHECK); immutability at terminal status with whitelisted in-progress columns; deterministic `latest_completed_attempt_wins` projection with derivation + `latest_active_attempt` exposed; Fail/Error/Inconclusive distinguished (design §5, execution design §3–4, ADR-009) |
| C. Version-scoped review model | Approval on versions (TV-1/2); deterministic `latest_approved` (TV-3); version-resolution + snapshot-reproducibility tests (plan Phase 2) |
| D. Defect links / Waivers | `defect_links` re-keyed `(defect, target_kind, target)` — no nullable PK columns; Go-resolver same-project validation; Waiver concrete `scope_kind` with paired CHECK columns; exactly-one-scope; lifecycle + authorization documented; no-mutation guarantee tested (design §9/§10) |
| E. Actor/audit | Canonical typed-actor pattern with non-tautological CHECKs compatible with `principals` (humans) and `agents` (workspace-scoped composite FK for agents); system actors defined with a provisioned system principal satisfying the existing NOT NULL `audit.actor`; `actor_agent` FK defined (design §0/§14) |
| F. Permissions | `member_grants` capability matrix for all six product roles covering every requested capability area; `defect.manage` = QA Operator+/Workflow Builder+ everywhere, `defect.confirm` = QA Reviewer+; single administration rule (Owner/Admin); no policy engine (ADR-005, design §12) |
| G. Integration | Read-only import, no auto status updates, no write-back, manual refresh + polling, webhooks deferred, local system of record, read-only shadow metadata for external status/assignee, visible+auditable conflicts; full Task external-mapping DDL incl. provider, external ID, `dedup_key`, sync state, source metadata and append-only change history (integration design §2–4) |
| H. Metrics | Nine formulas with numerator/denominator/scope/exclusions/required-data/insufficient-behavior/`calc_version` (final report §5); executable test cases for zero denominators, Error exclusion, retry recovery, flakiness, unique confirmed defects (plan Phase 5) |
| I. API correctness | Request/response schemas per endpoint; idempotency defined per mutation; 409/422 concurrency cases; pagination on every list; audit action + actor per mutation; real upload protocol; ownership-scope-matched paths (Teams = Workspace, rest = Project); APIs exist for assignment events, decision drafts, manual activities, team versions, external task mappings; coverage statement corrected — no compliance claimed for unimplemented items (contracts, all sections; Review §7 rule applied to every classification) |

## 3. Inconsistency resolution table (Review §4)

| # | Contradiction | Resolution (one canonical model everywhere) |
|---|---|---|
| 1 | `runs.test_cycle` column vs event model | Column removed; event model only (design §3, ADR-003) |
| 2 | Drafts vs `qa_decisions.recommended_by` | Drafts only; field removed; attribution via `draft` link (PD-QD-4) |
| 3 | Immutable decisions vs `superseded_by` mutation | Supersession events table; full immutability (ADR-010) |
| 4 | Owner-only vs editor+ permission defaults | Capability matrix with one default per capability; `defect.manage` Operator/Builder+, `defect.confirm` Reviewer+ (ADR-005) |
| 5 | Immutable attempts vs in-progress lifecycle | Lifecycle split with terminal-freeze trigger (ADR-009) |
| 6 | Parent status vs version approval | Review state only on versions (TV-1; design §4) |
| 7 | Evidence CHECK + upload protocol | Resolver-based validation + complete three-phase protocol (contracts §7) |
| 8 | Project tables vs Workspace team endpoints | Workspace scope for both schema and endpoints, on registry-convention evidence (ADR-011) |
| 9 | Migration naming/sequencing | Single canonical set `016`–`021` in design §1 and plan §1 |
| 10 | Incorrect N/C classification | Corrected to New with explicit note (final report §3; execution design §8) |
| 11 | Unapproved automatic Run retry | Removed; ADR-012; reruns explicit |
| 12 | Missing confirmed-Defect state | `confirmed_by/confirmed_at` + `POST /confirm`; M9 defined (final report §5) |

## 4. Remaining technical risks

1. **Plan snapshot shape change** (Phase 2) — mitigated: additive fields, reconcile suite covers legacy and new shapes, no backfill.
2. **Evidence within the bounded artifact store** (512 KiB parts, 64 MiB cap) — acceptable for v1; a dedicated object store remains a follow-up once retention defaults are decided.
3. **Assignment-event derivation queries** — indexed with a derived current-cycle view; expected low volume per run.
4. **Grant seeding from legacy roles on migration** — explicit seeding table; approval-type grants never derived from `editor`.
5. **Audit system principal** — a provisioned `torveth-system` principal is required to satisfy the existing NOT NULL `audit.actor` for agent/system rows; small operational dependency on the provision command.

No risk is assessed as blocking implementation.

## 5. Remaining Product decisions

1. Metric formula sign-off before `metrics-v1` freezes (Phase 5 gate).
2. Evidence retention defaults (v1.1 behavior: unconfigured = no binary expiry).
3. QA Decision reopen/supersession refinements beyond the ratified append-only baseline.
4. Personal vs Workspace Model Profiles (PRD §9.9) — deferred.
5. Configurable Task transition matrices (PRD §9.1) — exact matrix fixed in v1.1; configurability later.

## 6. Final readiness assessment

**Ready for implementation approval, contingent on the second Product review.** All Product decisions in the review are incorporated as binding; all twelve inconsistencies are resolved with one canonical model each; all nine mandatory technical corrections have concrete DDL/API/test-level resolutions; the migration sequence is reconciled with the repository convention; External integrations are P1 and structurally separated from the P0 phases. No code, migrations, or OpenAPI edits have been made (Review §7). The implementation plan's Phase 1 can begin immediately upon approval.
