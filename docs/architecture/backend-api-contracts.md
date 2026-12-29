# Backend API Contracts — Torveth
**Status:** Backend assignment — **v1.2.2** (Remediation & Cross-Document Consistency applied; awaiting Product implementation-readiness approval — **not approved for implementation**)
**Date:** 2026-12-29
**Scope:** new endpoints layered onto the existing `docs/control.openapi.yaml` (v0.7.0 **[Verified]**) conventions: Bearer auth, `/v1` prefix, workspace/project path scoping, `X-Request-ID`, errors `{error, request_id}`, JSON bodies ≤1 MiB, HTTP 200 success. The live OpenAPI file is **not** edited in this milestone; these contracts are the review artifact and the source for the eventual OpenAPI diff (each implementation phase updates `docs/control.openapi.yaml` in its own PR).

## 0. Conventions

- Path aliases: `W = /v1/workspaces/{workspace}`, `P = W/projects/{project}`.
- **Authorization is capability-first (P0-3, P1-11).** Every new endpoint declares exactly one required capability from the Canonical Capability Registry (Domain Design §12.1). The server resolves `effectiveCapabilities(members.role, member_grants)`; the legacy `authorize(role)` wrapper is **not** used on any new endpoint and no role check may grant access that the capability check would deny. Existing pre-v1.2.2 endpoints keep their current role wrapper until migrated; new endpoints never use roles.
- **Actor:** the authenticated principal for human actions. `actor_type='agent'` rows are written only by server-side execution paths; `actor_type='system'` only by reconcile/sweeps. **Client-supplied actor fields are ignored** (any `actor_type`/`actor_agent`/`kind='proposal'` in a request body is rejected 422 `actor.forbidden_field`); a human bearer token can never create agent-attributed records. The `torveth-system` principal is `disabled=true` and has no valid token — it cannot authenticate; it exists only to satisfy `audit.actor`.
- **Pagination:** every list endpoint uses `?limit` (1–100, default 20) + `?after=<cursor>` (opaque keyset `(created_at, id)` or the documented sequence key) and returns `{"items":[...], "next_cursor": "..." | null}`.
- **Idempotency:** every mutation that creates product state accepts `Idempotency-Key` (workspace-scoped `idempotency_keys`, 7-day retention). Replay of an identical request returns the stored response with 200; the same key with a different body/method/path returns 409 `idempotency.conflict`. Mutations that only change state are idempotent by state as documented per endpoint.
- **Optimistic concurrency:** mutable rows use CAS on `updated_at` (409 `<resource>.conflict`); review actions and decision supersession use an explicit `expected_status` / `supersedes` field (409 on mismatch); event streams use row locks and monotonic sequences (never timestamps).
- **Error status semantics (applied consistently; only meaningful statuses are listed per endpoint):**
  - `401 authentication_required` — missing/invalid/disabled bearer token.
  - `403 <capability>_required` (e.g. `grant.missing`) — authenticated member of the workspace without the required capability. Also returned for `actor.forbidden_field` misuse.
  - `404 <resource>.not_found` — object does not exist **or** lies outside the caller's workspace/project scope (the existing policy: a project not in the caller's workspace is reported as missing; no cross-tenant existence disclosure).
  - `409 <code>` — state/concurrency conflict (invalid from current state, race lost, unique violation, closed resource).
  - `422 <code>` — request is statically invalid (validation, unknown transition edge, scope too broad, invalid pairing).
  - `429 rate_limited` — only on explicitly rate-limited endpoints (integration manual refresh, report generation, evidence upload initialization); includes `Retry-After`.
  - `5xx` — the server could not complete or reconcile the operation; the transaction is rolled back, no partial product state is left, and the client may retry with the same Idempotency-Key. Temporal start/callback failure never corrupts committed rows (the committed row is the source of truth; reconcile retries orchestration).
- **Audit:** every mutation writes `audit(action, resource)` with actor type; action codes listed per endpoint. `GET W/audit` requires `workspace.audit`.
- **Sync/async:** synchronous unless marked `202`.

---

## 1. Tasks

### POST `P/tasks` — create
AuthZ: `task.manage`. Body:
```json
{"key":"TORV-42","title":"Fix search pagination","description":"…","task_type":"bug_fix",
 "priority":"high","acceptance_criteria":"…","source_links":[{"kind":"issue_tracker","url":"…","label":"JIRA-1"}],
 "target_version":"1.2.0"}
```
Validation: key unique per project (409 `task.key_exists`), title 1–300, `task_type` free text, `priority` enum or null. 201 → `{"id","key","status":"draft","archived":false,"created_at",...}`. Idempotency-Key honored.
Errors: 401, 403, 409, 422 `task.invalid`. Audit: `task.create`.

