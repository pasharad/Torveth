# Screens and routes

This file defines the canonical screen inventory and the proposed routes from the `76:*` frame set. Routes are **PROPOSED** by `76:33`; they are not yet reconciled with the real backend contract. See [`api-reconciliation.md`](api-reconciliation.md) before coding links or calls.

## Canonical screen map

| Frame | Screen | Size | Main content | Related frames |
|---|---|---|---|---|
| `76:2` | 08.1 · Create project | 1440×900 | Projects list background + create project dialog | states `76:6` |
| `76:8` | 08.2 · Create workflow | 1440×900 | Workflows list background + create workflow dialog | states `76:12`; mobile `76:39` |
| `76:14` | 08.3 · Node settings | 1440×900 | Flow builder canvas + node settings inspector | states `76:18`; tablet `76:42` |
| `76:20` | 08.4 · Test evidence | 1440×900 | Run test results + test evidence drawer | states `76:24`; mobile `76:45` |
| `76:26` | 09 · QA user journey | 1440×900 | Journey map + branch rules | — |
| `76:30` | 10 · QA state matrix | 1440×900 | Loading/empty/error/ready matrix for 6 surfaces | see `states-and-interactions.md` |
| `76:33` | 11 · Frontend handoff | 1440×900 | Proposed routes/data/events, responsive rules, acceptance checks | `76:37` |
| `76:37` | 11S · Contract review notes | 1440×126 | Open assumptions to confirm with backend/Markdown | — |
| `76:39` | 12.1 · Create workflow / 390 px | 390×844 | Compact nav + create workflow sheet | — |
| `76:42` | 12.2 · Node settings / 768 px | 768×900 | Compact nav + workflow context + node settings drawer | — |
| `76:45` | 12.3 · Test evidence / 390 px | 390×844 | Compact nav + full-width evidence sheet | — |

Internal design-board frames (`76:26`, `76:30`, `76:33`, `76:37`) are specification artifacts, not product screens. The four flows + responsive frames are the product UI.

## Proposed routes (from `76:33`)

| Route | Screen / purpose | Notes / gaps |
|---|---|---|
| `/projects` | Project list; create project dialog | No workspace segment in proposal; backend requires workspace UUID context and bearer token |
| `/projects/:projectId/workflows` | Workflow list; create workflow dialog | Backend workflow list is per project, but canonical sidebar also shows a top-level `Workflows` item with no listed route |
| `/components` | Reusable QA components | No canonical visual screen; legacy `6:73`/wireframe `62:60` differ from backend registry model |
| `/workflows/:id` | Draft editor and node settings | Backend draft is nested under workspace + project; no GET-single-draft endpoint in OpenAPI |
| `/runs/:id` | Run detail and approval when required | Backend run is nested under workspace + project; no global `Runs` list route despite sidebar item |
| `/runs/:id/results` | Test results, evidence drawer and report export | No `/results` route/endpoint in backend; evidence/export endpoints absent |

Additional route observations:

- The sidebar in every canonical desktop frame lists **Projects / Components / Workflows / Runs**. There are no proposed top-level `/workflows` or `/runs` routes, and no selected-state route for `Components` except `/components`. Decide whether `Workflows` and `Runs` are workspace-wide views or project-scoped tabs.
- `76:2` background does **not** show the `Runs`/`Workflows` active state; `76:8` active = Workflows; `76:14` active = Workflows; `76:20` active = Runs.
- `76:33` marks routes PROPOSED and `76:37` says the backend contract/Markdown was unavailable when drawn. Treat them as IA intent, not a URL contract.
- Deep-link behavior is not designed: no error route for unknown IDs, unauthorized workspace, expired token, deleted project/workflow/run, or 404.

## Per-screen specifications (canonical)

### 08.1 · Create project — `76:2` + states `76:6`

**Background Projects page**

- Sidebar 220×900 `#254337`: wordmark `TORVETH` (22/700), label `QUALITY WORKSPACE` (11/700 `#a8c9a3`), active `Projects` item (172×42, `#a8c9a3`, radius 8, text `#254337` 15/700), inactive `Components / Workflows / Runs` (15/500 off-white), footer `Release QA` (14/700) / `Checkout team` (13/400 sage).
- Main content origin x=260, y=40, width 1140 (40px padding): eyebrow `WORKSPACE / QA PROJECTS` (12/700 muted), title `Projects` (32/700), helper `Track regression coverage and recent runs.` (15/400), primary button `New project` (112×43, `#254337`, radius 9, text `#fffcf5` 14/600).
- Project cards: 350×117, radius 12, surface `#fffcf5`, at relative x=260, 628, 996 (18px gutters), y=234:
  - `REGRESSION` (12/700 muted) / `Checkout regression` (19/700 `#254337`) / `84 passed · 3 failed` (14/400 muted)
  - `SMOKE` / `Mobile smoke` / `32 passed · 0 failed`
  - `CONTRACTS` / `API contracts` / `57 passed · 1 failed`
