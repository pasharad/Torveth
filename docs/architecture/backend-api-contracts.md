# Backend API Contracts — Torveth
**Status:** Backend assignment — v1.1 (revised per Product review; pending second Product review)
**Date:** 2026-12-29
**Scope:** new endpoints layered onto the existing `docs/control.openapi.yaml` (v0.7.0) conventions: Bearer auth, `/v1` prefix, workspace/project path scoping, `X-Request-ID`, errors `{error, request_id}`, JSON bodies ≤1 MiB, HTTP 200 success. The live OpenAPI file is **not** edited in this milestone (Review §7); these contracts are the review artifact and the source for the eventual OpenAPI diff.

## 0. Conventions

- Path aliases: `W = /v1/workspaces/{workspace}`, `P = W/projects/{project}`.
- **Authorization:** `authorize(role)` as today, then capability check against `member_grants` (domain design §12). Viewers/Stakeholders are read-only everywhere. All checks server-side.
- **Actor:** authenticated principal for human actions. Agent-attributed records are created only by server-side execution paths with `actor_type='agent'`. System actions (reconcile, sweeps, retention) use `actor_type='system'`; where a request context exists the `audit.actor` column still records the initiating principal.
- **Pagination:** every list endpoint uses `?limit` (1–100, default 20) + `?after=<cursor>` (opaque `created_at,id` keyset) and returns `{"items":[...], "next_cursor": "..." | null}`.
- **Idempotency:** every mutation that creates product state accepts the `Idempotency-Key` header (workspace-scoped `UNIQUE(workspace, key)` table). Replay of an identical request returns the stored response with 200; a same-key request with a different body returns 409 `idempotency.conflict`. Mutations that only change state (transitions, approvals) are idempotent by state: repeating the same transition/approval returns the current resource (200); conflicting state changes return 409.
- **Concurrency:** mutable rows use CAS on `updated_at` (or version revision for drafts, unchanged). Immutable-created rows rely on UNIQUE constraints. Documented 409/422 per endpoint below.
- **Audit:** every mutation writes `audit(action, resource)` with actor type; action codes listed per endpoint.
- **Sync/async:** all endpoints synchronous unless marked otherwise.

---

## 1. Tasks

### POST `P/tasks` — create
AuthZ: `task.manage` (default: Owner, Admin, QA Operator). Body:
```json
{"key":"TORV-42","title":"Fix search pagination","description":"…","task_type":"bug_fix",
 "priority":"high","acceptance_criteria":"…","source_links":[{"kind":"issue_tracker","url":"…","label":"JIRA-1"}],
 "target_version":"1.2.0","idempotency":"optional — via header"}
```
Validation: key unique per project (409 `task.key_exists`), title 1–300, `task_type` free text (extensible), `priority` enum or null.
201 → `{"id","key","status":"draft","archived":false,"created_at",...}`. Idempotency-Key honored.
Errors: 400 `task.invalid`, 401, 403 `grant.missing`, 409. Audit: `task.create`.

### GET `P/tasks` — list/search
AuthZ: workspace read. Query: `status`, `task_type`, `q` (GIN full-text), `archived` (default `false`; `all` allowed), `updated_since`, `limit`, `after`.
Response: items (id, key, title, status, archived, created_at, updated_at) + `next_cursor`.

### GET `P/tasks/{task}` — detail
AuthZ: workspace read. Response includes status, `latest_qa_decision: {value, decided_at} | null` (kept structurally separate from status), cycle summaries, run counts. 404 `task.not_found`.

### PUT `P/tasks/{task}` — update mutable fields
AuthZ: `task.manage`. Body: `{...fields, "updated_at": "<read value>"}`. Stale CAS → 409 `task.conflict`. `key` and `status` not editable here. Audit: `task.update`.

### POST `P/tasks/{task}/transition` — status transition
AuthZ: `task.manage`. Body: `{"to":"in_progress"}`. Server-side matrix (domain design §2) — invalid edge → 422 `task.invalid_transition`; terminal/locked → 409 `task.terminal`. Audit: `task.transition`. Idempotent by state.
Response: `{"id","status","resumed_status":null,"updated_at"}`.