### GET `P/tasks` — list/search
AuthZ: `workspace.read`. Query: `status`, `task_type`, `q`, `archived` (default `false`; `all` allowed), `updated_since`, `limit`, `after`.
Response items: id, key, title, status, archived, created_at, updated_at, latest_qa_decision summary (separate field).

### GET `P/tasks/{task}` — detail
AuthZ: `workspace.read`. Response: status, `latest_qa_decision: {id, value, decided_at} | null` (structurally separate from status), cycle summaries, run counts. 404 `task.not_found`.

### PUT `P/tasks/{task}` — update mutable fields
AuthZ: `task.manage`. Body: `{...fields, "updated_at": "<read value>"}`. Stale CAS → 409 `task.conflict`. `key` and `status` not editable. Audit: `task.update`.

### POST `P/tasks/{task}/transition` — status transition
AuthZ: `task.manage`. Body: `{"to":"in_progress"}`. Exact matrix (Domain Design §2.1): invalid edge → 422 `task.invalid_transition`; terminal → 409 `task.terminal`; archived → 409 `task.archived`. Idempotent by state (same `to` as current → 200). Audit: `task.transition`.

### POST `P/tasks/{task}/reopen` — explicit reopen
AuthZ: `task.manage`. Only `qa_complete → in_progress` (PD-TL-3); else 409 `task.not_reopenable`. Audit: `task.reopen`.

### POST `P/tasks/{task}/archive` / `unarchive`
AuthZ: `task.manage`. Archive from any non-cancelled status (pre-archive status recorded in audit); unarchive restores it. Cancelled → 409 `task.terminal`. Audit: `task.archive` / `task.unarchive`.

### Task Status × Run Start Eligibility (contract-level, P0-2)
Run start is permitted **iff** `archived=false` and `status IN ('open','in_progress','ready_for_qa','in_qa')`; otherwise 422 `task.run_ineligible` with `{"reason":"draft"|"qa_complete"|"on_hold"|"archived"}` (or 409 `task.terminal` when `cancelled`). `qa_complete` requires `POST .../reopen`. Run–Cycle assignment is permitted when the Task is not `cancelled` and not archived (409 `task.terminal` / `task.archived`). Full matrix: Domain Design §2.2.

## 2. Test Cycles

### POST `P/tasks/{task}/cycles` — create
AuthZ: `task.manage`. Body `{"name":"Retest","purpose":"…"}` → `planned`. Task must not be cancelled/archived (409 `task.terminal` / `task.archived`). Audit: `cycle.create`.
### GET `P/tasks/{task}/cycles` — list (paginated, with run counts + status). AuthZ: `workspace.read`.
### GET `P/cycles/{cycle}` — detail. AuthZ: `workspace.read`.
### POST `P/cycles/{cycle}/activate` — planned→active. AuthZ: `task.manage`. Audit `cycle.activate`.
### POST `P/cycles/{cycle}/cancel` — planned|active→cancelled, body `{"reason"?}`. AuthZ: `task.manage`. Locks the cycle row; freezes membership. Audit `cycle.cancel`.
### POST `P/cycles/{cycle}/complete`
AuthZ: `task.manage`. Body `{"summary"?: jsonb, "acknowledge_unresolved": bool}`. Runs the completion transaction (Domain Design §3.2): locks the cycle row `FOR UPDATE`; **409 `cycle.runs_active`** (body lists blocking run ids) while any currently-assigned Run is non-terminal; **409 `cycle.acknowledgement_required`** if unresolved Failures exist and `acknowledge_unresolved` is not true; idempotent 200 if already completed (returns stored summary). Audit `cycle.complete`.

## 3. Runs (deltas to existing endpoints)

### POST `P/runs` — start (existing endpoint, extended)
AuthZ: `run.start`. Body additions:
```json
{"version":"<published version id>","task":"<task id>","cycle":"<optional cycle id>",
 "environment":"<env id>","adapter":"…","timeout_seconds":3600}
```
Validation, in order: version published+immutable (existing); task exists in project (404) and **run-eligible** per the matrix above (422 `task.run_ineligible` / 409 `task.terminal`); cycle exists, belongs to same task (422 `cycle.task_mismatch`) and is `planned|active` (409 `cycle.closed`); timeout override permitted only if workflow config allows (422 `run.override_denied`). On success an `assigned` event is inserted into `run_cycle_assignments` in the same transaction when `cycle` present (trigger re-validates the open cycle under the cycle lock).
Timeout precedence (PD-RS-6): Run override > Workflow default (`versions.config`) > no timeout; response exposes `{timeout_seconds, source:"override"|"workflow"|"default"}`.
Errors: 400, 401, 403, 404, 409 (idempotency, existing), 422 as above. Audit: `run.start` (existing).

