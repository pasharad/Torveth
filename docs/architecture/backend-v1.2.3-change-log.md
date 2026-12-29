# Backend v1.2.3 — Change Log
**Status:** v1.2.3 deliverable B — targeted cross-document consistency & implementation-readiness remediation of the Backend v1.2.2 package (commit `9d8ee19`).
**Date:** 2026-12-29
**Scope:** documentation only. No application code, Go source, migrations, or `docs/control.openapi.yaml` changes were made.

Format per entry: Finding ID · previous behavior · root cause · correction · documents modified · technical rationale · verification performed · remaining risk.

## R1 — Global lock order and Run Start (P0)

- **Previous:** Domain Design §3.2 defined the global order as `Run advisory lock → Cycle row locks → Task row lock`; Execution Design §1 said `lock task FOR SHARE → lock cycle FOR UPDATE`. The two documents contradicted each other; Cycle assign/revoke/complete/cancel did not all take the Task lock; the lock modes per operation were not tabulated.
- **Root cause:** v1.2.2 introduced the Task lock and Cycle locks in separate edits without a single normative order; the Execution Design flow text was not reconciled.
- **Correction:** one authoritative order — **(1) Task row `FOR SHARE` for Run start, Cycle create/activate/complete/cancel and Run–Cycle assign/reassign/revoke (`FOR UPDATE` for Task transitions/archive, which take no further lock); (2) per-Run advisory lock for assign/reassign/revoke only; (3) Cycle row(s) `FOR UPDATE` in ascending `id` order (source + destination for reassignment)**. Added: per-operation lock-mode table, deadlock argument, revised pseudocode for Run start / Assign / Reassign / Revoke / Complete / Cancel / Activate, the `enforce_open_cycle` trigger's `FOR SHARE` interaction under READ COMMITTED, and a 12-row concurrency scenario matrix. Execution Design §1/§2, API §3 and ADR-017 now state the same order.
- **Documents modified:** `backend-domain-design.md` (§2.2, §3.2, §16), `backend-execution-design.md` (§1, §2), `backend-api-contracts.md` (§3), `backend-adrs.md` (ADR-017), `backend-implementation-plan.md` (Phase 1 concurrency tests unchanged; references order).
- **Technical rationale:** Task-first prevents Task cancel/archive/qa_complete transitions from racing with Run start or Cycle operations while keeping the wait-for graph acyclic (Task transitions acquire no later lock). Run advisory before Cycle rows serializes membership on one Run; ascending Cycle id order removes reassignment deadlocks; completion takes the same order and checks membership after the lock; the trigger's `FOR SHARE` blocks behind completion's `FOR UPDATE` and re-reads the committed status.
- **Verification performed:** static check that Domain Design contains the order table and Execution Design locks Task `FOR SHARE` before Cycle `FOR UPDATE`; document review of all six operation pseudocodes (document-level review).
- **Remaining risk:** PostgreSQL execution not performed — the READ COMMITTED re-evaluation behavior of `SELECT ... FOR SHARE` behind a concurrent `UPDATE` and the trigger's `FOR SHARE` blocking are reasoned from PostgreSQL semantics and must be proven by the Phase 1 concurrency tests (Assign vs Complete, Reassign vs Complete, Start vs Complete, Start vs Task transition).

## R2 — Evidence upload recovery and chunk replacement (P1)

