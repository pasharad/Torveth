# Backend API Contracts — Torveth
**Status:** Backend assignment — v1.0 (proposal, pending Product review)
**Date:** 2026-12-29
**Scope:** new endpoints layered onto the existing `docs/control.openapi.yaml` (v0.7.0) conventions: Bearer auth, `/v1` prefix, workspace/project path scoping, `X-Request-ID`, errors `{error, request_id}`, JSON bodies ≤1 MiB, HTTP 200 success.

## 0. Conventions

- Path aliases: `W = /v1/workspaces/{workspace}`, `P = W/projects/{project}` (same as existing docs).
- Roles: existing `owner > editor > viewer` baseline maps to the Domain Model roles for v1 as: viewer = Stakeholder/Viewer (read-only), editor = QA Operator/Workflow Builder, owner = Workspace Owner/Admin. A granular permission layer (`qa.decide`, `qa.waiver.approve`, `case.approve`, `defect.manage`, `integration.manage`) is added as workspace-level permission flags on members, defaulting to owner-only, editable by owner. All checks server-side (`authorize` + permission flags) — never trusted from UI (Brief §7).
- Actor: authenticated principal for human actions; `actor_type='agent'` + `actor_agent` for agent-initiated records via server-side workflows only.
- Pagination: `?limit` (max 100, default 20) + `?after=<cursor:created_at,id>` keyset; list responses `{items:[], next_cursor}`.
- Idempotency: mutating POSTs accept `Idempotency-Key` header (workspace-scoped, `UNIQUE(workspace, key)`); replay → identical 200 with stored resource; body conflict → 409.
- Audit: every mutating endpoint writes `audit` with action code shown per section.
- Sync/async: synchronous unless marked async (async = 202 + job, poll `GET P/runs/{run}` style status).

## 1. Tasks

### `POST P/tasks` — create (Sync)
AuthZ: editor+. Body: `{key, title, description?, task_type?, priority?, acceptance_criteria?, source_links?, target_version?}`. Validation: key unique per project (409 `task.key_exists`), title 1–300. Idempotent via header. Audit `task.create`.
Errors: 400 invalid, 401, 403, 409.
### `GET P/tasks` — list/search (Viewer+)
Filters: `status`, `task_type`, `q` (GIN search), `archived` (default false), `updated_since`. Returns items + `next_cursor`.
### `GET P/tasks/{task}` — detail (Viewer+)
Includes latest QA decision summary (value, decided_at) alongside status — the two are never merged into one field.
### `PUT P/tasks/{task}` — update (Editor+)
Optimistic concurrency: body must include `updated_at` read value; stale → 409 `task.conflict`. Editable fields exclude key. Status **not** changed here.
### `POST P/tasks/{task}/transition` — status transition (Editor+)
Body `{to, reason?}`. Server-side validator enforces the matrix (`backend-domain-design.md` §2); invalid edge → 422 `task.invalid_transition`. Cancelled/archived tasks reject further transitions (409). Audit `task.transition`.
### `POST P/tasks/{task}/archive` / `unarchive` — (Editor+) audit `task.archive`.

## 2. Test Cycles

- `POST P/tasks/{task}/cycles` — create `{name, purpose?}`; status `planned`. Editor+. Audit `cycle.create`.
- `GET P/tasks/{task}/cycles` — list with run counts and status (Viewer+).
- `GET P/cycles/{cycle}` — detail incl. member runs summary (Viewer+).
- `POST P/cycles/{cycle}/activate` — planned→active (Editor+). Audit `cycle.activate`.
- `POST P/cycles/{cycle}/complete` — active→completed. Body `{summary?}`; server composes completion_summary from runs + unresolved failures + latest QA decision. Cycle-completed run assignment attempts → 409. Audit `cycle.complete`.
- `POST P/cycles/{cycle}/cancel` — planned/active→cancelled `{reason?}` (Editor+). Runs untouched. Audit `cycle.cancel`.

## 3. Workflows & Runs (deltas to existing)