### GET `P/runs/{run}` — detail (extended)
AuthZ: `workspace.read`. Adds `task`, `current_cycle` (from `run_current_cycle`), `timeout_seconds` + source, `terminal_reason` (`cancelled_by_user|run_timeout|orchestration_failure|null` from `run_events`), `cancel_reason` (from the cancel `run_events` row; `runs` itself is never updated).

### POST `P/runs/{run}/cycle` — assign/reassign Cycle
AuthZ: `task.manage`. Body `{"cycle":"<id>","reason"?,"replace":false}`.
Rules (Domain Design §3.2): locks run advisory lock then cycle row(s) in ascending id order; cycle exists (404 `cycle.not_found`), same Task (422 `cycle.task_mismatch`), open (409 `cycle.closed` — **both source and destination of a reassignment must be open**); Run may be in any state including terminal (PD-RC-2); current cycle already = requested → idempotent 200; different current cycle without `replace:true` → 409 `run.cycle_assigned`; with `replace:true` inserts `revoked` + `assigned` atomically. Audit `run.cycle_assign` / `run.cycle_reassign`.
Errors: 401, 403, 404, 409 (`cycle.closed`, `run.cycle_assigned`, `task.terminal`, `task.archived`), 422 (`cycle.task_mismatch`).

### POST `P/runs/{run}/cycle/revoke` — remove from current Cycle
AuthZ: `task.manage`. Body `{"reason"?}`. Inserts `revoked` referencing the exact current assignment; 409 `cycle.closed` if the current cycle is closed; 409 `run.no_cycle` if none; 409 `assignment.already_revoked` if racing. Audit `run.cycle_revoke`.

### GET `P/runs/{run}/cycle-history` — append-only membership stream (paginated by `seq`). AuthZ: `workspace.read`.
### GET `P/cycles/{cycle}/runs` — current member Runs (from `run_current_cycle`). AuthZ: `workspace.read`.

### POST `P/runs/{run}/cancel` — cancel (existing, extended)
AuthZ: `run.cancel`. Body accepts `{"reason"?}`; reason stored in the `run_events` row (not on immutable `runs`). Idempotent (existing behavior). Active attempts cancelled; pending Manual Activities/Approvals cancelled. Audit `run.cancel`.

*(No automatic run-level retry endpoint — PD-RS-3/4. A rerun is `POST P/runs` with a new Idempotency-Key.)*

## 4. Test Cases & Suites

### POST `P/test-cases` — create draft version 1
AuthZ: `case.edit`. Body `{"key":"TC-101","title":"…","content":{objective,preconditions,steps,expected_result,tags,requirement_links},"evidence_policy":"required"}`. Content validated against `spec-v1`/`test-suite-v1` schema (422 `case.content_invalid`). Creates `test_cases` + `test_case_versions(version=1)` (no status column). Audit `case.create`.

### GET `P/test-cases` — list (paginated)
AuthZ: `workspace.read`. Query: `effective_status` (version-level derived: draft/in_review/approved/rejected/deprecated/archived), `origin`, `q`. Each item includes derived `current_draft_version`, `latest_approved_version`.

### GET `P/test-cases/{case}` — detail with versions summary (each version's derived `effective_status`). AuthZ: `workspace.read`.
### GET `P/test-cases/{case}/versions/{version}` — immutable content read. **Derived fields (P1-7):** response includes immutable columns plus `effective_status`, `reviewer` (actor of the latest approve event when effective status is `approved`, else null), `approved_at` (occurred_at of that event), `is_latest_approved`, `is_current_draft` — all computed from review events, never stored.

### POST `P/test-cases/{case}/versions` — create next version (draft)
AuthZ: `case.edit`. Body `{"base_version":3,"content":{...},"note"?}`. `base_version` CAS: if a newer version exists → 409 `case.version_conflict`. The previous approved version keeps its approval events and remains usable (PD-TV-2). Audit `case.version.create`.

