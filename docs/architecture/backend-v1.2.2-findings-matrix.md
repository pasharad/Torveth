# Backend v1.2.2 — Findings Matrix
**Status:** v1.2.2 deliverable B — disposition of every P0/P1 finding from the v1.2.2 brief plus additional defects discovered in this review. **Updated in v1.2.3:** §3 verification wording corrected (Section 4.G); `GET P/me/permissions` route; the v1.2.3 findings matrix (`backend-v1.2.3-findings-matrix.md`) supersedes this document for current status.
**Date:** 2026-12-29
**Evidence labels:** Document-level review · Static DDL/schema inspection · Repository behavior verified (`origin/main` @ `e7f7846`) · Proposed (design, not implemented). No PostgreSQL migration or test was executed for this documentation milestone.

## 1. Findings disposition

### P0 findings

| ID | Status | Document / section | Schema / API / test references | Evidence supporting resolution | Remaining risk |
|---|---|---|---|---|---|
| P0-1 | **Resolved** | Domain Design §3.1–§3.2, §16, §17; ADR-003, ADR-017; API §2–§3; Exec §2, §9; Plan Phase 1 | `run_cycle_assignments` (+ `enforce_open_cycle`, `rca_one_revocation`, `run_current_cycle`); 409 `cycle.closed`, `cycle.runs_active`, `run.cycle_assigned`, `assignment.already_revoked`; Phase 1 concurrency tests | Transaction pseudocode + trigger DDL; static FK/column check (§17) | Trigger uses `FOR SHARE` under READ COMMITTED — documented; implementation must keep default isolation |
| P0-2 | **Resolved** | Domain Design §2.2; API §1, §3; Exec §2; Plan Phase 1; UX Impact §2 | Task-row `FOR SHARE`; 422 `task.run_ineligible` (+`reason`); 409 `task.terminal`; matrix unit + race tests | Complete 8-row matrix; identical in four documents | none |
| P0-3 | **Resolved** | Domain Design §12, §12.1, §12.2; ADR-005; API §0, §14; Plan Phase 1 | `member_grants.effect`; `POST W/members/{actor}/grants`; `GET P/me/permissions`; six-role authorization tests | 29-row registry + 6×29 matrix with no blanks; byte-identical IDs across docs (consistency script §3) | Existing endpoints keep role wrapper until migrated — documented, no new endpoint uses roles |
| P0-4 | **Resolved** | Domain Design §4, §16; ADR-013; API §4; Plan Phase 2 | `case_review_events`/`suite_review_events` CHECK reason; `FOR UPDATE`; `expected_status`; 409 `case.review_conflict`; 422 `case.invalid_review_transition`; concurrency tests | Transition matrix + transaction pseudocode | none |
| P0-5 | **Open — Product Decision** | Domain Design §5.5; ADR-015; API §5; Exec §4; Final Report §6; Plan Phase 2; Open Decisions §1 | Option-neutral DDL (`in_progress ⇒ final_outcome IS NULL`; `finalized ⇔ finalized_at IS NOT NULL`); all-cancelled branch/CHECK/tests deferred | Options A/B/C with DDL/API/UX/retry/metrics; recommendation A labelled Proposed — Not Ratified | Product must ratify before the all-cancelled slice is implemented; does not block other work |
| P0-6 | **Resolved** | Domain Design §10, §16, §17; ADR-010; API §10; Plan Phase 4 | `qa_decisions(target_kind, target_id, decision_seq)`; `qa_decision_supersessions(workspace, project, target_kind, target_id, supersession_seq, …)`; composite FKs; `guard_supersession`; view `qa_current_decisions`; 409 codes | Corrected DDL + static FK check §17; concurrency + cross-target tests specified | none |
| P0-7 | **Resolved** | Domain Design §6; API §6; Exec §1; Plan Phase 3 | `manual_activity_submissions` id PK + `UNIQUE(activity, submission_no)` + `UNIQUE(attempt)`; 201 `{submission, attempt}`; concurrent submit tests | Cardinality table; transaction described | none |
| P0-8 | **Resolved** | Domain Design §7, §14; ADR-004, ADR-016; API §7; Exec §11; Final Report §1/§5; Mapping §2; Plan Phase 3 | `evidence`/`evidence_parts`/`evidence_uploads`/`evidence_upload_parts`; triggers `permit_evidence_retention_update`, `guard_evidence_part_delete`; direct path ≤512 KiB; 413/415/422/410 | Legacy facts verified in `008_evidence.sql`, `artifacts.go`; all legacy-as-canonical references removed | Configured retention policy values remain Product decision (Open Decisions §3) |
| P0-9 | **Resolved** | Domain Design §5.3–§5.4, §3.3; API §3, §5; Exec §1, §6–§7; Plan Phase 1/2 | Six-case table; atomic execution+attempt-1; `runs.cancel_reason` removed; `run_events` reasons; `terminal_reason` | Verified `runs` trigger in `003_runs.sql` justifies removing the column | PD-FC-1 affects finalization in cases 2/3/5/6 only |
| P0-10 | **Resolved** | Domain Design §13.1, §13.2, §12.1; ADR-018; API §13; Final Report §5; Plan Phase 5 | `requirement_inventories`, `requirement_inventory_items`; `requirement.manage`; N/A reasons; metric tests | Complete-inventory definition + dedup + provenance | none |
| P0-11 | **Resolved** | Domain Design §13.2, §16; ADR-019; API §13; Final Report §5; Plan Phase 5 | `qa_reports` (+`immutable_qar`), `report_jobs`; `/reports/preview`, `/reports`, `/reports/jobs/{id}`; `report.generate`; 202 async | Scope validation + REPEATABLE READ + provenance; tests | Metric values remain draft (sign-off gate) |