### POST `P/tasks/{task}/reopen`
AuthZ: `task.manage`. Only from `qa_complete` → `in_progress` (PD-TL-3); else 409 `task.not_reopenable`. Audit: `task.reopen`.

### POST `P/tasks/{task}/archive` / POST `P/tasks/{task}/unarchive`
AuthZ: `task.manage`. Archive allowed from any non-cancelled status; records pre-archive status in audit; unarchive restores it (domain design §2). Cancelled tasks cannot be archived/unarchived (409). Audit: `task.archive` / `task.unarchive`.

## 2. Test Cycles

### POST `P/tasks/{task}/cycles` — create
AuthZ: `task.manage`. Body: `{"name":"Retest","purpose":"…"}` → status `planned`. 400 on invalid names. Audit: `cycle.create`.

### GET `P/tasks/{task}/cycles` — list (paginated, with run counts + status)
AuthZ: workspace read.

### GET `P/cycles/{cycle}` — detail
AuthZ: workspace read. Response: cycle, `runs` summary (count by state), unresolved failure count, latest QA decision for the cycle (if any).

### POST `P/cycles/{cycle}/activate` — planned→active. Audit: `cycle.activate`.
### POST `P/cycles/{cycle}/cancel` — planned|active→cancelled, body `{"reason"?}`. Audit: `cycle.cancel`.
### POST `P/cycles/{cycle}/complete`
AuthZ: `task.manage`. Body: `{"summary"?}`. **Rejected 409 `cycle.runs_active` while any currently-assigned Run is non-terminal** (PD-RC-6). Composes `completion_summary` from assigned runs, unresolved failures, latest decision. Audit: `cycle.complete`. Idempotent by state.

## 3. Runs (deltas to existing endpoints)

### POST `P/runs` — start (existing endpoint, extended)
AuthZ: `run.start`. Body (additions):
```json
{"version":"<published version id>","task":"<task id>","cycle":"<optional cycle id>",
 "environment":"<env id>","adapter":"…","timeout_seconds":3600,
 "Idempotency-Key header required (existing)"}
```
Validation, in order: version published+immutable (existing); task exists in project (404) and **run-eligible** (status ∈ open/in_progress/ready_for_qa/in_qa, not archived) else 422 `task.run_ineligible` (PD-TL-2/3); cycle belongs to same task and is planned|active else 422 `cycle.ineligible`; timeout override permitted only if workflow config allows else 422 `run.override_denied`. On success, an `assigned` event is inserted into `run_cycle_assignments` in the same transaction when `cycle` present (PD-RC-1).
Timeout precedence (PD-RS-6): explicit Run override > Workflow default (persisted in `versions.config`) > system default (no timeout). Documented in the run detail response as `{timeout_seconds, source: "override"|"workflow"|"default"}`.
Audit: `run.start` (existing). Errors: 400/401/403/404/409 (idempotency, existing)/422 as above.

### GET `P/runs/{run}` — detail (extended)
Adds `task`, `current_cycle` (derived from assignment events), `timeout_seconds` + source, `cancel_reason`. Unchanged otherwise.

### POST `P/runs/{run}/cycle` — assign/reassign Cycle (new)
AuthZ: `task.manage`. Body: `{"cycle":"<id>","reason"?}`.
Rules: cycle exists (404), belongs to the same Task (422 `cycle.task_mismatch`), cycle is planned|active else 409 `cycle.closed` (PD-RC-5). **Run may be in any state including terminal** (PD-RC-2). If the run currently has a cycle: a second `assigned` event without `"replace":true` → 409 `run.cycle_assigned`; with `replace:true` the transaction writes `revoked` (old) + `assigned` (new) (PD-RC-4). Audit: `run.cycle_assign` (or `run.cycle_reassign`).

### POST `P/runs/{run}/cycle/revoke` — remove from current Cycle (new)
AuthZ: `task.manage`. Body `{"reason"?}`. Writes a `revoked` event. 404/409 `run.no_cycle` if none. Audit: `run.cycle_revoke`.