- Sample counts are placeholders; backend `Project` has no run summary fields defined in OpenAPI (see API reconciliation).

**Create project dialog**

- 1440×900 scrim `#254337` at 26% opacity; dialog 480×426 at x=590, y=240 (centered in the workspace content area, not the full viewport), surface `#fffcf5`, radius 16, 24px padding.
- Copy top to bottom: eyebrow `NEW QA PROJECT` (12/700 muted), title `Create project` (32/700), helper `Group related test runs and workflows.` (15/400), `* Required` (13/500 muted), field `Project name *` with input prefilled `Checkout regression` in the mock (15/400 `#23392f`, 44px high, radius 8, surface, 1px `#d7ddcf` border), field `Description (optional)` with input showing `Optional` (placeholder style in mock), actions `Cancel` (secondary, 80×45 surface + border, radius 9) and `Create` (primary, 76×43 `#254337`, radius 9).
- Labels 14/600 `#23392f`; action labels 14/600. No close `×` is drawn.
- **States/copy** (`76:6`, specification strip outside viewport): see `states-and-interactions.md`.
- **Open gaps**: backend Project has no `description`; no field error placement drawn (only validation copy); no loading/disabled visual; no cancel/focus behavior visual; `Projects` empty/error/loading data not shown.

### 08.2 · Create workflow — `76:8` + states `76:12` + mobile `76:39`

**Background Workflows page**

- Sidebar same shell; active item `Workflows`.
- Main content: eyebrow `PROJECTS / CHECKOUT REGRESSION` (implies project context from `/projects/:projectId/workflows`), title `Workflows` (32/700), helper `Draft, validate and publish reusable QA workflows.` (15/400), primary button `New workflow` (127×43).
- One workflow card at x=260, y=234, 450×117, radius 12, surface: eyebrow `PUBLISHED · V2` (12/700 muted, uppercase), title `Checkout smoke` (19/700), summary `Last run · 84 passed · 3 failed` (14/400 muted). Card width/row alignment differs from project cards (350px) — confirm before coding.

**Create workflow dialog**

- Same 480×426 shell/scrim as project dialog (x=590, y=240).
- Copy: `NEW QA WORKFLOW`, `Create workflow`, `Start a draft in an existing QA project.`, `* Required`, `Workflow name *` (mock value `Release gate`), `Project *` (mock value `Checkout regression  ▾`), actions `Cancel` / `Create`.
- The select control shows the raw `▾` glyph; no separate dropdown design exists.
- **States/copy** (`76:12`): see states doc.
- **Mobile variant** (`76:39`, 390×844): compact nav 390×66 (`TORVETH` 18/700 left; `QA journey` pill 101×41 `#a8c9a3` right — prototype link, not product nav); create workflow sheet at x=16, y=97, 358×398, radius 14, surface `#fffcf5`; content padding 17px from sheet edge (x=33, width 326); eyebrow `CHECKOUT REGRESSION / NEW DRAFT` (11/700), title `Create workflow` (27/700 36lh), helper 15/400; fields `Workflow name *` and `Project *`; inputs 326×46, radius 8; actions `Cancel` 76×43 and `Create` 72×41 (below 44px touch-target proposal).
- **Gaps**: backend draft create requires `{name, graph}` (no empty-draft semantics defined); no project picker loading/empty/no-projects state; no published version model defined as `V2`.

### 08.3 · Node settings — `76:14` + states `76:18` + tablet `76:42`

**Flow builder page**

- Sidebar active `Workflows`.
- Main content x=260, width 820 (right inspector takes 320 at x=1120 with 40px gap):
  - Eyebrow `CHECKOUT REGRESSION / WORKFLOW` (12/700), title `Release gate` (32/700), subtitle `Draft v3 · Published v2 remains pinned for runs` (15/400).
  - Actions `Validate` and `Publish` are text buttons (14/600 `#254337`) at y≈180 (mock says "Validate and Publish are specifications in this prototype."). No `Run` button appears in the canonical frame; legacy `6:121` has `Run ▸`.
  - Canvas panel 820×241 at y=236, radius 14, surface `#fffcf5`: heading `Workflow canvas` (20/700), three 235×117 cards at y=306 (rel x 20/267/514 inside canvas, 12px gaps): `01 · TRIGGER` / `Build completed` / `Build #841`; `02 · SELECTED` / `API test` / `Checkout API`; `03 · ASSERT` / `Order confirmation` / `Expected: confirmed`; caption `Trigger → API test → Assertion` (14/500 muted). Node cards are surface fill with border? — no visible connector lines/handles; selection is asserted only by the eyebrow `02 · SELECTED` and the open inspector.
  - Note below canvas: `Validate and Publish are specifications in this prototype.` (13/500 muted).