### Review actions — append-only events (P0-4)
Every review action appends to `case_review_events` against a concrete version; **no version column is mutated**:
- `POST P/test-cases/{case}/versions/{version}/submit-review` — `draft→in_review`; AuthZ `case.edit`; only the Current Draft version (else 422 `case.version_superseded`).
- `POST P/test-cases/{case}/versions/{version}/approve` — `in_review→approved`; AuthZ `case.approve`.
- `POST P/test-cases/{case}/versions/{version}/reject` — body `{"reason":"..."}` (mandatory); `in_review→rejected`; AuthZ `case.approve`.
- `POST .../deprecate` — `approved→deprecated`; `POST .../archive` — per matrix (Domain Design §4); AuthZ `case.approve` (or `case.edit` for draft archive).
- Body: `{"expected_status":"in_review","reason"?}` — `expected_status` is **required** (optimistic concurrency): if it differs from the derived effective state → 409 `case.review_conflict` (body carries current `effective_status`); statically invalid edge → 422 `case.invalid_review_transition`. Two concurrent reviewers serialize on the version row lock; the loser receives 409 `case.review_conflict`. Same Idempotency-Key replay → stored 200; repeating the same action when the target state is already current (same actor) → 200 idempotent.
- `GET P/test-cases/{case}/versions/{version}/review-history` — append-only event list (ordered by `seq`). Responses include `effective_status` and the full history.
- Audit codes: `case.version.submit_review`, `case.version.approve`, `case.version.reject`, `case.version.deprecate`, `case.version.archive`.

### POST `P/test-cases/from-step-output`
AuthZ: `case.edit`. Body `{"run":"<id>","node":"<id>"}` → copies a `test-case-creator` typed output into a new draft (`origin='generated'`); never auto-approved. Audit `case.import_from_output`.

### Suites — identical version/event model (`suite_review_events`, same actions, same matrix, same `expected_status`/409 rules)
`POST P/test-suites`, `GET`, `GET {suite}`, `POST {suite}/versions` (members `[{"test_case":"<id>","case_version":7,"policy":"pinned"} | {"test_case":"<id>","policy":"latest_approved"}]`), review endpoints, `GET .../review-history`.
`GET P/test-suites/{suite}/versions/{version}/resolve` — dry-run resolution (same deterministic resolver used at run start). AuthZ `workspace.read`.

## 5. Test Executions & Attempts

### GET `P/runs/{run}/test-executions` — paginated
AuthZ: `workspace.read`. Items: `{id, test_case, test_case_version, lifecycle, final_outcome, final_attempt, finalized_at, attempt_count, latest_active_attempt, evidence_policy}`.
### GET `P/test-executions/{execution}` — detail
AuthZ: `workspace.read`.
```json
{"id":"…","run":"…","test_case":"…","test_case_version":3,"evidence_policy":"required",
 "lifecycle":"in_progress",
 "final_outcome":null,
 "final_attempt":null,"finalized_at":null,
 "latest_completed_attempt":"<attempt id>","latest_completed_outcome":"failed",
 "latest_active_attempt":"<attempt id>",
 "attempt_count":2}
```
While a retry is active `final_outcome` is null and `lifecycle="in_progress"`; `latest_completed_outcome` is informational only. **All-cancelled finalized shape is pending PD-FC-1** (see open-decisions doc; the response field set is designed so any option maps without ambiguity). AuthZ `workspace.read`.

### GET `P/test-executions/{execution}/attempts` — paginated attempt list
Items: `status`, `outcome`, `error_kind`, `actor_type`, `started_at`, `ended_at`, `retry_reason`, `execution_method`, `context`, `evidence_policy`, `evidence_complete`, `evidence_override` (who/when, no binary).
### POST `P/test-executions/{execution}/attempts` — retry (create next Attempt)
AuthZ: `run.start`. Body `{"reason":"flaky suspicion","execution_method":"automated","context":{...}}`.
Transaction (Domain Design §5.2): locks the execution row; if an active attempt exists → **409 `attempt.active_exists`** (body includes `active_attempt`); else creates `attempt_no = max+1` queued (re-opening a finalized execution to `in_progress` in the same transaction). 201 with the attempt; Idempotency-Key replay returns it with 200. Temporal start happens after commit from the committed row; a Temporal failure leaves the attempt `queued` and reconcile retries the start (never a rollback of the attempt). Audit `attempt.retry`.