### POST `P/runs/{run}/cancel` — cancel (existing, extended)
Body now accepts `{"reason"?}` stored on the run via the existing CANCELLING update path. Idempotent (existing behavior preserved: re-cancel returns current state). Audit: `run.cancel` with actor + reason.

### GET `P/cycles/{cycle}/runs` — runs grouped by cycle (new, paginated)
AuthZ: workspace read. Derives membership from the assignment-event view.

*(No automatic run-level retry endpoint exists — PD-RS-3/4. Rerunning a workflow is `POST P/runs` with a new Idempotency-Key: a full rerun is a separate Run, PD-RS-2.)*

## 4. Test Cases & Suites

### POST `P/test-cases` — create draft version 1
AuthZ: `case.edit`. Body: `{"key":"TC-101","title":"…","content":{objective,preconditions,steps,expected_result,tags,requirement_links},"evidence_policy":"required"}`. Content validated against the `spec-v1`/`test-suite-v1` compatible schema (400 `case.content_invalid`). Creates `test_cases` + `test_case_versions(version=1,status='draft')`. Audit: `case.create`.

### GET `P/test-cases` — list (paginated)
Query: `status` (version-level: draft/in_review/approved/rejected/deprecated/archived), `origin`, `q`, `limit`, `after`. Each item includes `latest_approved_version` and `latest_version`.

### GET `P/test-cases/{case}` — detail with versions summary
### GET `P/test-cases/{case}/versions/{version}` — immutable content read (includes reviewer, approved_at).

### POST `P/test-cases/{case}/versions` — create next version (draft)
AuthZ: `case.edit`. Body: `{"base_version":3,"content":{...},"note?"}`. `base_version` CAS: if a newer version exists → 409 `case.version_conflict`. The previous approved version stays approved (PD-TV-2). Audit: `case.version.create`.

### POST `P/test-cases/{case}/versions/{version}/submit-review` — draft→in_review
### POST `P/test-cases/{case}/versions/{version}/approve`
AuthZ: `case.approve`. draft/in_review → approved; records reviewer + timestamp on the **version** (PD-TV-1). Audit: `case.version.approve`.
### POST `P/test-cases/{case}/versions/{version}/reject` — body `{"reason"}`; → status `rejected` (stays in history; a follow-up draft version is created by normal editing).
### POST `P/test-cases/{case}/versions/{version}/deprecate`, `.../archive` — version-level lifecycle; the parent case archive is `POST P/test-cases/{case}/archive`.
All transitions server-validated (422 `case.invalid_transition`), audited.

### POST `P/test-cases/from-step-output`
AuthZ: `case.edit`. Body `{"run":"<id>","node":"<id>"}` → copies a `test-case-creator` typed output (`step_outputs`, migrations/014) into a new draft with `origin='generated'`. Never auto-approved. Audit: `case.import_from_output`.

### Suites — same pattern, one extra resolution endpoint
`POST P/test-suites` / `GET` / `GET {suite}` / `POST {suite}/versions` (members: `[{"test_case":"<id>","case_version":7,"policy":"pinned"} | {"test_case":"<id>","policy":"latest_approved"}]`; digest computed) / `submit-review` / `approve` / `reject` / `deprecate` / `archive` — all version-scoped like cases.
`GET P/test-suites/{suite}/versions/{version}/resolve` — **dry-run resolution** showing the concrete case versions `latest_approved` would resolve to today (the same deterministic resolver used at run start; PD-TV-3). AuthZ: workspace read.

## 5. Test Executions & Attempts

### GET `P/runs/{run}/test-executions` — paginated list
Items: `{id, test_case, test_case_version, final_outcome, final_attempt, attempt_count, evidence_incomplete}`.

### GET `P/test-executions/{execution}` — detail
```json
{"id":"…","run":"…","test_case":"…","test_case_version":3,
 "final_outcome":"failed","final_attempt":"<attempt id>","attempt_count":2,
 "derivation":{"policy":"latest_completed_attempt_wins","calc_version":"exec-v1",
               "attempts":[{"id","attempt_no":1,"status":"completed","outcome":"failed"},
                            {"id","attempt_no":2,"status":"completed","outcome":"passed"}]}}
```
The derivation rule and full attempt list are always exposed (Review §B). AuthZ: workspace read.