- **Node settings inspector** (`76:17`, x=1120 y=0, 320×900, surface `#fffcf5`, 25px horizontal padding/32px top; text width 272):
  - Eyebrow `SELECTED NODE · API TEST` (12/700), title `Node settings` (25/700 33lh), `* Required` (13/500).
  - Fields 69px vertical groups: `Node name *` = `API test`; `Test suite *` = `Checkout API  ▾`; `Environment *` = `Staging  ▾`; `Timeout (seconds) *` = `30`. Inputs 272×44, radius 8, surface fill, border, value 15/400 `#23392f`; labels 14/600 `#23392f`.
  - Divider (1px `#d7ddcf`), heading `Validation` (16/700), status pill `Ready to validate` (119×28, radius 6, `#a8c9a3` fill, `#254337` 12/700), hint `Validate the full draft before publishing.` (14/400 muted), actions `Discard` (84×45 secondary) and `Apply` (70×43 primary).
- **States/copy** (`76:18`): see states doc.
- **Tablet variant** (`76:42`, 768×900): compact top nav 768×66 (24px horizontal padding, wordmark at 24, `QA journey` pill right); left workflow context x=24, y=103 width 350: eyebrow `CHECKOUT REGRESSION / WORKFLOW` (11/700), title `Release gate` (28/700), subtitle `Draft v3 · Published v2`; compact canvas 350×190, radius 10, three 318×44 sage rows (`01 · Build completed`, `02 · API test (selected)`, `03 · Order confirmation`), radius 7; right drawer 360×834 at x=408, y=66 with 25px inner padding: title `Node settings` (27/700), same four fields (312×46 inputs), `Ready to validate` pill 119×30, hint, `Discard` 80×43 and `Apply` 66×41.
- **Gaps**: backend graph nodes are generic objects; OpenAPI does not define `suite`, `environment`, `timeout`, `id`, `type` or edge shape. No validation error visuals, dirty indicator, publish component selection, connection creation, add-node palette, or mobile layout. Node values are sample data.

### 08.4 · Test evidence — `76:20` + states `76:24` + mobile `76:45`

**Run results page (background)**

- Sidebar active `Runs`.
- Main content x=260, width 580 (drawer takes 560 at x=880 with 40px gap): eyebrow `RUNS / TEST RESULTS` (12/700), title `Run r-2041` (32/700), subtitle `Release gate v2 · Build #841 · Completed` (15/400).
- Summary strip `84 passed` (80×28 sage pill), `3 failed` (62×28 error-surface pill), `2 skipped` (76×28 sage-subtle pill) — text 12/700.
- Two result cards 580×117 at y=219 and y=354, radius 12, surface: selected/failed `SELECTED TEST · FAILED` eyebrow + `Order confirmation API` (19/700) + `Duration 0.8s · View response` (14/400 muted); passed `TEST · PASSED` + `Cart totals calculation` + `Duration 1.5s · View trace`.

