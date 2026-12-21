# Backend contract reconciliation

**Authoritative backend contract:** [`docs/control.openapi.yaml`](../../docs/control.openapi.yaml) + [`docs/control.md`](../../docs/control.md) (local Control Plane v0.1.0, base `http://127.0.0.1:8080`, bearer auth, loopback dev only).

**Frontend proposal:** Figure `76:33` (11 · Frontend handoff) and `76:37` (11S · Contract review notes). Both frames explicitly mark routes, data shapes, UI events and field behavior as **PROPOSED** and state that the referenced Markdown/backend contract was not available when drawn. This file treats the OpenAPI as confirmed reality and the handoff as an unvalidated UI proposal.

This document does **not** invent endpoints or response shapes. Where the backend schema is loose (`type: object` / `array<object>`), field names are listed as "not specified" and left as open questions.

## 1. At a glance

| Area | Backend (confirmed) | Design / handoff (proposed) | Status |
|---|---|---|---|
| Base path | `/v1/...`, all resource paths nested under `/v1/workspaces/{workspace}`; IDs are UUIDs in paths | `/projects`, `/projects/:projectId/workflows`, `/components`, `/workflows/:id`, `/runs/:id`, `/runs/:id/results` | **Conflict** — no workspace scope in routes, no UUID convention shown, `/runs/:id/results` doesn't exist |
| Auth | Bearer token provisioned offline by `control provision`; no signup/login endpoint; `/v1/me` for principal | Legacy `6:2` login screen with email + password + Sign in | **Conflict** — login has no backend; auth UX undefined |
| Roles | `viewer`, `editor`, `owner` (`removed` via membership PUT); only owners list/assign members, manage component trust, read `/audit`; editors create/run/decide | Legacy shows `Owner/Admin/Member/Viewer`; `6:2060` says "Owner or Admin can decide" | **Conflict** — no Admin role; decision rights include editors |
| Workspaces | `GET/POST /v1/workspaces` (`{name}`), owner created with workspace | Handoff has no workspace entity or scope; sidebar shows "Quality workspace"/"Release QA" | **Gap** — workspace discovery/switcher not designed |
| Members | `GET /v1/workspaces/{workspace}/members` (owner), `PUT .../members/{actor}` `{role: viewer|editor|removed}`; no invite/email flow; actor is UUID | Legacy `6:20` Projects page includes a member table with invite/role editing | **Gap** — no canonical screen; no invite API |
| Projects | `GET/POST /v1/workspaces/{workspace}/projects`, body `{name}` (1–128 chars); response schema generic object | Create dialog has `Project name *` and `Description (optional)`; cards show pass/fail counts | **Conflict** — `description` not accepted; response fields/counts unspecified |
| Components | `GET/POST .../components`; POST body `{framework: eino|langgraph, digest?: string}`; `PUT .../components/{component}/trust` `{approved: bool}` (owner only) | Legacy table Component/Runtime/Version/Digest/Status + "Register version"; wireframe reusable QA step cards with Configure; canonical `/components` page has no visual | **Conflict** — semantics differ; response fields unspecified; trust owner-only |
| Workflow drafts | `GET/POST .../projects/{project}/workflows`; POST body `{name, graph}`; `PUT .../workflows/{draft}` body `{name, graph, revision}`; no GET by draft ID; `POST .../workflows/validate` takes raw `{version, nodes, edges}` | `/workflows/:id` opens builder; handoff shape `Workflow {id, projectId, name, draftVersion, publishedVersion?}`; validate/publish actions | **Conflict** — no `draftVersion`, no single-draft GET, graph required at creation (no empty draft), revision is integer concurrency token, graph schema loose but requires `version: torveth.graph/v0.1`, nodes ≤128, edges present |
| Publish | `POST .../workflows/{draft}/publish` body `{revision, component}` where `component` is UUID of an approved component | `Publish` button on flow builder, `PUBLISHED · V2` label, `Draft v3 · Published v2 remains pinned for runs` | **Conflict** — no component selection UX; version is UUID; numbering (`v2`/`v3`) not in API |
| Published versions | `GET .../projects/{project}/versions` (no GET single version); responses generic | Referenced by run start `version` and `Last run` summary | **Gap** — response fields/order unspecified |
| Runs | `GET .../projects/{project}/runs` last 100; `POST .../projects/{project}/runs` requires header `Idempotency-Key` and body `{version: UUID, scenario: healthy|unavailable}`; `GET .../runs/{run}` returns plan + latest projection; `GET .../runs/{run}/events`; `POST .../runs/{run}/cancel` | `run.start` event; `Run {id, workflowId, version, status}`; `Run r-2041`; `Release gate v2 · Build #841 · Completed`; `RUNS / TEST RESULTS`; Run detail shows timeline and status Running/Waiting/Succeeded | **Conflict** — scenario + idempotency key not designed; no `Build #841` concept; status enum unspecified; runs are project-scoped, no global run list; no realtime transport declared (polling expected) |
| Decisions | `POST .../runs/{run}/decisions` body `{id: string (approval gate), action: approve|reject}`; docs: stable Temporal update ID, inspect gate before retrying; only editor/owner can decide | Journey requires "Reason required"; matrix says "Decision recorded with reason and actor"; wireframe `62:251` has reason textarea + Approver: Project owner; handoff UI event `decision.approve/reject` labeled `Decision {runId, action, reason, actorId, decidedAt}` | **Conflict** — no `reason` in API, no actor/decidedAt fields, gate `id` must be sourced from run projection |
| Results / evidence / report | **No endpoints** in OpenAPI | `/runs/:id/results`, `TestResult`, `Evidence`, evidence drawer `Open evidence`, `report.export`, wireframe `Export report` | **Gap (P0)** — must add API or descope UI |
| Errors | Error body `{error: string, request_id: uuid}`; matched requests return `X-Request-ID`; 409 on conflicting idempotent run replay | Handoff: `error` states retain inputs/retry, telemetry request ID | **Partial** — transport understood; field-level validation errors not specified |
| Realtime | No SSE/WebSocket listed; `GET events` returns observed projection changes in sequence order; status can lag; monitor serializes updates | Journey/handoff expect async status; legacy "envelopes replay recorded execution events" (prototype fixture) | **Gap** — polling vs streaming transport undecided |
| Membership/trust/audit screens | Members, `/audit` exist for owners | No canonical design for members, trust management, audit log; legacy Projects page has a member table | **Gap** |
| Health | `/health`, `/ready` unauthenticated | Not in UI (fine for product UI; useful for ops only) | OK |