### P1 findings

| ID | Status | Document / section | Schema / API / test references | Evidence | Remaining risk |
|---|---|---|---|---|---|
| P1-1 | **Resolved** | Domain Design §5, §5.2, §16; ADR-021; API §5; Exec §5; Plan Phase 2 | execution `FOR UPDATE`; `one_active_attempt`; 409 `attempt.active_exists`; reconcile retry | Transaction pseudocode; index DDL | Temporal start is async — documented |
| P1-2 | **Resolved** | Final Report §5; Domain Design §13.2; API §13 | M5 unit = finalized Test Execution; `finalized_at` window | Formula table + examples | Pending Product sign-off (draft) |
| P1-3 | **Resolved** | Final Report §5; Domain Design §13.2 | M7 final-outcome semantics; examples | Formula table | Pending Product sign-off |
| P1-4 | **Resolved** | Final Report §5; Domain Design §13.2 | M8 finalized-only; comparable definition | Formula table | Pending Product sign-off |
| P1-5 | **Resolved** | Domain Design §5, §7, §13.2; API §5–§7; Exec §11; Final Report §5 | `evidence_policy`, `evidence_complete` on attempt; override columns; M6 | DDL + definition | Pending Product sign-off |
| P1-6 | **Resolved** | Integration Design §0, §5; Plan Phase 6 | `integration_jobs(kind, trigger, window_start, change_key, dedup_key)`; partial inflight index; cursor | Case table | P1 phase |
| P1-7 | **Resolved** | Domain Design §4; API §4 | Derived response fields; immutable column list | Document-level | none |
| P1-8 | **Resolved** | Domain Design §9, §13.2; API §9; Final Report §5; Plan Phase 4 | 14-row transition matrix; `defect_confirmation_history`; effective-confirmation definition; M9 | Matrix + DDL | Pending Product sign-off for M9 formula |
| P1-9 | **Resolved** | Integration Design §3, §7; Plan Phase 6 | `integrations_one_active` partial unique index; `UNIQUE(workspace, name)`; 409 `integration.active_exists` | Static DDL | P1 phase |
| P1-10 | **Resolved** | Integration Design §3, §4 | Snapshot/conflict/resolution columns; field authority | Static DDL + prose | P1 phase |
| P1-11 | **Resolved** | API §0 + every endpoint; Domain Design §14; ADR-005; Plan DoD | 401/403/404/409/422/429/5xx; `torveth-system` seeded disabled; capability-first | Document-level + consistency script | Existing endpoints migrated in their phases |
| P1-12 | **Resolved** | API §13; Domain Design §13.2; ADR-019; Plan Phase 5 | `report.generate`; sync threshold; `report_jobs` | Document-level | none |
| P1-13 | **Resolved** | Domain Design §0.1, §3–§10, §16; ADR-020; API §0 | sequences: review `seq`, classification `seq`, confirmation `seq`, run-cycle `seq`, `decision_seq`/`supersession_seq`, `submission_no`, `attempt_no`, audit `seq` | Static DDL | none |