**Test evidence drawer** (`76:23`, x=880 y=0, 560×900, surface; 33px left padding / 496 content width):
- Eyebrow `RUN R-2041 / RESULT DETAILS` (12/700), title `Test evidence` (28/700 37lh), status pill `Failed · assertion mismatch` (179×28, radius 6, `#f8e4e0` fill, `#822e32` 12/700), assertion heading `Assertion: order confirmation` (20/700).
- Comparison cards 242×117 each at y=213, radius 12, surface: `EXPECTED` (12/700 muted) / `Order status` (19/700) / `confirmed` (14/400 muted); `ACTUAL` / `Order status` / `pending`.
- Divider; `Evidence` (20/700); helper `Response summary · timestamp · source reference` (14/400 muted); metadata card 496×79, radius 10, `#e7efdf` fill: `200 OK · Order state still pending` (15/600 `#23392f`) and `12:05 UTC · Checkout API · POST /orders` (14/400 muted).
- Prototype disclaimer `Open evidence is a specification.` (13/500 muted); actions `Close` (71×45 secondary) and `Open evidence` (134×45 secondary sage fill `#e7efdf` with border) — no primary destructive action.
- **States/copy** (`76:24`): see states doc.
- **Mobile variant** (`76:45`, 390×844): compact nav 390×66; full-width sheet x=0 y=66 390×778 surface. Header 16px side padding: `RUN R-2041 / RESULT DETAILS` 12/700, `Test evidence` 27/700, pill `Failed · assertion mismatch`, assertion `Assertion: order confirmation` (20/700). Instead of two side-by-side comparison cards, mobile stacks two 358×72 cards: `Expected` (13/700) / `Order status = confirmed` (16/500) in `#e7efdf` radius 8; `Actual` / `Order status = pending` in `#f8e4e0`. Then `Evidence` heading, summary 15/600, metadata 14/400, disclaimer, actions `Close` 67×43 and `Open evidence` 128×41 (sage fill, radius 8). Note: desktop card copy (`EXPECTED` / `Order status` / `confirmed`) differs from mobile combined copy (`Expected` / `Order status = confirmed`) — choose one content pattern.
- **Gaps**: no results/evidence endpoints in backend; evidence access restricted/missing states only specified as copy; no retry button drawn; no export report control in canonical frames (wireframe `62:183` and journey `76:26` mention export); long result lists/table/pagination unsupported; "Build #841" has no backend source.

### Journey, matrix, handoff, contract review

- **`76:26` QA user journey**: maps the 8-step path (`Project → Workflow → Configure → Validate → Publish → Run → Review → Report`) and branches:
  - Invalid draft: Validate → highlight issues → edit affected node → validate again; publish stays blocked.
  - Waiting approval: pause for designated approver; reason required; Approve continues, Reject stops; record decision before review.
  - Failure: retry a failed read without starting a run; distinguish failed assertion from runner/environment error.
  - Unknown outcome: inspect run details/evidence; never treat unknown as failed or replay automatically.
  - Notes explicit prototype limitation: "Prototype uses sample values. Backend writes, validation, and conditional outcomes are not simulated."
- **`76:30` QA state matrix**: behavioral contract for Projects, Components, Flow builder, Results, Approval, Run detail. Detailed in `states-and-interactions.md`.
- **`76:33` Frontend handoff**: proposed routes, data shapes, UI events, responsive rules, acceptance checks. See `api-reconciliation.md`, `responsive.md`, `states-and-interactions.md`.
- **`76:37` Contract review**: open assumptions list (route paths/deep links, IDs/versioning, required fields/timeout bounds, enums/error payloads, permissions/decision idempotency, run status transport/retry, evidence access/export format) and the statement that referenced Markdown/backend contract were not available. This is the explicit flag that the handoff must be reconciled.

## Legacy `6:*` screen mapping (reference only)

Do **not** implement the legacy visual styling. The frames still expose missing product details:

| Legacy frame | Screen | Useful requirement / conflict |
|---|---|---|
| `6:2` 01 Login (+ dark `6:3396`) | Login split panel with brand statement, email/password, Sign in | **Unsupported by backend**: no login/signup endpoint; CLI `control provision` prints bearer token; "Welcome back" greeting is C07 slop |
| `6:20` 02 Projects (+ dark `6:3414`) | Project cards + workspace member table (Member/Role/Can run/Can approve) | Role model (`Owner/Admin/Member/Viewer`) conflicts with backend `viewer/editor/owner`; no membership invite endpoint; table is not in canonical direction |
| `6:73` 03 Components (+ dark `6:3467`) | Component registry table: Component/Runtime/Version/Digest/Status (Approved/Pending/Revoked), Register version button | Backend registers installed triage manifests (`framework: eino|langgraph`, `digest`), trust toggle by owner (approved boolean); no version/name/runtime fields specified; the design's "Register version" action mismatches body |
| `6:770` 04 Card drop (+ dark `6:3515`) | Flow builder with approved components palette (`＋ Test planner`, `＋ Approval`, `＋ Test runner` with runtime/version) | Palette/components are not in canonical `76:14`; backend publish needs a component UUID; concept differs from reusable QA steps |
| `6:121` 05 Flow builder · Phase 3 (+ dark `6:4164`) | 3-node canvas, top actions Validate/Publish/Run ▸, approved components palette | Adds `Run` action; runtime labels (`go/eino 1.4.0`, `langgraph 0.9.2`, `human gate`) differ from canonical node names; no real drag/drop/connection states |
| `6:1419` 06 Run · sending (+ dark `6:4813`) | Run detail right status `Running`, events timeline (`run.started`, `node.dispatched`), `Reduce motion` toggle, `APPROVED ✓` stage | Backend has events endpoint but no streaming transport/status enum; "envelopes replay recorded execution events" copy exposes fixture concept; `Reduce motion` control not in canonical |
| `6:2060` 07 Run · waiting approval (+ dark `6:5454`) | Run detail status `Waiting for approval`, Approve/Reject buttons, events `approval.requested`; copy "Owner or Admin can decide" | Approval needs approval gate `id`; role copy wrong (no Admin); no reason input on this screen though journey/wireframe require reason; no submitting/error state visuals |
| `6:2701` 08 Run · succeeded (+ dark `6:6099`) | Run detail status `Succeeded`, events `approval.granted`, `run.succeeded` | No canonical run detail; result/test outcomes separate from run status per wireframe |
| `6:3346` 09 States + QA notes (+ dark `6:6740`) | State cards: Empty, Loading, Error, No access, Failed · return to sender, Uncertain · sealed ? | Useful copy: empty "No workflows yet. Create your first draft.", loading "Fetching runs…", error "Could not load runs. Retry", no access "You are not a member of this workspace.", failed node/reason visible, unknown `View details only`/no replay; no backend error code mapping |