## 2. Proposed handoff objects vs backend

`76:33` lists these **PROPOSED** shapes. Compare with actual request/response shapes (which are mostly unspecified in OpenAPI):

```ts
// Proposed in 76:33 — NOT confirmed by API
Project { id, name, description? }
Workflow { id, projectId, name, draftVersion, publishedVersion? }
Node { id, type, config }
Edge { id, fromNodeId, toNodeId }
Run { id, workflowId, version, status }
TestResult { id, runId, outcome, expected?, actual?, durationMs?, evidenceIds }
Evidence { id, resultId, kind, sourceRef?, capturedAt? }
Decision { runId, action, reason, actorId, decidedAt }
```

Confirmed constraints from `docs/control.openapi.yaml` and `docs/control.md`:

- **IDs** are UUIDs for workspace, project, component, draft, run, principal/actor, and published version, and are path parameters. The handoff's short IDs (`r-2041`, `v2`) are mock display values, not API IDs.
- **Names** are 1–128 character strings (`{type: string, minLength: 1, maxLength: 128}`). Applies to workspace, project, workflow draft, and `Idempotency-Key`.
- **Project** creation accepts only `{name}`. No `description`; no documented response fields; no run summary counts on project objects.
- **Workflow draft** creation accepts `{name, graph}` — there is no draft without a graph; no GET of a single draft is documented. Update requires `{name, graph, revision}` where `revision` is an integer ≥1 (optimistic concurrency). Response schemas are generic objects; `draftVersion`/`publishedVersion` do not exist in API; published versions are separate resources listed at project level (`/versions`) and are UUIDs.
- **Graph** is `{version: "torveth.graph/v0.1", nodes: [object, ...] max 128, edges: [object, ...]}`. Item shapes for nodes/edges are **not specified** by OpenAPI; `examples/api-qa.json` shows nodes with `{id, component}` and edges with `{from, output, to, input}` (see below). The handoff `Node {id, type, config}` and `Edge {id, fromNodeId, toNodeId}` and inspector fields (Test suite, Environment, Timeout seconds) are not confirmed by the graph schema. `docs/control.md` says "Every triage node uses that approved component. Other nodes use the closed versioned fixture catalog." Legacy palette names (Test planner, Approval, Test runner) and versions (`go/eino 1.4.0`) are not in the API schema.
- **Validate** takes the raw graph object (`*graph`) directly, not `{draftId}` or a wrapped document, and returns generic JSON (compiled result shape unspecified).
- **Publish** takes `{revision, component}` where `component` is the UUID of an approved component. There is no publish-by-version-number. Changing the draft leaves published versions intact.
- **Run start** requires `Idempotency-Key` header (required, name string 1–128) and body `{version: <published version UUID>, scenario: "healthy" | "unavailable"}`. Keys are workspace scoped. Identical submissions return the same run ID; conflicting submissions return **409**. Run ID confirms committed intent, not completion. `scenario` is a required API enum; the design does not expose it.
- **Run read** returns "plan and latest run projection" with generic schema; **events** returns observed projection changes in sequence order (not every Temporal/token event). No status enum is specified. Docs mention waiting approval, cancellation (`/cancel`), failure with HTTP 503 in the `unavailable` fixture, and "Status can lag". The design's `Running / Waiting approval / Succeeded` and wireframe taxonomy (`Passed`, `Test failed`, `Environment error`, `Unknown`, `Waiting approval`, `Skipped`) are not mapped to API strings.
- **Decision** takes `{id, action}` only. `id` is the approval gate identifier (`docs/control.md` references `report.Nodes.review.Approval.Test` / `<Approval.ID>`); the handoff and copy require a `reason`, plus `actorId`/`decidedAt` on display. The API has no reason, no actor field in the request (actor from token), and no confirmed response fields. Approval updates use a stable Temporal update ID; on a lost response inspect the gate before retrying.
- **Roles**: `viewer` reads; `editor` creates projects, registers components, manages workflows, starts runs and decides approvals; `owner` does everything editors do plus manages membership, component trust and reads `/audit`. No `Admin`, `Member` (as distinct from editor/viewer), or separate "Approver" role exists in the API. Wireframe "only designated approvers see controls" must map to backend editor/owner decision rights or be added to API/policy.
- **Trust**: component approve/revoke is owner-only (`PUT .../components/{component}/trust` `{approved: bool}`). Revocation prevents new starts, approvals and subsequent triage dispatch; it does not interrupt an already admitted call. Design has no trust screen; Components page actions must match this.