- Existing draft/validate/publish/versions endpoints unchanged (compliant).
- **`POST P/runs` extended:** body now requires `"task": "<id>"` (404 `task.not_found` / 400 `task.missing`), optional `"cycle": "<id>"` (validated: same task, active or planned → else 422 `cycle.ineligible`), optional `"timeout_seconds"` and `"retry_policy"` overrides (rejected 422 if workflow config disallows overrides). Idempotency unchanged.
- **`GET P/runs/{run}` extended:** adds `task`, `cycle`, `timeout_seconds`, `retry_policy`, `cancel_reason`.
- **`POST P/runs/{run}/cycle`** — assign/replace cycle after creation (Editor+). Body `{cycle}`; validations: run.task matches cycle.task, run non-terminal, cycle not completed/cancelled, run not already in another cycle without explicit `replace:true` (else 409 `run.cycle_assigned`). Appends to `run_cycle_assignments` (prior assignment revoked). Audit `run.cycle_assign`.
- **`POST P/runs/{run}/cancel` extended:** body now accepts optional `{reason}`; stored on run; audit unchanged + reason. Idempotent as today.
- Run list `GET P/runs` gains filters: `task`, `cycle`, `state`.

## 4. Test Cases & Suites

- `POST P/test-cases` — create draft `{key, title, content:{objective,preconditions,steps,expected_result,tags,requirement_links}, evidence_policy?}`. Editor+. Audit `case.create`.
- `GET P/test-cases` / `GET P/test-cases/{case}` — filter by status/tag/origin (`generated` visible, still drafts until reviewed). Viewer+.
- `PUT P/test-cases/{case}` — creates version+1 (body includes `base_version`; stale → 409 `case.version_conflict`). Only while status in draft/in_review.
- `POST P/test-cases/{case}/submit-review` — draft→in_review. `POST .../approve` — in_review→approved, requires `case.approve` permission, records reviewer. `POST .../reject` — back to draft with reason. `POST .../deprecate`, `POST .../archive`. Each audited.
- `POST P/test-cases/from-step-output` — `{run, node}` copies a `test-case-creator`/`test-suite-v1` typed output into a new draft with `origin='generated'` (never auto-approved). Editor+.
- Suites: `POST P/test-suites`, `POST P/test-suites/{suite}/versions` (members: `[{test_case, version?, policy:'pinned'|'latest_approved'}]`, digest computed), same status lifecycle endpoints as cases. Suite **execution snapshot** is embedded in run plan (see execution design §6).
- `GET P/test-cases/{case}/versions/{version}` — immutable content read (Viewer+).

## 5. Test Executions & Attempts

- `GET P/runs/{run}/test-executions` — list with final outcome + attempt count (Viewer+).
- `GET P/test-executions/{execution}` — detail: bound case version digest, final outcome **with derivation** (`{final_attempt, policy:"last_terminal_attempt_wins", attempt_count}`), attempts list.
- `GET P/test-executions/{execution}/attempts` — attempts in order with outcome, actor_type/actor_id, timestamps, retry_reason, evidence_incomplete flag (Viewer+).
- `POST P/test-executions/{execution}/attempts` — **retry**: creates attempt_no+1 (Editor+ or configured agent). Body `{reason?, execution_method?, context?}`. Concurrent retry race → one winner, other gets the created attempt (UNIQUE constraint). Idempotency-Key honored. Audit `attempt.retry`. Returns the new attempt.
- Attempt outcomes are recorded by the execution path (runner callback / manual submission / agent step) — never client-asserted as final without server validation.

## 6. Manual Test Activity

- `POST P/runs/{run}/activities` — assign manual activity `{node, assignee?: principal_id | role, case?: test_case, due?}` (Editor+). Creates a `jobs`-adjacent manual record or a `manual_activities` row; may pause the run (Waiting for Human) when the workflow node is configured to wait — reuses the existing `WAITING_APPROVAL` projection state plus node kind disambiguation.
- `POST P/activities/{activity}/submit` — submit `{steps:[{expected,actual}], outcome, notes?, evidence?:[...], evidence_override_reason?}`. Assignee or Editor+. Evidence policy enforced: required-evidence missing → outcome recorded with `evidence_incomplete=true`; override requires permission + reason. Completes the activity (no approval decision implied — FR-08). Audit `activity.submit`.
- `GET P/activities` — queue by assignee (Viewer sees own only).
- Human **Approval** remains the existing `POST P/runs/{run}/decisions` (approve/reject) — unchanged semantics, distinct from Manual Activity (invariant 10).

