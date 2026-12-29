# Backend v1.2.3 — Final Report
**Status:** Backend v1.2.3 deliverable D — Targeted Cross-Document Consistency & Implementation-Readiness Remediation.
**Date:** 2026-12-29
**Baseline:** v1.2.2 @ `9d8ee19` on `milestone/backend-domain-architecture`; repository baseline `origin/main` @ `e7f7846`.
**Authority:** Product owns product semantics and implementation-readiness approval. This report does **not** grant approval.

## 1. Executive summary

v1.2.3 is a targeted remediation of the v1.2.2 Backend Architecture & Contracts package. All eight remediation items (R1–R8), all seven Section 4 corrections (4.A–4.G) and five additional defects discovered during this review (D-1–D-5) are addressed in the documents. The architecture direction, domain boundaries, migration sequence (`017`–`022`), capability registry direction and open Product decisions are preserved. No application code, Go source, migration or OpenAPI file was changed.

Open Product decisions are unchanged: **PD-FC-1** remains open with option-neutral schema; all nine metrics remain **Draft / Pending Product Sign-off**; evidence retention configured policy values, QA Decision refinements, personal model profiles, configurable Task transitions and multiple same-provider integrations remain open/deferred.

## 2. v1.2.2 → v1.2.3 remediation summary

| Item | Summary |
|---|---|
| R1 | Single authoritative lock order **Task `FOR SHARE` → Run advisory → Cycle row(s) `FOR UPDATE` (ascending id)** across Domain Design, Execution Design, API and ADR-017; per-operation lock-mode table, deadlock argument, corrected pseudocode for all six operations, 12-scenario concurrency matrix |
| R2 | Evidence upload recovery: `open → committed | aborted | expired`; explicit chunk replacement (`?replace=true`) with 409 `evidence.chunk_conflict` otherwise; `POST .../abort`; per-part/whole digest verification; upload-row lock; restart-safe staging |
| R3 | Defect per-edge capability matrix (14 edges; `defect.manage` edges 5,8,9,10,11; `defect.confirm` edges 2,3,4,6,7,12,13,14) with history-append column and idempotency/concurrency rules |
| R4 | Canonical failure-classification path `POST P/failures/{failure}/classifications` everywhere |
| R5 | New Agent-only capability `decision.propose` for QA Decision recommendations; four operations separated; `failure.propose` stays Failure-only |
| R6 | Formal `authorizeEvidenceScope` resolver: 7 scope kinds → capability, ownership validation, session binding, revocation re-check, agent path authentication |
| R7 | Requirement inventory immutability enforced by DDL triggers, partial unique active index, `scope_key`, supersession/invalidation states, canonical JSON digest |
| R8 | Manual integration refresh transaction: integration-row `FOR UPDATE`, deterministic **200 reused / 202 created** with `job_id`; idempotency; cursor atomicity |
| 4.A–4.G | `actor.forbidden_field` = 422 only; actor attribution rejected (never ignored); 2xx success convention; timeout `source:"none"`; `GET P/me/permissions`; lazy + sweep waiver expiry; accurate verification wording |
| D-1–D-5 | `evidence_uploads` `expired`/`closed_at`/`close_reason`; upload actor binding; unique-active inventory; `{failure}` path param; `decision.propose` |

## 3. Final architecture decisions

- ADR-017 (revised): Task-first global lock order; Cycle row locks; `enforce_open_cycle` trigger.
- ADR-018 (revised): Requirement inventory immutable content + supersession/invalidation.
- ADR-006 (revised): `decision.propose` Agent-only recommendation capability.
- ADR-004/016 unchanged (canonical `evidence` + `evidence_parts`, 512 KiB chunks, 64 MiB, no TTL inheritance); R2 adds the recovery protocol.
- ADR-015 unchanged; PD-FC-1 option-neutral schema preserved.
- ADR-005 capability registry now has **30 capabilities** (adds `decision.propose`).

## 4. Domain model consistency

Domain Design, API Contracts, Execution Design, Integration Design, ADRs, Domain Mapping, Implementation Plan and UX Impact agree on: Task/Cycle/Run eligibility and lock protocol; capability registry and six-role matrix; version review and derived fields; execution/attempt finality; evidence storage, scope authorization and upload recovery; manual activity submissions; failure classification; defect per-edge transitions; QA decision recommendation/confirmation/supersession; requirement inventory; report snapshots and metrics; integration refresh. Terminology is defined once (Domain Design §0.1) and reused.

## 5. Database integrity review