## 3. Concrete contract mismatches (P0)

| # | Mismatch | Design / handoff says | Backend says | Needed decision |
|---|---|---|---|---|
| M1 | Auth | Legacy `6:2` email/password login, Sign in | No login/signup; bearer token printed by `control provision`; `/v1/me`; loopback dev only | Define token acquisition/session UX (local dev paste/env/BFF), remove login screen or add backend auth; confirm token expiry behavior |
| M2 | Workspace scope | Routes `/projects`, `/projects/:projectId/workflows`, etc.; sidebar no workspace switcher | Every resource under `/v1/workspaces/{workspace}/...`; membership list at `/v1/workspaces`; workspace is UUID | Add workspace switcher/selector and workspace-scoped routes or BFF; define initial workspace selection from memberships |
| M3 | Roles | `Owner/Admin/Member/Viewer`; "Owner or Admin can decide"; legacy member table | `viewer/editor/owner` (+ `removed`); owner-only membership/trust/audit; editor+owner decide/run/create | Align labels and capability checks; design members/trust/audit screens or explicitly keep out of scope |
| M4 | Components concept | Legacy registry with Runtime/Version/Digest/Status; wireframe step cards with Configure; canonical `/components` has no layout | Register installed triage manifest `{framework, digest?}`, list registered versions and trust, approve/revoke by owner boolean | Define component page data/copy/fields from real response schema; remove unsupported configuration actions or map to graph config; design trust controls |
| M5 | Project fields | Dialog has `Description (optional)`; cards show `84 passed · 3 failed` | Create accepts `{name}` only; response fields unspecified; no counts | Add description to API/schema or remove field; define project list DTO (id/name/created_at?/counts?) |
| M6 | Workflow draft | `/workflows/:id` direct; `draftVersion`/`publishedVersion` numbers | Drafts live under project; creation requires `{name, graph}`; no GET single draft listed; `revision` integer for optimistic concurrency; published versions separate `/versions` list with UUIDs | Add GET single draft + define response schema; decide display version labels vs UUID; define initial graph for new draft; design revision-conflict UX |
| M7 | Publish | Simple `Publish` action; `PUBLISHED · V2` | Body `{revision, component: approvedComponentUUID}` | Design component selection/approval precheck; error handling for unapproved/revoked component; decide version naming |
| M8 | Run start | Generic `run.start`; `Run {workflowId, version, status}`; `Build #841` | Requires `Idempotency-Key` header + `{version: publishedVersionUUID, scenario: healthy|unavailable}`; 409 on conflicting key; run ID = committed intent | Define idempotency key generation/reuse/retry rules; decide how `scenario` is exposed (test fixture control may be local-only); source version from published versions; remove/define `Build #` |
| M9 | Decision | Requires reason; shows reason + actor + decidedAt; designated approver only | Body `{id: approvalGateId, action: approve|reject}`; no reason; actor from token; stable update ID; editor/owner may decide | Add reason (and response fields) to API or drop reason requirement; specify how UI obtains pending gate `id` from run plan/projection; define approver policy vs roles; design uncertain-write reconciliation |
| M10 | Results/evidence | `/runs/:id/results`, result rows, evidence drawer with expected/actual, evidence metadata, `Open evidence`, `report.export` | No results, evidence, or report endpoints in OpenAPI | Add API endpoints/schemas or descope evidence/report UI; if local fixture only, document explicitly; define restricted/missing evidence semantics |
| M11 | Global lists | Sidebar `Workflows` and `Runs` destinations | Workflows list per project; runs list per project (last 100); no global lists | Add workspace-wide endpoints or make sidebar items require a project context; define default project flow |
| M12 | Error/validation shape | Field errors + retry copy; matrix says reconcile uncertain writes | Error body `{error: string, request_id: uuid}`; no field-level error schema; 409 only for idempotency conflict | Define validation error format (field pointers), map 401/403/404/409/5xx in UI; decide retry policy and whether unknown write outcome re-reads resource |
| M13 | Realtime/events | Timeline/async states; acceptance expects live status updates | `GET events` returns observed projection changes; no SSE/WebSocket; status can lag | Choose polling interval/backoff or add streaming endpoint; define stale/unknown detection and no-auto-replay UX |