- **Previous:** chunk re-send returned 200 without change; a digest mismatch left the session open but offered no way to replace a bad chunk or abort; session state machine incomplete (`open|committed|aborted` only).
- **Root cause:** idempotency was defined as "never modify an existing part", which removed the only recovery path after a whole-digest mismatch.
- **Correction:** chose **Option A (explicit chunk replacement) plus an explicit abort**:
  - Session state machine `open → committed | aborted | expired`; `evidence_uploads` gains `closed_at`, `close_reason`, status `expired`, CHECKs `(status='open') = (closed_at IS NULL)` and abort reason required.
  - Chunk PUT: same digest → 200 idempotent; different digest → 409 `evidence.chunk_conflict`; explicit `?replace=true` while `open` → 200; optional `X-Chunk-Digest` verified before storing (422 `evidence.chunk_digest_mismatch`); out-of-range 422 `evidence.chunk_out_of_range`; upload-row `FOR UPDATE` serializes concurrent chunk writes.
  - Complete: requires all parts (409 `evidence.chunks_missing`), verifies per-part and whole digest (422 `evidence.digest_mismatch`, session stays open), commits evidence + parts + session + staging delete in one transaction; replay returns stored evidence.
  - Abort: `POST P/evidence/uploads/{id}/abort` (`reason` required) → `aborted`, staging deleted, idempotent; audit `evidence.upload_abort`.
  - Recovery after disconnect/restart via `GET P/evidence/uploads/{id}` (status + received parts + digests); 24h GC sets `expired`, deletes staging, never touches evidence.
  - Limits unchanged: 512 KiB chunks, 1–128 parts, 64 MiB.
- **Documents modified:** `backend-domain-design.md` (§7 DDL + protocol), `backend-api-contracts.md` (§7), `backend-v1.2.2-ux-impact.md` (§4 row 16, U-11), `backend-implementation-plan.md` (Phase 3 tests).
- **Technical rationale:** replacement is the safest recovery for a bad chunk without discarding good chunks; committed evidence remains immutable because replacement is allowed only while the session is `open`; abort gives a deterministic discard path.
- **Verification performed:** static check for abort endpoint, `replace=true`, `chunk_conflict`, `evidence.upload_abort`; static DDL inspection (trigger/CHECK balance).
- **Remaining risk:** no PostgreSQL execution; concurrency tests for simultaneous chunk PUT/replace and complete-vs-abort are Phase 3 tests.

## R3 — Defect transition capability matrix (P1)

- **Previous:** Domain Design allowed `in_progress → deferred` with `defect.manage`; API Contracts broadly said `defect.confirm` for "defer/reopen edges" and `defect.manage` for "in_progress/resolved/closed" — contradicting the matrix for `in_progress→deferred`.
- **Root cause:** the API summary derived capability from the destination status rather than from the exact edge.
- **Correction:** canonical 14-row per-edge matrix in Domain Design §9 with columns: edge number, From, To, Capability, Actor, precondition/reason, confirmation-history append, audit, next states. Per-edge capability: `defect.manage` for edges 5, 8, 9, 10, 11; `defect.confirm` for edges 2, 3, 4, 6, 7, 12, 13, 14. Explicit idempotency/concurrency rules (`expected_status`, 409 `defect.conflict`). Capability Registry descriptions updated; API §9 now references the exact edges; UX Impact U-10 refined.
- **Documents modified:** `backend-domain-design.md` (§9, §12.1), `backend-api-contracts.md` (§9), `backend-v1.2.2-ux-impact.md` (U-10, §4 row 15).
- **Technical rationale:** authorization must be a property of the exact transition edge; `in_progress→deferred` is a work-management transition (confirmation remains effective) and is not an un-confirm.
- **Verification performed:** static check for `in_progress | deferred | defect.manage` and absence of the old broad wording; document review.
- **Remaining risk:** none beyond Phase 4 tests.

## R4 — Failure classification endpoint canonicalization (P1)

- **Previous:** registry used `POST P/failures/{f}/classifications`; API used `POST P/failures/{failure}/classification` (singular).
- **Root cause:** path drift between documents.
- **Correction:** canonical path **`POST P/failures/{failure}/classifications`** everywhere (registry, API, Domain Design, Plan, UX Impact); the endpoint text now states the three semantics (agent proposal via `failure.propose`; human initial confirmation; human reclassification with reason) and that the server derives `kind`/`actor_type` from caller identity (client attribution → 422 `actor.forbidden_field`).
- **Documents modified:** `backend-api-contracts.md` (§8), `backend-domain-design.md` (§12.1), `backend-implementation-plan.md` (Phase 4 references), `backend-v1.2.2-ux-impact.md` (no change required — no path referenced).
- **Verification performed:** static check that the plural path is present and the singular is absent.
- **Remaining risk:** none.

## R5 — QA Decision recommendation authorization (P1)