- 38 tables parsed from the DDL; **57 foreign keys** checked: every FK column is defined on the referencing table, every referenced column exists, and every FK target matches a declared PK/UNIQUE key set.
- New in v1.2.3: `evidence_uploads` status/closed_at/close_reason CHECKs; `requirement_inventories` `scope_key`, `superseded_by`, state CHECKs, partial unique active index; five inventory triggers (`guard_requirement_inventory_update`, `requirement_inventory_no_delete`, `guard_requirement_item_insert`, `immutable_rii`); `requirement_inventory_items` immutable.
- All SQL blocks have balanced parentheses and `$$`. **Static inspection only — no PostgreSQL execution.**

## 6. Transaction and concurrency review

- One lock order across all Run/Cycle operations (R1); Task transitions take only the Task lock; no wait-for cycle possible; trigger `FOR SHARE` interacts with completion `FOR UPDATE` under READ COMMITTED.
- Membership events: run advisory lock + `rca_one_revocation` + trigger.
- Retry: execution-row lock + `one_active_attempt`.
- Review: version-row `FOR UPDATE` + `expected_status`.
- Decisions: target-row lock + `decision_seq`/`supersession_seq`.
- Requirement inventory: creation/supersession transaction; active-row lock; partial unique index.
- Integration refresh: integration-row lock; cursor + scan completion in one transaction.
- Evidence upload: upload-row `FOR UPDATE`; commit transaction atomic.
- **Runtime concurrency not executed** — Phase tests are specified.

## 7. Authorization and security review

- Capability-first preserved; 30-row registry + 6-role matrix.
- Agent-only capabilities: `failure.propose`, `decision.propose` (no human bearer; server-side execution path only).
- Actor attribution: any client-supplied attribution field → 422 `actor.forbidden_field` (never silently ignored); `torveth-system` disabled.
- Evidence upload: scope-to-authorization resolver (R6), session bound to initiating actor, target ownership check, revocation re-check.
- `GET P/me/permissions` is project-scoped.

## 8. API contract review

- Canonical endpoints: `POST P/failures/{failure}/classifications`, `POST P/evidence/uploads/{id}/abort`, `PUT P/evidence/uploads/{id}/chunks/{n}?replace=true`, `GET P/me/permissions`, `POST W/integrations/{integration}/refresh` (plus §17 integration endpoints).
- Error semantics: 401 auth; 403 missing capability; 404 missing/out-of-scope; 409 state/concurrency; 422 static validation incl. `actor.forbidden_field`; 429 rate limit; 5xx rollback/retry.
- Success semantics: 200 read/replay/state-idempotent; 201 create; 202 accepted async.
- Timeout: `source: "override"|"workflow"|"none"`, `timeout_seconds: null` when none.
- Waiver expiry: lazy `effective_status` + system sweep; no client endpoint.
- Defect transitions: per-edge capability and reason from the canonical matrix.

## 9. Evidence and retention review

- Canonical `evidence` + `evidence_parts`; legacy artifacts separate; no 7-day TTL inheritance; explicit retention (`evidence.retention`).
- Upload session state machine and recovery (R2); commit atomicity; orphan GC 24h sets `expired`; no evidence row created on expiry/abort.
- Historical completeness (`attempt.evidence_complete`) separate from availability (`retention_state`).
- Evidence scope authorization table complete for all 7 scope kinds (R6).
- Retention configured policy values remain a Product decision.

## 10. Integration review

- P1 boundary preserved: no external create/update, no two-way sync, read-only shadow metadata, link-existing only, polling + manual refresh, no webhooks.
- Manual refresh transaction deterministic (R8): 200 reused / 202 created; idempotency; cursor atomicity; retry-in-place; one in-flight scan per integration.
- One active configuration per `(workspace, provider, kind)`; disabled history retained; conflict metadata (P1-10) unchanged.

## 11. Metrics and reporting review

- All nine metrics remain **Draft / Pending Product Sign-off**; no `calc_version` frozen.
- Definitions unchanged from v1.2.2: M1/M2 require complete inventory; M5 finalized Test Executions; M6 historical at attempt completion; M7 final outcome decides; M8 finalized-only; M9 effective confirmation at snapshot time; N/A never zero; Error excluded from product Fail.
- Requirement inventory immutability (R7) guarantees report provenance reproducibility; report snapshots immutable; preview read-only REPEATABLE READ; async `report_jobs`.

## 12. UX / Frontend implications