### GET `P/test-executions/{execution}/attempts` — paginated attempt list
Items include `status` (queued/running/completed/cancelled), `outcome`, `error_kind`, `actor_type`, timestamps, `retry_reason`, `execution_method`, `context` summary, `evidence_incomplete`.

### POST `P/test-executions/{execution}/attempts` — retry (create next Attempt)
AuthZ: `run.start`. Body: `{"reason":"flaky suspicion","execution_method":"automated","context":{...}}`.
Behavior: inserts `attempt_no = max+1` with `status='queued'`, no outcome (Review §B). Concurrent duplicate retry: UNIQUE(test_execution, attempt_no) lets exactly one winner create `n+1`; the loser receives the created attempt (200). Idempotency-Key replay returns the same attempt. Audit: `attempt.retry`.

### Attempt lifecycle endpoints (executing paths only)
`POST P/test-attempts/{attempt}/start` (queued→running, sets started_at; executing path or agent), `POST .../complete` (body: `{"outcome":"failed","error_kind":null,"context":{...}}` — validates outcome/error_kind pairing per CHECKs; updates the Execution's final projection transactionally), `POST .../cancel` (queued|running→cancelled). All server-side validated, audited (`attempt.start/complete/cancel`); human callers need `run.start`.

## 6. Manual Test Activities

### POST `P/runs/{run}/activities` — assign
AuthZ: `activity.assign`. Body: `{"node":"manual-1","assignee":"<principal id>" | "assigned_role":"qa_operator","test_execution":"<optional existing execution id>","due_at":"…"}` (exactly one assignment target). Creates `manual_activities` row `assigned`; when the workflow node is configured to wait, the run projection pauses (existing Waiting state, disambiguated as `waiting_kind:'manual_activity'`). Audit: `activity.assign`.

### GET `P/runs/{run}/activities` / `GET P/activities/{activity}` — detail incl. submission (if any). Paginated list.
### POST `P/activities/{activity}/submit`
AuthZ: assignee or `activity.submit`. Body:
```json
{"steps":[{"step_no":1,"expected":"200 OK","actual":"503"}],
 "outcome":"failed","notes":"…","evidence":["<evidence id>"],"override_reason":null}
```
Effects (one transaction): insert immutable submission; if `test_execution` bound → create a manual Attempt (`execution_method='manual'`, `actor_type='human'`) and complete it; evidence policy check sets `evidence_incomplete` (required evidence missing → still recorded, flagged; override requires grant `case.approve` scope override permission + reason → 400 `evidence.override_denied` otherwise); completes the activity (no approval implied). Resubmission → 409 `activity.already_submitted`. Audit: `activity.submit`.
### POST `P/activities/{activity}/cancel` — assigned/in_progress→cancelled; audit `activity.cancel`.

## 7. Evidence

### Upload protocol (three-phase, resumable — Review §I/PD-EV-5)

**Limits (PD-EV-6):** supported kinds/media: images (png/jpeg/webp), video (mp4/webm), text logs (text/plain, application/json), generic file. Max total size **64 MiB** per evidence in v1. Chunk size 256 KiB–4 MiB. Above the limit → 413 `evidence.too_large`. Unsupported media → 415 `evidence.media_unsupported`.

1. **Initialize:** `POST P/evidence/uploads`
   Body: `{"kind":"screenshot","media_type":"image/png","size_bytes":524288,"declared_digest":"sha256:…","scope":{"kind":"attempt","id":"…"}}`
   Server: precise-scope validation via the resolver (broader-than-known scope → 422 `evidence.scope_too_broad` + suggested scope, PD-EV-8); verifies workspace/project match; creates session `{id, chunk_size, received_chunks:0, status:'open'}`, `expires_at=now()+24h` (orphan GC only — **not** content TTL, PD-EV-3).
   → 201 `{"upload_id":"…","chunk_size":262144,"chunks":2}`.
2. **Chunk upload:** `PUT P/evidence/uploads/{id}/chunks/{n}` with raw bytes. Idempotent per (upload, n); re-sending a received chunk returns 200 without change. Missing prior chunk → 409 `evidence.chunk_out_of_order`. Server stores chunk bytes keyed by digest-part; on all chunks received → auto-proceed.
3. **Complete:** `POST P/evidence/uploads/{id}/complete`
   Server: verifies concatenated digest == `declared_digest` (mismatch → 422 `evidence.digest_mismatch`, session stays open for re-upload of missing/corrupt chunks); writes bytes through the existing artifact store as a dedicated evidence artifact **with policy-or-infinity expiry** (PD-EV-2/3); creates the `evidence` row; sets session `committed`. → 201 evidence resource.
   **Failure recovery:** any interrupted upload resumes by re-`PUT`ting missing chunks (server reports `{"received_chunks":[...]}` via `GET P/evidence/uploads/{id}`); sessions expire after 24h with no evidence row created. Digest verification makes retries safe.
4. **Direct small-file path:** `POST P/evidence` with inline base64 content ≤1 MiB (existing JSON body limit) follows the same digest/scope validation and creates the evidence row directly.

### GET `P/evidence/{id}` / GET `P/evidence/{id}/content`
AuthZ: workspace read. Content: expired → 410 `evidence.expired` with metadata body; every expired-content read audited (existing artifact-read audit). Lists: `GET P/runs/{run}/evidence?scope_kind=attempt|execution|manual_activity|failure|defect|qa_decision|run&scope_id=…` (paginated).
### POST `P/evidence/{id}/expire` — retention action (Workspace Admin/Owner or system sweep); flips `retention_state`, keeps metadata. Audit: `evidence.expire`.

## 8. Failures & Classification

### POST `P/test-attempts/{attempt}/failures` — record failure
AuthZ: `failure.propose` (or server-side execution path). Body: `{"node"?,"classification"?,"rationale","evidence":[…]}`.
Auto-creation rules per domain design §8: `failed` attempt → auto-created `product_failure` candidate; `error` attempt → created only with a diagnosable classification; `inconclusive` → explicit-only. Manual creation on an inconclusive attempt requires rationale + evidence (PD-FD-2). Audit: `failure.record`.
### GET `P/test-attempts/{attempt}/failures`, `GET P/failures/{failure}` — reads. `GET P/runs/{run}/failures` — node-scoped failures list.
### POST `P/failures/{failure}/classification` — proposal/confirmation/reclassification
AuthZ: humans with `failure.confirm` → `kind='confirmation'` (first) or `reclassification` (later, reason required); agents (server-side) → `kind='proposal'` (client callers cannot forge agent kind: the API always records the authenticated principal as human). Body: `{"classification":"environment_dependency_failure","rationale":"…","evidence":[…],"reason"?}`. Audit: `classification.propose|confirm|reclassify`.
### GET `P/failures/{failure}/history` — append-only classification history (paginated).

## 9. Defects

### POST `P/defects` — create (status `open`, **not** confirmed)
AuthZ: `defect.manage` (default QA Operator+/Workflow Builder+; consistent across all documents — resolves Review §4.4). Auto-key `DEF-n` if absent. Idempotency-Key honored. Audit: `defect.create`.
### GET `P/defects` — paginated; filters `status`, `severity`, `task`, `confirmed=true|false`.
### GET `P/defects/{defect}` — detail + links + external mappings (P1).
### PUT `P/defects/{defect}` — mutable fields update, CAS via `updated_at` (409 `defect.conflict`). Audit: `defect.update`.
### POST `P/defects/{defect}/confirm` — establishes confirmed state (`status='confirmed'`, `confirmed_by`, `confirmed_at`). AuthZ: `defect.confirm` (QA Reviewer+). Idempotent by state; confirming an already-confirmed defect with a different actor → 409 `defect.already_confirmed`. Audit: `defect.confirm`. **This is the operation Defect Yield counts** (PD-FD-6).
### POST `P/defects/{defect}/transition` — status matrix (`open→rejected|deferred`; `confirmed→in_progress→resolved→closed`; `deferred→open`), 422 on invalid edge. Audit: `defect.transition`.
### POST `P/defects/{defect}/links` — body `{"target_kind":"failure","target":"<id>"}`; resolver validates same-project target (422 `defect.link_scope`). Audit: `defect.link`. `DELETE ...links/{target_kind}/{target}` — audit `defect.unlink`.

## 10. QA Decisions

### POST `P/qa-decisions/recommend` — **server-side agent path only**
Creates a `qa_decision_drafts` row (`recommended_by_agent`). Not callable with a human bearer token for agent attribution (403 if attempted); humans create drafts via `POST P/qa-decisions` directly. Audit: `decision.recommend`.
### GET `P/tasks/{task}/qa-decisions` / `GET P/cycles/{cycle}/qa-decisions`
Paginated; returns confirmed decisions (latest first) with supersession annotations: `{"superseded": true|false, "superseded_by": "<id>" | null}` derived from the supersession events, and the linked draft when the decision accepted a recommendation. Also `GET P/tasks/{task}/qa-decision-drafts` / cycle variant — pending recommendations (AuthZ: workspace read).
### POST `P/qa-decisions` — confirm final decision
AuthZ: `decision.confirm` (QA Reviewer+; human only — PD-QD-2). Body:
```json
{"task":"<id>" | "test_cycle":"<id>",            // exactly one (422 decision.scope_ambiguous)
 "value":"conditional_pass","rationale":"…",
 "evidence":["<evidence id>"],"related":{"failures":[],"defects":[],"waivers":[]},
 "accept_draft":"<draft id>"?}                   // optional: attribute the accepted recommendation
```
Creates an **immutable** decision row; if `accept_draft`, the draft must match scope+value (else 409 `decision.draft_mismatch`) and `qa_decisions.draft` links it (attribution reachable, no `recommended_by` on the decision — PD-QD-4). **Supersession is an append-only event**: if a confirmed decision already exists for the scope, the transaction also inserts `qa_decision_supersessions(new, old)` (no mutation of the old row — PD-QD-6). Idempotency-Key replay-safe. Audit: `decision.confirm` (actor human).
### GET `P/qa-decisions/{id}` — detail incl. supersession status.

## 11. Waivers

### POST `P/waivers` — request
AuthZ: `waiver.request` (QA Operator+). Body:
```json
{"scope_kind":"task","task":"<id>",              // or scope_kind:"test_cycle", test_cycle:"<id>"
 "rationale":"…","risk":"…",
 "linked_kind":"failure","linked_id":"<id>",      // or defect, or policy_exception (no id)
 "conditions":"…","valid_until":"2027-01-31T00:00:00Z"}
```
Scope CHECKs enforced server-side (422 `waiver.scope_invalid`). Creates `status='requested'`. Audit: `waiver.request`.
### POST `P/waivers/{waiver}/approve` — AuthZ: `waiver.approve` (QA Reviewer+). → `approved` + approver/timestamp. Idempotent by state; re-approve by a different actor → 409 `waiver.already_decided`. Audit: `waiver.approve`.
### POST `P/waivers/{waiver}/revoke` — AuthZ: `waiver.revoke` (approver-self or Admin/Owner). Body `{"reason"}`. From requested or approved. Audit: `waiver.revoke`.
### GET `P/waivers` — paginated; filters `scope_kind`, `status`, `effective=true|false` (lazy expiry: response reports `status` and `effective_status`; expired stays visible with both values, history preserved).
Guarantee: no waiver endpoint writes to `failures`, `defects`, `test_attempts`, or `test_executions` (asserted by `TestWaiverNeverMutatesTargets`).

## 12. Agent Teams (Workspace scope — schema and paths consistent, resolves Review §4.8)

### POST `W/agent-teams` — create team. AuthZ: `team.manage`. Body `{"name","description"?}`.
### GET `W/agent-teams` — paginated list; `GET W/agent-teams/{team}` — versions + current composition.
### POST `W/agent-teams/{team}/versions` — create version N+1 snapshot:
Body `{"members":[{"member_kind":"human","member_id":"<principal>","role":"tester","capability":"…","responsibility":"…","authority":{"execute":true,"propose":true,"approve":false}}, {"member_kind":"agent","member_id":"<agent id>","role":"executor","authority":{"execute":true,"propose":false,"approve":false}}],"base_version":3}`
Validation: humans must be workspace members (422 `team.member_not_found`), agents must exist in the workspace registry; `base_version` CAS → 409 `team.version_conflict`. Members stored exactly as given — immutable snapshot (PD-AT-2). Audit: `team.version.create`.
### POST `W/agent-teams/{team}/versions/{version}/approve` — optional review of a team version; publish-time pinning may require approval per workspace setting. AuthZ: `team.manage`. Audit: `team.version.approve`.
Team references in workflow graphs resolve at **publish** into `versions.team_pins` (PD-AT-4); the API surfaces pinned teams in `GET P/runs/{run}` plan output.

## 13. Reports & Metrics

### POST `P/reports` — generate snapshot
AuthZ: workspace read (generation) — creation audited `report.generate`. Body: `{"report_type":"executive_summary|detailed_qa|coverage_traceability|defect_failure|run_cycle_comparison","scope":{"task"?,"test_cycle"?,"date_range"?,"runs"?},"sections":[...]}`. Sync computation; stores `qa_reports` row; returns full snapshot.
### GET `P/reports`, `GET P/reports/{id}` — snapshots (paginated).
### GET `P/metrics` — live computation
Query: `scope` (project|task|cycle), `from`/`to`. Every metric object:
```json
{"metric":"pass_rate","value":82.5,"numerator":33,"denominator":40,
 "scope":{...},"exclusions":["outcome='error' attempts","non-completed attempts"],
 "time_window":{"from":null,"to":"…"},"calc_version":"metrics-v1",
 "insufficient_data":false}
```
Insufficient data (denominator 0 or missing relationships) → `"value":"N/A"`, `"insufficient_data":true` — never 0 as substitute (Brief §9). Full formulas in `backend-final-report.md` §5.
Export (P1): `GET P/reports/{id}/export?format=pdf|html|md|csv`.

## 14. Members & grants (delta to existing)

- `PUT W/members/{actor}` — existing role endpoint unchanged (storage compatibility).
- `POST W/members/{actor}/grants` — AuthZ: `workspace.grants` (Owner/Admin only). Body: `{"grant":"decision.confirm","granted":true}`. Single consistent administration rule for every capability (resolves Review §4.4). Audit: `member.grant`.
- `GET W/members` — includes capability grants for Admin/Owner viewers; others see roles only.

## 15. Audit (delta)

- `GET W/audit` — existing endpoint, gains `actor_type` and `action`/`from` filters, paginated (`?limit&after`) — the existing last-200 default becomes the unpaginated fallback, superseded by cursor pagination.
- All new action codes enumerated in this document are audited with actor + scope. Agent-attributed audit rows carry `actor_type='agent'` + `actor_agent`; system rows `actor_type='system'` with a documented system principal convention for the existing NOT NULL `audit.actor` FK (a provisioned `torveth-system` principal; setup step in `016`).

## 16. Endpoint coverage statement (corrected per Review §I)

Coverage of Brief §6's minimum API set: Tasks ✔ (§1), Cycles ✔ (§2, incl. run assignment), Workflow draft/revision/publish/version listing ✔ (existing endpoints, unchanged), Run start/list/detail/cancel + Cycle assignment ✔ (§3), Test Case/Suite CRUD/versioning/review/approval ✔ (§4), Executions/Attempts list/detail/retry ✔ (§5), Manual Activity assignment/submission ✔ (§6), Evidence upload/metadata/association/retrieval/retention ✔ (§7), Failure classification propose/confirm/reclassify/history ✔ (§8), Defect CRUD + confirm + links ✔ (§9; external mapping P1), QA Decision recommend/confirm/history ✔ (§10), Waiver request/approve/revoke/expire ✔ (§11), Reports & metrics ✔ (§13), Agent Team composition ✔ (§12). External Task mappings have corresponding APIs in the integration design (P1). Every mutation above documents AuthN/AuthZ, actor/scope, validation/errors, idempotency, pagination (lists), concurrency, audit, and sync/async.