### Additional defects

| ID | Severity | Status | Summary | Where fixed |
|---|---|---|---|---|
| A-1 | High | Resolved | `member_grants` in Phase 5/021 while Phase 1 endpoints need capabilities | Domain Design §1, §12; Plan §1, Phase 1/5 |
| A-2 | High | Resolved | `runs.cancel_reason` on immutable `runs` (trigger rejects updates) | Domain Design §3.3; Exec §6–§7; API §3 |
| A-3 | Medium | Resolved | Incorrect claim `audit.actor` NOT NULL; system principal convention missing | Domain Design §14; API §0; Final Report §4 |
| A-4 | Medium | Resolved | `evidence.upload`/`artifact` unvalidated | Domain Design §7 |
| A-5 | Medium | Resolved | Inverted `manual_activities` assignment CHECK | Domain Design §6 |
| A-6 | Medium | Resolved | `waivers` linked_kind CHECK contradiction | Domain Design §10 |
| A-7 | Low | Resolved | Placeholder CHECK list in `failure_classifications` | Domain Design §8 |
| A-8 | High | Resolved | `run_cycle_assignments` self-FK missing scope columns | Domain Design §3.1, §17 |
| A-9 | Medium | Resolved | `test_executions.final_attempt` FK / same-execution guarantee | Domain Design §5, §17 |
| A-10 | Medium | Resolved | `qa_reports` lacked FK, immutability trigger, provenance | Domain Design §13.2 |
| A-11 | Medium | Resolved | `idempotency_keys` referenced but undefined | Domain Design §15 |
| A-12 | Medium | Resolved | `permit_expiry_update()` undefined; parts deletion unguarded | Domain Design §7 |
| A-13 | Medium | Resolved | Cycle completion unresolved-Failure acknowledgment contract missing | Domain Design §3.2; API §2 |
| A-14 | Low | Resolved | Stale "001–015" count and artifact-reuse wording in Domain Mapping | Domain Mapping §1–§2 |

## 2. Cross-document consistency matrix (verified agreement, not headings)

Legend: **✔** = concept stated consistently in the document (checked by reading the section); **N/A** = concept not applicable; **✔\*** = consistent with a documented deferral (e.g. P1).