- **Previous:** `POST P/qa-decisions/recommend` was described as a "`failure.propose`-style agent actor"; `failure.propose` is specific to Failure classification and does not authorize QA Decision recommendations.
- **Root cause:** no capability existed for agent recommendation of QA Decisions; the API reused the wrong one.
- **Correction:** added the Agent-only capability **`decision.propose`** (QA Decision, propose recommendation, Project scope, no human role defaults, actor A, endpoint `POST P/qa-decisions/recommend`) to the registry and six-role matrix (all human cells "— (agent path only)"). Clarified the four distinct operations: agent recommendation (`decision.propose`), human acceptance (`accept_draft` on `qa.decide`), human confirmation (`qa.decide`), supersession (`qa.decide` + `supersedes` + mandatory reason). `failure.propose` remains Failure-classification-only. Human bearer token → 403 `grant.missing`; client-supplied attribution → 422 `actor.forbidden_field`.
- **Documents modified:** `backend-domain-design.md` (§10, §12.1, §12.2), `backend-api-contracts.md` (§10), `backend-adrs.md` (ADR-006), `backend-implementation-plan.md` (Phase 4 authorization/tests), `backend-v1.2.2-ux-impact.md` (§4 row 17).
- **Technical rationale:** a dedicated capability keeps the capability registry complete and auditable; reusing `failure.propose` would conflate two distinct agent operations and misstate authorization.
- **Verification performed:** static checks for `decision.propose` in registry, matrix, API and plan.
- **Remaining risk:** none (Phase 4 authorization tests include human-token rejection).

## R6 — Evidence upload authorization (P1)

- **Previous:** `POST P/evidence/uploads` selected a capability by `scope.kind` in prose ("`run.start` … or the server-side agent path for failure …"), without an ownership rule, session binding, revocation-between-init-and-complete behavior, or agent authentication statement.
- **Root cause:** the scope-dependent rule was described per endpoint instead of as one reusable resolver.
- **Correction:** formal `authorizeEvidenceScope(actor, workspace, project, scope_kind, scope_id)` resolver with a complete table (all 7 scope kinds → required capability + target ownership + agent path), steps for identity, capability, target ownership (`FOR KEY SHARE`, 404 `evidence.scope_not_found`), precision (422 `evidence.scope_too_broad`), session binding to initiating actor/scope, immutable scope, revocation re-check at completion (403, session stays open), single-owner rule (403 `evidence.upload_owner`), and the statement that initialize and completion use the same rule. Agent paths authenticate via the existing mTLS gateway/server dispatcher, never a bearer token.
- **Documents modified:** `backend-domain-design.md` (§7), `backend-api-contracts.md` (§7), `backend-v1.2.2-ux-impact.md` (§4 row 18).
- **Technical rationale:** one algorithm, one table, no duplicated special cases; cross-tenant abuse prevented by `(workspace, project)` scoping on the target lookup and session binding.
- **Verification performed:** static check that the resolver scope-kind set equals the DDL CHECK set (7 = 7).
- **Remaining risk:** none beyond Phase 3 authorization tests.

## R7 — Requirement inventory immutability (P1)

- **Previous:** DDL had no immutability trigger on `requirement_inventories` or `requirement_inventory_items`; no `scope_key`/unique-active rule; no explicit supersession/invalidation state columns; the Plan claimed immutability without database enforcement.
- **Root cause:** the v1.2.2 DDL relied on application conventions for inventory immutability.
- **Correction:** added `scope_key`, `superseded_by`, `state_reason`, `state_changed_by`, `state_changed_at`, CHECKs; partial unique index `requirement_inventories_one_active` per `(workspace, project, source_kind, source_ref, scope_key)`; trigger `guard_requirement_inventory_update` (all content/digest/item_count/declaration columns immutable; only `active → superseded|invalidated`); `requirement_inventory_no_delete`; `guard_requirement_item_insert` (items insertable only while parent is `active`); `immutable_rii` (items update/delete rejected); canonical JSON digest definition; supersession and invalidation transactions; report provenance references immutable id/digest/source_version/declared_complete/item_count.
- **Documents modified:** `backend-domain-design.md` (§13.1), `backend-adrs.md` (ADR-018), `backend-api-contracts.md` (§13), `backend-domain-mapping.md` (§2), `backend-implementation-plan.md` (Phase 5 scope/tests).
- **Technical rationale:** reports depend on historical inventory content; database-level immutability guarantees reproducibility even against application bugs.
- **Verification performed:** static check for the five DDL tokens and DDL balance.
- **Remaining risk:** none beyond Phase 5 migration tests.