## 4. Graph shape evidence

`examples/api-qa.json` (the only concrete graph example in the repo):

```json
{
  "version": "torveth.graph/v0.1",
  "nodes": [
    { "id": "spec", "component": "spec@1.0.0" },
    { "id": "knowledge", "component": "retrieve@1.0.0" },
    { "id": "plan", "component": "planner@1.0.0" },
    { "id": "review", "component": "approval@1.0.0" },
    { "id": "generate", "component": "generate@1.0.0" },
    { "id": "execute", "component": "http@1.0.0" },
    { "id": "triage", "component": "triage@1.0.0" },
    { "id": "report", "component": "report@1.0.0" }
  ],
  "edges": [
    { "from": "spec", "output": "spec", "to": "knowledge", "input": "spec" }
  ]
}
```

Implications for the flow builder / inspector design:

- Nodes are keyed by `id` + `component` reference in the example; there are no confirmed `type`, `config`, `suite`, `environment`, or `timeout` fields in the OpenAPI `Graph` schema (items are unconstrained objects). The canonical inspector's four fields (`Node name`, `Test suite`, `Environment`, `Timeout seconds`) are **not backed by any documented graph schema**. Either the graph compiler accepts those fields through component-specific config (needs backend confirmation and response validation errors) or the inspector must be redesigned.
- Edges in the example use `from`/`output`/`to`/`input`, not the handoff `Edge {id, fromNodeId, toNodeId}`. Confirm canonical schema and whether edge IDs exist.
- Node labels shown as `01 · TRIGGER / Build completed`, `02 · SELECTED / API test`, `03 · ASSERT / Order confirmation` are presentation concepts; map them from graph/component data or treat as UI-derived labels, not stored fields.