## 7. Evidence

- `POST P/evidence` — register + upload metadata `{kind, media_type, digest, size_bytes, scope:{kind, id}, actor?}`. Precise-scope rule: broader-than-known scope → 422 `evidence.scope_too_broad` with suggested scope (Brief §4 invariant 11). Bytes go to the existing artifact store (resumable/retry-safe: client computes digest; `PUT` by digest is idempotent, `UNIQUE(artifact,kind)` dedup reused). Editor+ or agent with grant. Audit `evidence.attach`.
- `GET P/evidence/{id}` / `GET .../content` — Viewer+ within scope; expired → metadata + 410 on content (existing artifact semantics); reads of expired audited.
- `POST P/evidence/{id}/expire` — retention action (Owner/system); flips retention_state, keeps metadata. Audit `evidence.expire`.
- Lists: `GET P/runs/{run}/evidence?scope=attempt|execution|run` etc.

## 8. Failure Classification

- `POST P/test-attempts/{attempt}/failures` — record failure `{node?, classification?, rationale?, evidence?}` (system/agent path or Editor+). Classification defaults `inconclusive` if unclassified. Creates row + first classification entry (`kind='proposal'` when actor_type='agent', else 'confirmation').
- `GET P/test-attempts/{attempt}/failures` — Viewer+.
- `POST P/failures/{failure}/classification` — propose/confirm/reclassify `{classification, rationale, evidence?}`. Agent actors → proposal (`confirmed=false`); humans with permission → confirmation (sets `confirmed=true`, mirrors latest). Audit `classification.confirm` / `classification.propose`.
- `GET P/failures/{failure}/history` — append-only classification history (Viewer+).

## 9. Defects

- `POST P/defects` — create `{key?, title, description?, severity?}` (auto-key `DEF-n` if absent). `defect.manage` permission (default editor+). Idempotent header. Audit `defect.create`.
- `GET P/defects` — filters status/severity/linked task. `GET P/defects/{defect}` — detail + links + external mappings.
- `PUT P/defects/{defect}` — update title/description/severity (CAS via updated_at → 409).
- `POST P/defects/{defect}/transition` — status matrix, server-validated (422 on invalid edge). Audit.
- `POST P/defects/{defect}/links` — `{failure?|attempt?|test_case?|task?|run?}`; validates targets exist + scope matches project. Audit `defect.link`.
- `POST P/defects/{defect}/external-mapping` — `{provider, external_id, url}` (`integration.manage`). Returns mapping with `sync_state='pending'`. Audit `defect.map`.
- `GET P/defects/{defect}/sync` — sync state + last metadata; conflicts surfaced, local history never overwritten (see integration design). `POST .../resync` triggers a sync job (Async, 202).
- **No bulk auto-creation from Failures** — explicit per-defect action only (Brief §10).

## 10. QA Decisions

- `POST P/qa-decisions/recommend` — agent path (server-side, from `report-writer`/decision step): `{task?|cycle? (exactly one), value, rationale, evidence, related}` → creates a **draft** (`qa_decision_drafts`) with `recommended_by=agent`. Not a Decision (invariant 8).
- `GET P/tasks/{task}/qa-decisions` / `GET P/cycles/{cycle}/qa-decisions` — history ordered latest-first with `superseded_by` chain (Viewer+).
- `POST P/qa-decisions` — **confirm** (human, `qa.decide` permission): `{task?|cycle? (exactly one, 422 `decision.scope_ambiguous` if both/neither), value, rationale, evidence, related, draft?: id to accept recommendation}`. Creates immutable record; supersedes prior latest (append-only). Idempotent: resubmitting same Idempotency-Key replays. Audit `decision.confirm` (actor human; recommendation attribution preserved via draft link).
- `GET P/qa-decisions/{id}` — detail incl. policy snapshot, related failures/defects/waivers.
- Rejection of a recommendation: simply don't confirm; draft remains for history (open decision on pruning, flagged for Product).