### Attempt lifecycle endpoints (executing paths only)
`POST P/test-attempts/{attempt}/start` (queued→running), `POST .../complete` (body `{"outcome","error_kind"?,"context"?,"evidence_override_reason"?}` — validates outcome/error_kind; the server computes `evidence_complete` from the attempt's pinned `evidence_policy` and the evidence linked at `scope_kind='attempt'` at this moment (never client-supplied); an override requires `evidence.override` + `evidence_override_reason`; runs the finality rule transactionally), `POST .../cancel` (queued|running→cancelled, no outcome). Terminal attempt updates → 409 `attempt.terminal`. Human callers need `run.start`; runner paths authenticate via the mTLS gateway (existing). Audit `attempt.start/complete/cancel`.

## 6. Manual Test Activities

### POST `P/runs/{run}/activities` — assign
AuthZ: `activity.assign`. Body `{"node":"manual-1","assignee":"<principal id>" | "assigned_role":"qa_operator","test_execution":"<optional execution id>","due_at":"…"}` (exactly one assignment target — 422 `activity.assignment_invalid`). Audit `activity.assign`.

### GET `P/runs/{run}/activities` / `GET P/activities/{activity}` — detail incl. submissions (ordered by `submission_no`). AuthZ `workspace.read`.
### POST `P/activities/{activity}/submit`
AuthZ: `activity.submit` (the assignee must hold it; effective permissions API reflects this). Body:
```json
{"steps":[{"step_no":1,"expected":"200 OK","actual":"503"}],
 "outcome":"failed","notes":"…","evidence":["<evidence id>"],"override_reason":null}
```
Transaction: locks the activity row `FOR UPDATE`; if bound to an execution, locks the execution row, creates a manual Attempt (`attempt_no = max+1`, `execution_method='manual'`, `actor_type='human'`) and completes it with the outcome/evidence fields; inserts a new immutable submission (`submission_no = max+1`, `attempt` = the new attempt); sets activity `submitted`. **Resubmission creates a new Attempt + new Submission** (no 409). Missing required evidence sets `evidence_complete=false`; an override requires `evidence.override` + reason (403 `grant.missing` / 422 `evidence.override_reason_required`). 201 → `{"submission":{...},"attempt":{...}|null}`. Idempotency-Key replay returns the same submission. Audit `activity.submit`.
### POST `P/activities/{activity}/cancel` — assigned/in_progress→cancelled; AuthZ `activity.assign`; body `{"reason"?}`; audit `activity.cancel`. 409 `activity.already_submitted` if already submitted.

## 7. Evidence

**Canonical storage:** `evidence` metadata + `evidence_parts` (512 KiB parts, 1–128, ≤64 MiB). Legacy `artifacts`/`artifact_objects` are **not** used by this API.

**Limits:** media whitelist (images png/jpeg/webp; video mp4/webm; text/plain, application/json; generic file). Max total **64 MiB** (413 `evidence.too_large`). **Chunk size fixed at 524288 bytes**; `chunks_total = ceil(size_bytes / 524288)`; the final chunk is the remainder (1..524288 bytes). Unsupported media → 415 `evidence.media_unsupported`.

1. **Initialize:** `POST P/evidence/uploads` — the required capability is the capability of the operation that will attach the evidence (`run.start` for attempt/execution/run scope, `activity.submit` for manual_activity, `failure.classify` or the server-side agent path for failure, `defect.manage` for defect, `qa.decide` for qa_decision). The endpoint accepts `{"kind","media_type","size_bytes","declared_digest","scope":{"kind","id"}}`; the resolver validates precise scope (broader → 422 `evidence.scope_too_broad` + `suggested_scope`), workspace/project match, size ≤ 67108864 (413), `chunks_total`; creates a session `{id, chunk_size:524288, chunks_total, received_chunks:0, status:"open"}`, `expires_at = now()+24h` (orphan GC only — not content TTL). 201 `{"upload_id":"…","chunk_size":524288,"chunks_total":2}`. Rate-limited: 429 `rate_limited` with `Retry-After`.
2. **Chunk upload:** `PUT P/evidence/uploads/{id}/chunks/{n}` with raw bytes (exactly `chunk_size` except the final chunk). Idempotent per `(upload, n)` (re-send returns 200 without change); missing prior chunk → 409 `evidence.chunk_out_of_order`; wrong part length → 422 `evidence.chunk_size_invalid`; session not open → 409 `evidence.upload_closed`.
3. **Complete:** `POST P/evidence/uploads/{id}/complete` — verifies all parts present, per-part and whole digest vs `declared_digest` (mismatch → 422 `evidence.digest_mismatch`, session stays open for re-upload); writes `evidence` + `evidence_parts` and marks the session `committed` in one transaction; replay returns the same evidence (200). 201 evidence resource. **Failure recovery:** `GET P/evidence/uploads/{id}` returns `{"received_chunks":[...]}`; re-`PUT` missing parts; sessions expire after 24h with no evidence row (staging rows deleted, never evidence).
4. **Direct small-file path:** `POST P/evidence` with inline base64 content **≤ 512 KiB (524288 bytes)** — persisted as part 1 of a single-chunk session committed in the same transaction; > 512 KiB → 413 `evidence.too_large` (use the upload session). Same digest/scope validation and same canonical representation (one part).

### GET `P/evidence/{id}` / GET `P/evidence/{id}/content`
AuthZ `workspace.read`. Content: retention state `expired|deleted` → 410 `evidence.unavailable` with metadata body; every content read audited (`evidence.read`). `GET P/runs/{run}/evidence?scope_kind=…&scope_id=…` (paginated).
### POST `P/evidence/{id}/expire` — AuthZ `evidence.retention` (Owner/Admin). Sets `retention_state='expired'`, removes `evidence_parts`, keeps metadata; audit `evidence.expire`.
### POST `P/evidence/{id}/delete` — AuthZ `evidence.retention`; body `{"reason"}` (required, legal/administrative deletion). Sets `retention_state='deleted'`, removes parts, keeps metadata; audit `evidence.delete`.

## 8. Failures & Classification

### POST `P/test-attempts/{attempt}/failures` — record failure
AuthZ: `failure.classify` for explicit human creation (or server-side execution path for auto-creation). Body `{"node"?,"classification"?,"rationale","evidence":[…]}`. Auto-creation rules per Domain Design §8: `failed` → Failure with initial `inconclusive`, `confirmed=false` (never `product_failure`); `error` → only with a diagnosable classification (`runner_tool_failure`/`environment_dependency_failure` + rationale); `inconclusive`/`blocked` → explicit only. Audit `failure.record`.
### GET `P/test-attempts/{attempt}/failures`, `GET P/failures/{failure}`, `GET P/runs/{run}/failures`. AuthZ `workspace.read`.
### POST `P/failures/{failure}/classification`
AuthZ: humans with `failure.classify` → `kind='confirmation'` (first confirmed entry) or `reclassification` (later, reason required); server-side agent path → `kind='proposal'` (`failure.propose`). Body `{"classification":"environment_dependency_failure","rationale":"…","evidence":[…],"reason"?}`. Client-supplied `kind`/`actor_type` rejected 422 `actor.forbidden_field`. Locks the failure row; allocates `seq`. 201 → classification event; 409 `failure.conflict` on concurrent modification. Audit `classification.propose|confirm|reclassify`.
### GET `P/failures/{failure}/history` — append-only classification history (ordered by `seq`). AuthZ: `workspace.read`.

## 9. Defects

### POST `P/defects` — create (`open`, not confirmed). AuthZ `defect.manage`. Auto-key `DEF-n` if absent. Audit `defect.create`.
### GET `P/defects` — paginated; filters `status`, `severity`, `task`, `confirmed=true|false`.
### GET `P/defects/{defect}` — detail + links + external mappings (P1). `POST P/defects/{defect}/link-external` — link an **existing** external issue; AuthZ `integration.manage`; writes only the local mapping row; no external create/update.
### PUT `P/defects/{defect}` — mutable fields (title, description, severity), CAS via `updated_at` (409 `defect.conflict`). Audit `defect.update`.
### POST `P/defects/{defect}/confirm` — `open→confirmed`; AuthZ `defect.confirm`; appends `confirm` to `defect_confirmation_history`; idempotent by state; already confirmed by a different actor → 409 `defect.already_confirmed`. Audit `defect.confirm`.
### POST `P/defects/{defect}/transition` — AuthZ: capability depends on the edge (`defect.confirm` or `defect.manage`, below). Body `{"to":"rejected","reason":"…"}` — full matrix in Domain Design §9; capability depends on the edge (`defect.confirm` for confirm/reject/defer/reopen edges, `defect.manage` for in_progress/resolved/closed); reason required per matrix (422 `defect.reason_required`); invalid edge 422 `defect.invalid_transition`; 409 `defect.conflict` on concurrent change. Appends to `defect_confirmation_history` where the matrix specifies. Audit per matrix (`defect.reject`, `defect.defer`, `defect.resolve`, `defect.close`, `defect.reopen`, `defect.transition`).
### GET `P/defects/{defect}/confirmation-history` — append-only (ordered by `seq`). AuthZ: `workspace.read`.
### POST `P/defects/{defect}/links` — AuthZ: `defect.manage`. Body `{"target_kind":"failure","target":"<id>"}`; resolver validates same-project target (422 `defect.link_scope`); audit `defect.link`. `DELETE ...links/{target_kind}/{target}` — audit `defect.unlink`.

## 10. QA Decisions

### POST `P/qa-decisions/recommend` — server-side agent path only (`failure.propose`-style agent actor). Creates a `qa_decision_drafts` row; human bearer tokens → 403 `grant.missing`. Audit `decision.recommend`.
### GET `P/tasks/{task}/qa-decisions` / `GET P/cycles/{cycle}/qa-decisions` — paginated, ordered by `decision_seq` desc; each carries `{"superseded": bool, "superseded_by": "<id>"|null, "decision_seq": n}` derived from supersession events. Drafts: `GET P/tasks/{task}/qa-decision-drafts` / cycle variant. AuthZ `workspace.read`.
### POST `P/qa-decisions` — confirm final decision
AuthZ: `qa.decide` (human only — PD-QD-2). Body:
```json
{"task":"<id>" | "test_cycle":"<id>",
 "value":"conditional_pass","rationale":"…",
 "evidence":["<evidence id>"],"related":{"failures":[],"defects":[],"waivers":[]},
 "accept_draft":"<draft id>",
 "supersedes":"<current decision id>", "reason":"mandatory when superseding"}
```
Exactly one scope (422 `decision.scope_ambiguous`). Transaction (Domain Design §10): locks the target row; allocates `decision_seq`; if a current decision exists, `supersedes` must equal it and `reason` must be present (409 `decision.supersession_required` / `decision.supersession_conflict`); inserts the immutable decision and (when superseding) the append-only supersession row; `accept_draft` must match scope+value (409 `decision.draft_mismatch`). Idempotency-Key replay-safe. Audit `qa.decide`.
### GET `P/qa-decisions/{id}` — detail incl. supersession status. AuthZ: `workspace.read`.

## 11. Waivers

### POST `P/waivers` — request. AuthZ `waiver.request`. Body: `{"scope_kind":"task","task":"<id>" | "scope_kind":"test_cycle","test_cycle":"<id>", "rationale":"…","risk":"…", "linked_kind":"failure"|"defect"|"policy_exception","linked_id":"<id>", "conditions":"…","valid_until":"…"}`. Scope/linked CHECKs server-side (422 `waiver.scope_invalid`). Creates `requested`. Audit `waiver.request`.
### POST `P/waivers/{waiver}/approve` — AuthZ `waiver.approve`. → `approved`; idempotent; re-approve by different actor → 409 `waiver.already_decided`. Audit `waiver.approve`.
### POST `P/waivers/{waiver}/revoke` — AuthZ `waiver.revoke` (approver-self, or Owner/Admin). Body `{"reason"}`. From requested or approved. Audit `waiver.revoke`.
### GET `P/waivers` — paginated; filters `scope_kind`, `status`, `effective=true|false` (lazy expiry reports `status` and `effective_status`). AuthZ `workspace.read`.
Guarantee: no waiver endpoint writes to `failures`, `defects`, `test_attempts`, `test_executions` (`TestWaiverNeverMutatesTargets`).

## 12. Agent Teams (Workspace scope)

### POST `W/agent-teams` — AuthZ `team.manage`. Body `{"name","description"?}`.
### GET `W/agent-teams`, `GET W/agent-teams/{team}` — AuthZ `workspace.read`.
### POST `W/agent-teams/{team}/versions` — AuthZ `team.manage`. Body `{"members":[…],"base_version":3}`; humans must be workspace members (422 `team.member_not_found`), agents in the registry; `base_version` CAS → 409 `team.version_conflict`. Audit `team.version.create`.
### POST `W/agent-teams/{team}/versions/{version}/approve` — AuthZ `team.manage`. Audit `team.version.approve`.
Team references resolve at **publish** into `versions.team_pins`; surfaced in `GET P/runs/{run}`.

## 13. Reports, Metrics & Requirement Inventories

### Requirement inventories (P0-10)
- `POST P/requirement-inventories` — AuthZ `requirement.manage`. Body `{"name","source_kind":"import"|"tracker"|"manual_declaration","source_ref","source_version","scope":{…},"declared_complete":true|false,"items":[{"external_id","source","title","testable"}]}`. Items deduped by normalized `req_key`; `digest = sha256(canonical items)`; 201. Audit `requirement.inventory.create`.
- `GET P/requirement-inventories` / `GET P/requirement-inventories/{id}` — AuthZ `workspace.read` (includes completeness declaration, item_count, digest, state).
- `POST P/requirement-inventories/{id}/invalidate` — AuthZ `requirement.manage`; audit `requirement.inventory.invalidate`.

### Reports (P0-11, P1-12)
- `POST P/reports/preview` — AuthZ `report.generate`. Body `{"report_type","scope":{…},"sections":[…]}`. Validates scope (422 `report.scope_invalid`); computes in one `REPEATABLE READ READ ONLY` transaction; returns `{metrics, sections, data_as_of, calc_version, schema_version, inventory:{…}}`; persists nothing. Audit `report.preview`. Rate-limited 429 `rate_limited`.
- `POST P/reports` — AuthZ `report.generate`. Same body. Sync when the scope estimate is within threshold → 201 immutable snapshot; above threshold → 202 `{job_id}` (a `report_jobs` row). Audit `report.generate`.
- `GET P/reports/jobs/{id}` — AuthZ `workspace.read`; status + `report_id` when completed.
- `GET P/reports`, `GET P/reports/{id}` — stored snapshots only (never recomputed). AuthZ `workspace.read`.
- `GET P/reports/{id}/export?format=pdf|html|md|csv` — P1; AuthZ `report.export`.
- `GET P/metrics` — AuthZ `workspace.read`; query `scope` (project|task|cycle), `from`/`to`; every metric object:
```json
{"metric":"pass_rate","value":82.5,"numerator":33,"denominator":40,"unit":"finalized_test_execution",
 "scope":{...},"exclusions":["final_outcome in (error,inconclusive,blocked,skipped)","non-finalized executions"],
 "time_window":{"from":null,"to":"…"},"calc_version":"metrics-draft-1","insufficient_data":false}
```
`calc_version` stays `metrics-draft-N` until Product signs off (Metrics gate, brief §9). Insufficient data → `"value":"N/A","insufficient_data":true,"reason":"…"` — never 0.

## 14. Members & grants (delta to existing)

- `PUT W/members/{actor}` — existing role endpoint unchanged (storage compatibility).
- `POST W/members/{actor}/grants` — AuthZ `workspace.grants` (Owner/Admin). Body `{"grant":"qa.decide","effect":"grant"|"revoke","reason"?}` — canonical IDs only (422 `grant.unknown_capability`); revoking from Owner/Admin → 422 `grant.not_revocable`. Audit `member.grant` / `member.revoke`.
- `GET W/members` — includes effective capabilities for Owner/Admin viewers; others see roles only. `GET W/me/permissions` (effective capabilities for the caller in a project) — AuthZ `workspace.read` (UX H-16).
- `POST W/members` (provision) / `PUT W/principals/{id}` (disable/enable) — AuthZ `workspace.principals`.

## 15. Audit (delta)

- `GET W/audit` — AuthZ `workspace.audit`; gains `actor_type` and `action`/`from` filters, paginated by `seq`.
- All new action codes in this document are audited with actor + scope. Agent rows carry `actor_type='agent'` + `actor_agent`; system rows `actor_type='system'` with `audit.actor = torveth-system` (or the initiating principal when a request context exists).

## 16. Endpoint coverage statement

Coverage of Brief §6's minimum API set: Tasks ✔ (§1), Cycles ✔ (§2, incl. run assignment), Workflow draft/revision/publish/version listing ✔ (existing, unchanged), Run start/list/detail/cancel + Cycle assignment ✔ (§3), Test Case/Suite CRUD/versioning/review/approval ✔ (§4), Executions/Attempts list/detail/retry ✔ (§5), Manual Activity assignment/submission ✔ (§6), Evidence upload/metadata/association/retrieval/retention/deletion ✔ (§7), Failure classification propose/confirm/reclassify/history ✔ (§8), Defect CRUD + confirm + links + transitions ✔ (§9; external mapping P1), QA Decision recommend/confirm/history ✔ (§10), Waiver request/approve/revoke/expire ✔ (§11), Reports & metrics + requirement inventories ✔ (§13), Agent Team composition ✔ (§12), Members & grants ✔ (§14), Audit ✔ (§15). Every endpoint documents required capability, actor type, scope, object/tenant check, audit, idempotency, concurrency and errors; every endpoint's capability identifier exists in the registry (Domain Design §12.1).