## 5. Acceptance checks vs backend reality

From `76:33`:

| Acceptance requirement | Backend support | Status / note |
|---|---|---|
| Invalid-node issues focus their node | Validate endpoint exists; response schema unspecified | Needs response schema for issues/node refs |
| Valid draft can publish | Publish requires approved component UUID; draft validate returns generic | Needs publish component picker + unapproved/revoked error handling |
| Runs pin the published version | Run start requires version UUID | Supported if UI uses exact version UUID; display version numbering is UI-only |
| Approve continues; reject stops | Decision endpoint `{id, action}`; behavior described | Supported; gate `id` must come from run projection; reason missing |
| Every async action has loading/success/failure feedback | Error `{error, request_id}`; 200 success; run start returns intent; 409 conflict | Needs status polling/events UX; results/evidence endpoints missing |
| Preserve input, prevent duplicate submits, verify focus/announcements | Client-only requirement; run start has idempotency keys; draft update has revision; decision stable update ID | Create project/workflow lack idempotency keys (client guard + refresh check); design reconciliation behavior |
| Verify 1440, 768, 390 layouts | Design-only | Responsive gaps documented in `responsive.md` |
| Results retry does not start a run | No results endpoint | Cannot implement until endpoint exists; retry must be read-only |
| Report matches current run/version | No report endpoint | Undefined |
| Unknown stays distinct from failed | No status/outcome enum in API | Needs backend status vocabulary and unknown semantics |
| Telemetry: IDs/version/request ID only, never evidence payloads | Matches `X-Request-ID` / `request_id` and `docs/control.md` caution | Adopt; confirm telemetry backend not in scope |

## 6. Known backend behavior to reflect in UI copy/behavior

From `docs/control.md`:

- Loopback HTTP/gRPC without TLS; development Temporal unauthenticated. **Do not expose ports or ship production credentials.** UI should not pretend to be a hosted multi-tenant service yet.
- `POST /v1/workspaces` creates a workspace and owner membership. Workspace list is membership list.
- Provisoning is operator-only; principal disabled by operator (`principals.disabled=true`). No self-service signup or token rotation UI.
- Body size limit 1 MiB; JSON only for these endpoints.
- Matched API requests return `X-Request-ID`; errors contain `error` and `request_id`.
- Run read returns plan + latest projection; check `report.Nodes.review.Approval.Test` (docs reference) for pending approval. Approval updates use stable Temporal update ID: after lost response inspect gate before retrying.
- `POST .../runs/{run}/cancel` requests cancellation (exists in API, **not designed** in UI).
- Status can lag; events are observed projection transitions (not every internal event).
- Only two bundled deterministic triage builds (`eino`, `langgraph`) and in-process HTTP targets supported; missing builds fail closed.
- Audit entries can lag or be missing after failure between Temporal update and Postgres commit.
- `unavailable` scenario fixture completes with FAIL verdict + HTTP 503; `healthy` gives PASS — this is a local test fixture, not production failure semantics.

## 7. Open questions for backend/product (must resolve before implementation)