`backend-v1.2.2-ux-impact.md` §4 records the v1.2.3 impacts: per-edge Defect capabilities (U-10 refined), evidence upload recovery (U-11), `decision.propose` agent-only, scope-based upload authorization, `GET P/me/permissions`, waiver `effective_status`, timeout `source:"none"`. UX v1.2 semantics remain valid; proposed corrections are listed, not applied.

## 13. Remaining Product decisions

1. **PD-FC-1** — all-cancelled Test Execution (Open; recommendation A Proposed — Not Ratified; only the listed Phase 2 slice blocked).
2. **Metric formula sign-off** — all nine Draft / Pending Product Sign-off.
3. **Evidence retention** configured policy values / administrative controls / legal deletion (unconfigured = no automatic expiry settled).
4. **QA Decision reopen/supersession refinements** beyond the ratified append-only baseline.
5. Personal vs Workspace Model Profiles — deferred.
6. Configurable Task transition matrices — deferred.
7. Multiple active same-provider integrations — unsupported in v1.

## 14. Remaining technical risks

- Concurrency semantics (R1, R2, R8) are reasoned from PostgreSQL READ COMMITTED behavior and must be proven by the Phase tests; not executed here.
- Trigger-heavy design (cycle open check, inventory immutability, evidence retention) requires migration tests.
- Metric formula sign-off timing (Phase 5 gate).
- Plan snapshot shape change (Phase 2) — additive fields only.
- Existing endpoints keep the role wrapper until their phase migrates them.

## 15. Verification performed

- **Document-level review** of the full v1.2.3 package (all edited sections read).
- **Repository behavior verified** at `origin/main` @ `e7f7846` (migrations 001–016, `008_evidence.sql`, `artifacts.go`, `access.go`, `http.go`, `control.openapi.yaml` v0.7.0, `runs`/`audit`/`members`/`agents` schemas) — unchanged baseline.
- **Automated static check executed** (equivalent inline run; the in-repo script `docs/architecture/backend-v1.2.3-verify.py` is provided for reproducible re-run): 15 documents checked; capability registry 30 rows = matrix 30 rows; every API AuthZ first token in registry; canonical paths (classification plural, `P/me/permissions`, upload abort/replace); defect per-edge capability; evidence resolver scope kinds = DDL scope kinds (7 = 7); actor attribution 422 only; migrations `016` baseline + `017`–`022`; nine metrics + Draft/Pending sign-off; PD-FC-1 open; lock-order statements present in Domain Design and Execution Design; concurrency scenario matrix; five inventory immutability tokens; integration refresh `reused`/`FOR UPDATE`; version labels v1.2.3; **static DDL: 38 tables, 57 FKs, 0 FK/column/key-set errors, balanced SQL blocks**.
- Result: **0 errors** after final report creation (see commit-time run).

## 16. Verification not performed

- **PostgreSQL migration/DDL execution** — not run (documentation milestone; constraint: do not create/execute migrations).
- **Application runtime / concurrency tests** — no code changed; not run.
- **OpenAPI validation** — `docs/control.openapi.yaml` not edited; not run.
- **Browser/UX verification** — not in scope.
- The in-repo verification script could not be executed by the auto-mode classifier in this session; the same checks were executed inline and the script is included for the maintainer to run: `python3 -I docs/architecture/backend-v1.2.3-verify.py`.

## 17. Implementation readiness assessment

The package is internally consistent and the design is implementable without guessing for R1–R8 and Section 4. **Not Verified at runtime**: concurrency/locking behavior, trigger semantics and migration execution require the Phase tests. PD-FC-1 and metric sign-off remain Product decisions. Implementation readiness is **Recommended for Product review**, not granted.

## 18. Recommended next action

1. Product reviews `backend-v1.2.3-findings-matrix.md` and resolves or accepts the open decisions (PD-FC-1 first; metric formula sign-off before Phase 5 implementation).
2. Maintainer runs `python3 -I docs/architecture/backend-v1.2.3-verify.py` and reviews PR #38.
3. After Product's explicit implementation-readiness approval, Phase 1 begins on a new `milestone/...` branch per `AGENTS.md`; its PR updates `docs/control.openapi.yaml` with a diff summary.

## Handoff assessments

| Assessment | Result |
|---|---|
| Architecture Direction | Approved |
| Domain Boundaries | Approved |
| Documentation Package Consistency | Consistent |
| Technical Design Completeness | Complete (for R1–R8 and Section 4; runtime Not Verified) |
| Implementation Readiness | Recommended for Product review — Not Recommended to begin implementation before Product approval |
| Product Approval | Not Granted by Backend Agent |