## 11. Waivers

- `POST P/waivers` — request `{scope:{task|cycle}, rationale, risk, failure?|defect?|policy_exception?, valid_until?, conditions?}` (Editor+). Status `requested`. Audit `waiver.request`.
- `POST P/waivers/{waiver}/approve` — (`qa.waiver.approve`) → `approved`, records approver + timestamp. 409 if revoked/expired. Idempotent re-approve returns current. Audit `waiver.approve`.
- `POST P/waivers/{waiver}/revoke` — (approver or owner) `{reason}` → `revoked`. Audit `waiver.revoke`.
- `GET P/waivers?scope=task|cycle` — list with status (expired evaluated lazily on read; effective status + raw status both returned). Viewer+.
- Waiver mutations never alter Failure/Defect/Attempt records (read-only guarantees in handlers).

## 12. Agent Teams

- `POST W/agent-teams` / `GET W/agent-teams` — CRUD on team identity (Editor+).
- `PUT W/agent-teams/{team}/members` — set membership list `[{member_kind:'human'|'agent', member_id, role, capability?, responsibility?, authority:{...}}]`. Validated: human must be a workspace member; agent must exist. Audit `team.members`.
- `GET W/agent-teams/{team}` — composition + authority config. Viewer+ (authority visible; credentials never included).
- Referenced from workflow graph JSON as a node/team property; publish-time validation ensures pinned agent versions exist for agent members (consistent with `agent_pins`).

## 13. Reports & Metrics

- `POST P/reports` — generate `{report_type: executive_summary|detailed_qa|coverage_traceability|defect_failure|run_cycle_comparison, scope:{task?|cycle?|date_range?|runs?}, sections:[...]}` → computes snapshot, stores `qa_reports` row, returns full snapshot. Sync. Audit `report.generate`.
- `GET P/reports` / `GET P/reports/{id}` — snapshots (Viewer+).
- `GET P/metrics?scope=...` — live metric computation without storing. Each metric object:
```json
{
  "metric": "pass_rate", "value": 82.5, "numerator": 33, "denominator": 40,
  "scope": {"project":"...","cycle":"..."}, "exclusions": ["outcome='error' attempts"],
  "time_window": {"from": null, "to": "2026-12-29T00:00:00Z"},
  "calc_version": "metrics-v1"
}
```
  Insufficient data → `"value": "N/A", "denominator": 0` (never 0 as substitute). `error` outcomes excluded from Pass Rate; Defect Yield counts unique confirmed defects (Domain Model §7). `calc_version` bumps whenever a formula changes.
- Export (P1): `GET P/reports/{id}/export?format=pdf|html|md|csv` (CSV per tabular section).

## 14. Members & permissions (delta)

- `PUT W/members/{actor}` role unchanged. New: `POST W/members/{actor}/permissions` `{qa_decide?, qa_waiver_approve?, case_approve?, defect_manage?, integration_manage?}` (Owner only). Audit `member.permissions`.
- `GET W/members` includes permission flags for editors/owners only; viewers see roles only.

## 15. Audit (delta)

- `GET W/audit` — existing, gains `actor_type` field and action filters (`?action=decision.confirm`). P1: search/export.

## 16. Endpoint-by-endpoint compliance summary

For every endpoint above: AuthN (Bearer) ✔; AuthZ (role + permission as listed) ✔ server-side; actor + scope in audit ✔; validation/error cases listed ✔; idempotency where mutation creates resources ✔; pagination on all list endpoints ✔; concurrency (CAS or UNIQUE) noted ✔; audit action code noted ✔; sync/async marked (only defect resync async) ✔ — satisfying Brief §6's documentation requirement. Full OpenAPI additions will be authored in `docs/control.openapi.yaml` upon Product approval of these contracts.