## R8 — Manual integration refresh and job deduplication (P1)

- **Previous:** the Integration Design said the partial unique index "returns that job (202)", which a unique index cannot do; no transaction, no deterministic response, no idempotency/response contract.
- **Root cause:** the deduplication rule was described as a constraint effect rather than as a transaction.
- **Correction:** Integration Design §5.1 defines `POST W/integrations/{integration}/refresh`: locks the integration row `FOR UPDATE`; returns **200 `{job_id, state, reused:true}`** if a `poll_scan` is pending/running; otherwise inserts a manual `poll_scan` (`dedup_key='manual:'||idempotency_key_or_request_id`) and returns **202 `{job_id, state:"pending", reused:false}`**; Idempotency-Key replay returns the stored response; completed/failed scans are not in-flight → new job; error jobs retried in place; scheduled ticks use the same in-flight check; cursor update + `sync_item` inserts + scan `done` in one transaction under the integration row lock. Added API §17 Integration endpoints (refresh/retry/import/refresh-source/link-external).
- **Documents modified:** `backend-integration-design.md` (§5.1), `backend-api-contracts.md` (§17), `backend-implementation-plan.md` (Phase 6 scope/concurrency).
- **Technical rationale:** serializing on the integration row makes the reused/created response deterministic and also gives cursor updates atomicity with processed items.
- **Verification performed:** static check for `reused`, `FOR UPDATE`, response shapes; document review.
- **Remaining risk:** P1 phase; Phase 6 concurrency tests required.

## Section 4 corrections

| ID | Previous | Correction | Documents | Verification |
|---|---|---|---|---|
| 4.A | `actor.forbidden_field` documented as both 403 and 422 | 422 only; 403 reserved for missing capability; 422 description includes forbidden client actor attribution | API §0, §8 | static check |
| 4.B | "Client-supplied actor fields are ignored (… rejected 422)" | rejected with 422 `actor.forbidden_field`, never silently ignored; applied to Domain Design §14 as well | API §0, Domain Design §14 | static check |
| 4.C | "HTTP 200 success" global convention vs 201/202 endpoints | successful 2xx convention: 200 read/replay/state-idempotent, 201 creation, 202 accepted async | API header, §0 | document review |
| 4.D | timeout `source: override|workflow|default` vs "no system default" | `source: "override"|"workflow"|"none"`, `timeout_seconds: null` when none | API §3, Execution Design §6 | static check |
| 4.E | `GET W/me/permissions` described as project-scoped but route lacked project | canonical `GET P/me/permissions` returning effective capabilities for the project | API §14, Plan Phase 1, v1.2.2 findings matrix, UX impact | static check |
| 4.F | coverage claimed Waiver expire support without an endpoint | expiry is lazy `effective_status` on read + background sweep (`status='expired'`, system actor, audit `waiver.expire`); no client endpoint | Domain Design §10, API §11/§16 | document review |
| 4.G | findings matrix said checks "to be run" while handoff said executed | corrected: static checks executed; PostgreSQL/runtime/OpenAPI checks not executed; v1.2.3 script is reproducible | v1.2.2 findings matrix §3, v1.2.3 final report §15 | document review |

## Documents not modified / reason

- `backend-final-report.md` — header updated to v1.2.3; metric definitions, statuses and classifications unchanged (no v1.2.3 finding alters them). `backend-domain-mapping.md` — header plus the Requirement inventory row; other rows unchanged.
- `backend-v1.2.2-change-log.md` — historical record, not modified (v1.2.3 changes are recorded here).
- `backend-product-review-resolution.md` — historical v1.2/v1.2.1 record, not modified.