Dark duplicates (`6:3396`, `6:3414`, `6:3467`, `6:3515`, `6:4164`, `6:4813`, `6:5454`, `6:6099`, `6:6740`) exist only for the legacy generation. They are not a canonical dark theme.

## Wireframe `62:*` requirements (not visuals)

| Frame | Board | Useful requirements not repeated in `76:*` | Conflict / caution |
|---|---|---|---|
| `62:2` | 01 Projects | "Sidebar 220 px. Content padding 40 px. Cards wrap at narrower widths."; New project dialog; selecting project opens workflow list; show last run time and pass/fail counts; loading placeholders, empty offers Create project, error offers Retry | Wireframe palette; says Workspace / Quality overview; no workspace ID context |
| `62:60` | 02 Components | Three-column cards: Test plan, API test, UI test, Assertion, Approval, Report, each with name/purpose/Configure; "Add to workflow opens workflow picker"; require suite selection / expected values; unavailable components disabled with reason; preserve draft on cancel | Concept differs from backend registered components and legacy registry table; canonical has no Components UI |
| `62:119` | 03 Flow builder | Canvas fills remaining space; component palette 280px; selected node opens property panel; add/drag component, connect output→input, edit parameters; validate flags missing fields/disconnected nodes; publish only when valid; Run uses published version and shows version/link to run | Canonical canvas has no palette/connections; backend graph/publish/run contracts differ; 280px palette not in canonical layout |
| `62:183` | 04 Test results | Summary cards Passed 84 / Failed 3 / Skipped 2 / Duration 4m 18s; results table Test case/Status/Duration/Evidence; select row opens evidence; Export report downloads current run report; show expected/actual/duration/evidence; never label unknown as failed; retry without new run | Backend lacks results/evidence/export endpoints and duration; canonical uses cards not table; "Export report" absent from canonical frames but still in journey text |
| `62:251` | 05 Approval | Full approval screen with failed test reasons, required decision reason textarea ("Add a reason for the decision"), Reject/Approve, decision details (Approver: Project owner), approve→continue / reject→stop; require reason, disable while submitting, show resulting state; only designated approvers see controls; on failure retain reason, allow retry, prevent duplicate decisions | Backend decision lacks reason, approver may be editor/owner not "Project owner" only; no reason field in canonical `76:*` screens; id/pending gate missing |
| `62:298` | 06 Execution states | Failure taxonomy: Passed (assertions met), Test failed (expected mismatch), Environment error (runner could not complete), Unknown (outcome undetermined), Waiting approval, Skipped; "Run status and test outcome are separate fields"; waiting approval links to decision screen; environment error retry when permitted; unknown shows outcome unknown + evidence, avoid auto replay; use text labels, visible focus, announce status changes | Status enums not defined in OpenAPI; "Environment error" vs backend scenario `unavailable` need mapping; no canonical visual frames for these states |

## Content and data notes

- Sample values (`Checkout regression`, `Release gate`, `r-2041`, `Build #841`, `12:05 UTC`, counts `84/3/2`) are placeholders. Do not hardcode them; define formatting for IDs/time zones/durations with product.
- The canonical sidebar footer shows workspace `Release QA` / team `Checkout team`; backend has workspaces and members but no "team" entity and no workspace name rendering specified in UI. Resolve in API reconciliation.
- CTA vocabulary is consistent in canonical frames: sentence-case verb/object buttons; keep it.
- Status/time/evidence text should be rendered from API fields, not inferred from color or position.