1. **Auth flow**: how does a browser/user obtain and present the provisioned bearer token? Is the frontend only local-dev behind a proxy, or will auth endpoints/BFF be added? What should happen on 401/invalid token, disabled principal, expiry?
2. **Workspace UX**: workspace switcher/list from `GET /v1/workspaces`? Workspace-scoped routes (`/:workspace/...`) or BFF mapping? How is workspace name/team label displayed (no "team" entity exists)?
3. **Route/IA**: are `Workflows` and `Runs` sidebar items workspace-wide or project-scoped? Add global list endpoints or nest under project? What are deep-link/404/forbidden screens?
4. **Project DTO**: add `description`? What fields do project list/create return (id/name/created_at/run summaries)? Are pass/fail counts available per project?
5. **Workflow/version model**: response schema for draft GET/list/update/publish; add GET single draft? How should UI display version labels (`v2`/`Draft v3`) vs UUIDs? What is initial draft graph when creating a workflow? How are revisions surfaced (response includes revision? 409 on conflict?)?
6. **Graph node/edge schema**: confirm exact node/edge fields, allowed component config (name/suite/environment/timeout), validate response (issue list structure), and how the UI should label nodes/steps.
7. **Component registry**: response fields for list/create/trust; how does a triage component relate to nodes in the graph builder; should UI hide unsupported legacy configuration fields? Design owner-only trust UI and members/audit screens or exclude from scope?
8. **Publish flow**: how does the user choose the approved component UUID? Should backend auto-select the workspace's single approved component? What does publish response return (version id/revision)?
9. **Run start**: how is `scenario` chosen in production UI (only `healthy` when shipped, or expose test fixture control)? How is `Idempotency-Key` generated (UUID per click; reuse on retry; workspace scoped) and how should 409 conflicts be explained? Should UI expose cancel? 
10. **Decision**: add `reason` to API and include actor/decided_at in response, or remove reason requirement from UI? Where in run detail is pending approval gate `id` found? Which roles see approve/reject (editors + owners? designated approver field?)? What is idempotent retry/reconcile behavior?
11. **Results/evidence/report**: are these endpoints planned? What do they return (test result outcome/expected/actual/duration, evidence source refs/types/timestamps, restricted/missing semantics, report format)? If not in v1, descope UI actions (`Open evidence`, `Export report`, `/results` route) explicitly.
12. **Status/outcome enums**: confirm run status and test outcome strings and mapping to design labels (`Running`, `Waiting approval`, `Succeeded`, `Passed`, `Test failed`, `Environment error`, `Unknown`, `Skipped`, `Completed`, `FAIL`), and how "unknown" is detected when status lags.
13. **Realtime**: polling vs SSE/WebSocket for run status/events; expected latency and backoff; what "unknown outcome" means operationally and whether retry/replay exists.
14. **Errors**: field-level validation schema; 401/403/404/409/5xx mapping; 429/rate limits (none documented); body size 1 MiB limit handling in long graphs.
15. **Membership/members/audit**: actor UUIDs in `PUT /members/{actor}` — how does UI discover principal IDs? Only owners can read members/audit; is this in frontend scope? No invite/email flow exists.
16. **Component trust/revocation effects**: how to surface revoked/unapproved component errors when starting runs or publishing; "revocation prevents new starts/approvals/triage dispatch but not admitted call" copy needed.
17. **Fixture-only concepts**: `Build #841`, envelope replay, "Reduce motion" toggle, sample values — confirm none are production requirements.
18. **Non-API design gaps**: mobile/tablet navigation, missing loading/empty/error visuals, focus/hover/disabled tokens, icon system, dark mode, RTL/localization. See `DESIGN.md` and `audit.md`.

## 8. Safest implementation stance until resolved

- Do not build the legacy login screen or email/password flow.
- Do not wire `/runs/:id/results`, evidence, or report export as if endpoints exist; keep them flagged or behind an explicit fixture flag.
- Do not invent response fields for generic `object`/`array<object>` responses; define typed adapters only after confirming actual JSON from the running backend (the Go backend in this repo is the source of truth; inspect handlers/tests if needed).
- Treat `Idempotency-Key`, published `version` UUID, approval gate `id`, `revision`, and `scenario` as required API concepts, not optional mock details.
- Use `X-Request-ID`/`request_id` in error UI/support messages; never log or transmit evidence/test payload content to telemetry.
- Keep roles to backend `viewer/editor/owner`; do not add Admin or separate approver capability client-side without backend support.
- Before implementing each screen, reconcile its data needs with the backend handlers/tests (the OpenAPI responses are intentionally loose in this version).