| Concept | ADR | Domain Design | Domain Mapping | API Contracts | Execution Design | Integration Design | Implementation Plan | UX Impact |
|---|---|---|---|---|---|---|---|---|
| Run–Cycle membership | ✔ ADR-003/017 | ✔ §3 | ✔ §2 | ✔ §3 | ✔ §2 | N/A | ✔ Phase 1 | ✔ §1 |
| Task lifecycle / Run eligibility | ✔ ADR-008 | ✔ §2.1–2.2 | ✔ §2 | ✔ §1, §3 | ✔ §2 | N/A | ✔ Phase 1 | ✔ §2 |
| Capability registry | ✔ ADR-005 | ✔ §12 | ✔ §2 | ✔ §0, §14 | ✔ §8 | ✔ §0 | ✔ Phase 1 | ✔ §3 |
| Case/Suite version review | ✔ ADR-013 | ✔ §4 | ✔ §2 | ✔ §4 | N/A | N/A | ✔ Phase 2 | ✔ §4 |
| Execution/Attempt finality | ✔ ADR-009/015/021 | ✔ §0.1, §5 | ✔ §2 | ✔ §5 | ✔ §3–§5 | N/A | ✔ Phase 2 | ✔ §5 |
| All-Cancelled Attempts decision | ✔ ADR-015 (open) | ✔ §5.5 | ✔ §5 (pending) | ✔ §5 | ✔ §4 | N/A | ✔ Phase 2 (blocked slice) | ✔ §5 |
| Evidence storage/retention | ✔ ADR-004/016 | ✔ §7 | ✔ §2 | ✔ §7 | ✔ §11 | N/A | ✔ Phase 3 | ✔ §8 |
| Manual Activity submissions | N/A | ✔ §6 | ✔ §2 | ✔ §6 | ✔ §1 | N/A | ✔ Phase 3 | ✔ §7 |
| Failure/Defect lifecycle | ✔ ADR-014 | ✔ §8–§9 | ✔ §2 | ✔ §8–§9 | ✔ §12 | ✔ §4 | ✔ Phase 4 | ✔ §11 |
| QA Decision supersession | ✔ ADR-006/010 | ✔ §10 | ✔ §2 | ✔ §10 | N/A | N/A | ✔ Phase 4 | ✔ §6 |
| Metrics | ✔ ADR-018/019 | ✔ §13.2 | ✔ §2 | ✔ §13 | N/A | N/A | ✔ Phase 5 | ✔ §10 |
| Report snapshots | ✔ ADR-019 | ✔ §13.2 | ✔ §2 | ✔ §13 | ✔ §1 | N/A | ✔ Phase 5 | ✔ §10 |
| External Task/Defect mappings | N/A | ✔ §2 (P1) | ✔ §5 (P1) | ✔ §9 | N/A | ✔ §3–§5 | ✔ Phase 6 | ✔ §12 |

### Known inconsistencies resolved

| Inconsistency | Resolution | Verification |
|---|---|---|
| Migration numbering `017–022` vs `016–021` | Single sequence `017`–`022`; basis: `016_admin_step_types.sql` verified at `e7f7846`; Final Report §8 updated; no document references `016`–`021` as new migrations | consistency script (§3) |
| Legacy Artifact storage as canonical Evidence | Removed; `evidence` + `evidence_parts` canonical; artifacts separate legacy subsystem | grep for `artifact` in evidence contexts (§3) |
| Capability names | Canonical registry IDs used byte-identically; `decision.confirm`/`failure.confirm`/ad-hoc `case.approve`-for-override removed | capability script (§3) |
| Attempt/Execution terminology | §0.1 definitions; `latest_completed` never substitutes for `final_outcome` | terminology grep (§3) |
| Review terminology | §0.1 definitions; derived fields not columns | document review |
| Report/Metric terminology | §0.1 + §13.2; all metrics Draft/Pending Product Sign-off | metric grep (§3) |
| Integration terminology | Integration Design §0 | document review |

## 3. Automated consistency checks — status (corrected in v1.2.3, Section 4.G)

**Executed (static, v1.2.2):** a scratch script checked capability registry membership for endpoint `AuthZ` tokens, migration numbers, legacy-artifact wording, metric names, version labels, and static DDL FK/column/key-set consistency (38 tables, 0 FK errors). **Not executed:** any PostgreSQL migration/DDL, any application runtime test, any OpenAPI validation (the OpenAPI file was not edited). The v1.2.2 handoff reported these static checks as executed; this section previously said "to be run" — corrected here. **v1.2.3:** the reproducible script is now `docs/architecture/backend-v1.2.3-verify.py` and its executed results are recorded in `backend-v1.2.3-final-report.md` §15; checks requiring PostgreSQL, application runtime or OpenAPI validation remain **Not Executed**.

## 4. Open items not resolved by design (explicit)

1. **PD-FC-1** — all-cancelled executions (Open Decisions §1).
2. **Metric formula sign-off** — all nine formulas Draft/Pending Product Sign-off (Open Decisions §2).
3. **Evidence retention configured policy values / administrative controls / legal deletion** (Open Decisions §3).
4. **QA Decision reopen/supersession refinements beyond the ratified baseline** (Open Decisions §4).
5. **Personal vs Workspace Model Profiles** — deferred (Open Decisions §5).
6. **Configurable Task transition matrices** — deferred (Open Decisions §6).
7. **Multiple same-provider Integrations** — unsupported in v1 (Open Decisions §7).
