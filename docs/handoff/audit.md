# Design review & audit — Torveth Frontend design

**File:** `Torveth - Frontend design` (`ZRZjQ5WgESaUtThQsqRWCl`), version `2435452663588767546`, last modified `2026-12-21T14:19:04Z`.
**Scope:** all 39 top-level frames across 3 generations plus the non-rendering, hidden/empty spec block `75:2` ("Complete frontend handoff"). Read-only review; no Figma changes were made. Renders were generated for visual comparison; geometry, text styles, fills, strokes, radii and layout properties were extracted from the file JSON.

## Executive summary

The **`76:*` direction is coherent and worth building**, but the file is not a production-ready design system yet:

- There are **three divergent visual systems** (`6:*` legacy light + dark duplicates, `62:*` wireframes, `76:*` canonical). Mixing them would produce an inconsistent UI and broken contrast.
- The file has **zero Figma components, zero component sets, zero styles and zero variables**. Every color/radius/font is a raw value; only the newer `76:*` frames use auto-layout (255 frames with layout mode across the file) and even they contain many hard-coded absolute frames (15 in `76:*`).
- Core interaction states (loading, empty, error, disabled, focus, restricted evidence) exist only as **prose in state strips/matrix**, not as visual components.
- The Figma handoff frame explicitly marks its routes/data/events as **PROPOSED** and says the referenced Markdown/backend contract was not available. The real backend contract in `docs/control.openapi.yaml` differs materially (see `api-reconciliation.md`).
- Color contrast in the canonical `76:*` frames **passes for documented text/surface pairs** (`#4c6457` on cream 5.71:1, `#254337` on `#a8c9a3` 5.96:1, `#822e32` on `#f8e4e0` 7.19:1, etc.). The risk is token misuse: several colors in the palette fail badly if paired with the wrong surface (see Accessibility). Legacy/wireframe palettes contain additional low-contrast pairs.

## Findings

Severity: **P0** blocks implementation or would ship wrong behavior/data; **P1** blocks design-system/code handoff or accessibility; **P2** quality/consistency; **P3** polish.

| ID | Severity | Finding | Evidence | Recommendation |
|---|---|---|---|---|
| F01 | P0 | Routes/data/events in handoff are not backed by the real backend contract | `76:33`, `76:37` explicitly say PROPOSED + contract unavailable; compare `docs/control.openapi.yaml`/`docs/control.md` | Reconcile before wiring (see `api-reconciliation.md`); add/adjust API or proposal; don't invent endpoints |
| F02 | P0 | Legacy login screen has no backend auth flow | `6:2` / `6:3396` show email + password + "Sign in"; `docs/control.md` says no public signup, operator `control provision` prints a bearer token; no login endpoint in OpenAPI | Decide token-handoff UX (out-of-band token entry/environment/BFF); replace or remove login screen; confirm `/v1/me` usage |
| F03 | P0 | Role and permission model conflicts | Legacy/wireframe mention `Owner`, `Admin`, `Member`, `Viewer`; `6:2060` says "Owner or Admin can decide"; backend has `viewer`/`editor`/`owner` (no Admin) and only owners manage membership/trust; editors also create/run/decide | Align UI roles/capabilities to backend `viewer`/`editor`/`owner`; ask how members get provisioned (no invite endpoint; actor UUID only) |
| F04 | P0 | Missing backend surfaces for results, evidence and report export | `76:20`/`76:24` evidence drawer + `Open evidence`; `76:33` `report.export`, `/runs/:id/results`; wireframes `62:183` Export report; OpenAPI has no results/evidence/export endpoints | Add API endpoints + response schemas or descope those actions; confirm evidence access/permissions, format and retention |
| F05 | P0 | Decision flow conflicts with API | Design requires a reason (journey `76:26`, wireframes `62:251`), shows "Decision recorded with reason and actor" (`76:30`), Approve/Reject in `6:2060`; backend `POST .../decisions` accepts only `{id (approval gate), action: approve|reject}` | Add `reason` to API and define actor/decidedAt fields, or drop reason requirement; define how UI obtains the pending approval `id` and idempotent retry |
| F06 | P0 | Publish requires an approved component UUID, but design has no component selector | Backend `publish` body `{revision, component}` (UUID, approved); `76:14` has only Validate/Publish buttons; legacy `6:121` lists "Approved components" palette but not a publish selection step | Design the publish dialog/flow (choose approved component) or decide server picks one; surface trust/revoked errors |
| F07 | P0 | Run start contract missing from design | Backend requires `Idempotency-Key` header and `{version: UUID, scenario: healthy|unavailable}`; design shows a published version label `v2` and a generic `run.start`; no scenario or idempotency UX | Confirm production semantics for `scenario` (local dev fixture vs real UI), generate idempotency key per intent, handle identical replay/409, show pinned UUID version |
| F08 | P0 | Draft/version model mismatch | Design uses `draftVersion` / `publishedVersion` (strings like `Draft v3 · Published v2`, `PUBLISHED · V2`); backend uses integer `revision` for optimistic draft updates and UUID published version IDs from `/versions`; no GET single draft path in OpenAPI | Define response DTOs, decide display version numbering, add single-draft GET or use list, design conflict/revision UX |
| F09 | P0 | Project description is shown in create form but backend Project only takes name | `76:2` dialog has optional Description; backend `POST .../projects` body `{name}`; OpenAPI has no Project schema properties | Add `description` field to API/schema or remove from UI |
| F10 | P0 | No global Workflows or Runs list endpoints; sidebar exposes those destinations | Canonical sidebar (`76:2`, etc.) shows Projects / Components / Workflows / Runs; OpenAPI lists workflows/runs only under a project (`/projects/{project}/...`). Handoff routes omit `/workflows` and `/runs` list routes | Add workspace-wide list endpoints or make sidebar items project-scoped; reconcile proposed route list with sidebar IA |
| F11 | P0 | Components page content doesn't match backend registry semantics | Legacy `6:73` registry: Test planner/runner/report writer/Legacy crawler, runtime, version, digest, Approved/Pending/Revoked; wireframe `62:60` reusable QA steps (Test plan, API test, UI test, Assertion, Approval, Report) with Configure; backend `POST /components` registers installed `{framework: eino|langgraph, digest}` manifest, trust toggled by owner boolean, no configuration fields | Decide which concept the page represents; map columns/actions to real response schema; remove unsupported configuration actions unless graph schema supports them |
| F12 | P1 | Three divergent visual generations; legacy/dark/wireframe conflict with canonical | Legacy light `6:*` cream sidebar `#fffaef`, text `#254337`/`#53695b`, IBM Plex Mono; legacy dark `6:*` `#14241e`/`#1d342b`/`#a9b8af`; wireframe `62:*` third palette; canonical `76:*` forest sidebar `#254337`, cream canvas `#f7f1e3`, Inter only | Implement only `76:*`; archive/mark legacy frames deprecated; keep wireframes as requirements, not visuals |
| F13 | P1 | No design system primitives (components/variables/styles) | File JSON: `components: {}`, `styles: {}`, no variable collections; only 13 representative mappings created `figma-only` | Build a real Figma component/variable library or adopt code-first design system; update mappings after real components exist |
| F14 | P1 | Dark mode is only legacy frames; canonical has none | Dark duplicates exist only for `6:*`; no `76:*` dark frame or variables | Confirm whether dark mode is required; if yes, design it from canonical tokens; don't port old palette |
| F15 | P1 | Missing designed states beyond four flows + matrix | State strips exist only for create project, create workflow, node settings, test evidence (`76:6/12/18/24`) and prose matrix (`76:30`). No full-screen loading/empty/error for Projects, Components, Workflows list, Results, Approval, Run detail; no empty/error/skeleton components; no hover/focus/disabled; no dropdown/tooltip/toast/focus ring | Build state kit from matrix copy; design loading/error/empty and controls before implementation; use `states-and-interactions.md` as temporary behavior contract |
| F16 | P1 | Responsive coverage is incomplete | Only 3 responsive frames: `76:39` create workflow @390, `76:42` node settings @768, `76:45` evidence @390. No mobile Projects/Components/Flow canvas/Results/Approval/Run detail; no 768 Projects/Results; compact nav contains only a prototype "QA journey" pill, not real navigation | Design remaining responsive states; define real mobile nav; verify table/canvas behavior per responsive rules |
| F17 | P1 | Accessibility: missing focus/hover/disabled styling and focus ring | No focus states in Figma; only prose in `76:30`/`76:33`; zero icon library; tiny 11–12px labels used widely | Add visible focus tokens/styles (proposed 2px `#254337`), 44px touch target normalization, keyboard/focus behavior; keep 11–12px for eyebrows only; test contrast and screen reader announcements |
| F18 | P1 | Color token misuse risks / contrast traps | Canonical actual usage passes, but pair checks fail for: `#a8c9a3` on canvas 1.61:1 / on surface 1.77:1; `#ffffff` on `#a8c9a3` 1.82:1; legacy dark muted `#a9b8af` on canvas 1.83:1 / surface 2.02:1; legacy warning `#94661c` on canvas 4.46:1 (just under 4.5). `#94661c` on `#fffaef` passes 4.83:1; `#1f3a2f` on dark `#14241e`/`#1d342b` fails 1.31/1.08 if selected fill is removed | Encode allowed color pairs; forbid `#a8c9a3` as text on light, forbid legacy tokens in canonical components; review disabled/muted states with real pairs |
| F19 | P1 | Handoff routes/data shapes conflict with backend IDs/workspace scoping | `76:33`: `/projects`, `/projects/:projectId/workflows`, `/components`, `/workflows/:id`, `/runs/:id`, `/runs/:id/results`; backend base `/v1/workspaces/{workspace}/...`, UUID IDs; no `/runs/:id/results`; no login endpoint | Adopt workspace-scoped routes or BFF; see API reconciliation |
| F20 | P2 | Excessive typography scale and near-duplicates | 17 distinct sizes in `76:*`: 11,12,13,14,15,16,18,19,20,21,22,24,25,27,28,32,42; 27/28 and 21/22/24/25 are near-duplicates; legacy adds 48px and IBM Plex Mono | Consolidate role tokens before coding; keep 4 visible roles per area |
| F21 | P2 | Off-scale spacing and inconsistent radii | Gaps/paddings include 6,7,9,10,11,13,14,15,17,18,19,22px; radii include 6,7,8,9,10,12,14,16 (legacy 2,5,18) | Normalize to 4px scale and radius tokens unless matching measured layout constraints |
| F22 | P2 | Workflow card width inconsistency | Project cards are 350px wide at x=260/648/1016; workflow card `76:137` is 450px at x=260; inspect `76:8` alignment | Confirm workflow card grid/column intent; don't blindly copy 450px mixed with 350px cards |
| F23 | P2 | Heavy eyebrow/kicker labels (C01) and middle-dot metadata strings (C08) | e.g. `WORKSPACE / QA PROJECTS`, `NEW QA PROJECT`, `PROJECTS / CHECKOUT REGRESSION`, `NEW QA WORKFLOW`, `SELECTED NODE · API TEST`, `01 · VALIDATION`, `01 · TRIGGER`; `84 passed · 3 failed`, `Draft v3 · Published v2`, `Duration 0.8s · View response`, `12:05 UTC · Checkout API · POST /orders` | Reduce stacked eyebrow labels to one per surface; replace dense dot strings with spacing/labeled metadata where meaning matters |
| F24 | P2 | Legacy "Welcome back" greeting (C07) and generic/marketing copy | `6:2` "Welcome back"; legacy "Quality Lab / Workspace · projects and members"; wireframes "Reusable QA steps" | Do not carry into canonical; use direct task language and sentence case |
| F25 | P2 | Dead space / incomplete layouts | Login right/bottom empty (`6:2`), dialog frames contain large empty surrounding area in exports (`76:2` dialog sits in a 1440 board view), evidence drawer bottom empty, state matrix wide empty cells, flow builder legacy palette sparse. Note some whitespace is intentional surrounding context of modal frames; exported standalone screen specs should crop/mark overlay context | Define screen-level responsive layouts rather than framing every flow at 1440×900; ensure empty regions are intentional |
| F26 | P2 | Prototype links/copy admit unimplemented specs | `76:14`: "Validate and Publish are specifications in this prototype."; `76:20`: "Open evidence is a specification."; `76:33`: "Backend writes, validation, and conditional outcomes are not simulated." | Replace prototype disclaimers with real states/errors in implementation; don't treat prototype sample values (Checkout regression, r-2041, v2) as data contract |
| F27 | P2 | Icon/glyph handling is inconsistent | Legacy uses vector logo/envelope; mock text uses `▾`, `→`, `＋`, `✓`, `○`, `·` as text glyphs; no icon system | Choose icon library or text-only controls; provide accessible names and avoid raw glyph icons |
| F28 | P2 | Status/color-only risks in legacy/wireframe; unknown outcome semantics need explicit design | Wireframes/legacy mostly include labels, but several statuses appear only as colored text (e.g. `Pending`, `Approved`, `Revoked`); unknown/failure explanation exists only in wireframe `62:298` and matrix prose | Enforce text labels; implement explicit status enum and unknown state; never auto-replay unknown |
| F29 | P2 | Typography/control sizes & touch targets | 11px micro labels; 41px mobile buttons (`76:39` Create 72×41, `76:45` Open evidence 128×41); 42px nav rows; input heights 44 desktop / 46 mobile | Keep 11px for non-essential eyebrows only; normalize interactive targets to ≥44×44px mobile |
| F30 | P3 | Prototype sample data uses dates/times/IDs without format contract | `r-2041`, `12:05 UTC`, `Build #841`, `Checkout regression`, `v2`, "Release QA / Checkout team" | Define ID formatting, timezone/format, workspace/team naming; source from real API; don't hardcode sample values |
| F31 | P3 | Hidden non-rendering `SPEC_BLOCK` top-level node | `75:2` "Complete frontend handoff" is an empty/hidden `SPEC_BLOCK` (31 nodes, no text) | Clean up file or populate it; not relevant to screens |

## Positive findings

- Canonical `76:*` frames share one palette and one typeface; card radius, border, status colors and spacing rhythm are visually consistent across the four flows.
- The state matrix (`76:30`) and four interaction state strips (`76:6/12/18/24`) provide unusually clear copy for required feedback, retention, duplicate prevention and focus restoration.
- Text labels accompany status colors; error/warning/success states are distinguishable without color alone in the canonical matrix (`Use text labels with color`).
- `76:33` explicitly lists acceptance checks, including retry-not-starting-run, pinned versions, unknown distinct from failed, report run/version match, 1440/768/390 verification.
- The handoff frame itself flags that proposals were not validated against backend/Markdown; this review honors that warning rather than hiding it.
- The canonical frames use auto-layout for many groups (255 frames with layout mode), unlike the 6256 legacy frames with no layout mode, so the newer set is easier to evolve.

## Detailed comparisons

### 1. Palette and type by generation

| Role | Legacy light `6:*` | Legacy dark `6:*` | Canonical `76:*` | Wireframe `62:*` |
|---|---|---|---|---|
| App background | `#f7f1e3` | `#14241e` | `#f7f1e3` | `#f5f5f2` |
| Sidebar | `#fffaef` + `#ddd6c4` border | `#1d342b` | `#254337` | `#27352e` (inferred) |
| Card surface | `#fffaef` | `#1d342b` | `#fffcf5` | `#ffffff` |
| Border | `#ddd6c4` | `#33503f` | `#d7ddcf` | `#d4d8d2` |
| Primary text | `#254337` | `#f7f1e3` | `#23392f` / `#254337` | `#27352e` |
| Muted text | `#53695b` | `#a9b8af` | `#4c6457` | `#526059` |
| Accent/selected | `#a8c9a3` | `#a8c9a3` | `#a8c9a3` | `#d8e7d6` / `#355544` |
| Primary action | `#254337` | `#f7f1e3` | `#254337` | `#355544` |
| Error | `#a8452f` | `#e79078` | `#f8e4e0` / `#822e32` | conflict not specified |
| Warning | `#94661c` | `#e5b76a` | `#f4e8ca` / `#694d13` | — |
| Typeface | Inter + IBM Plex Mono | Inter + IBM Plex Mono | Inter only | Inter (wireframe) |
| Frame model | fixed 1440×900, no auto-layout | duplicate dark fixed frames | mixed layout, 15 raw frames, mostly auto-layout | 1864×1000 board + spec |

### 2. Contrast audit details

Measured pair ratios (sRGB WCAG formula):

**Passing canonical pairs:** `#fffcf5` on `#254337` 10.58; `#a8c9a3` on `#254337` 5.96; `#254337` on `#a8c9a3` 5.96; `#254337` on `#e7efdf` 9.20; `#23392f` on `#f7f1e3` 10.98; `#23392f` on `#fffcf5` 12.07; `#23392f` on `#e7efdf` 10.49; `#4c6457` on `#f7f1e3` 5.71; `#4c6457` on `#fffcf5` 6.27; `#4c6457` on `#e7efdf` 5.45; `#4c6457` on `#f4f5ec` 5.85; `#4c6457` on `#f8e4e0` 5.25; `#822e32` on `#f8e4e0` 7.19; `#694d13` on `#f4e8ca` 6.45; `#254337` on `#f4e8ca` 8.90.

**Pairings that fail or are close (do not use as text/background without change):** `#a8c9a3` on `#f7f1e3` 1.61; `#a8c9a3` on `#fffcf5` 1.77; `#ffffff` on `#a8c9a3` 1.82; `#a9b8af` on `#f7f1e3` 1.83; `#a9b8af` on `#fffcf5` 2.02; `#94661c` on `#f7f1e3` 4.46 (below 4.5 for normal text); `#94661c` on `#f4e8ca` 4.13; `#1f3a2f` on `#14241e` 1.31 / on `#1d342b` 1.08 (selected legacy text only works because a sage fill sits behind it).

Rendered/composited canonical usage was spot-checked: text sits on its intended backgrounds (e.g., sage sidebar accents sit on forest, not cream) and passes. The risk is token misuse during implementation, especially `#a8c9a3` and legacy muted tokens on light surfaces.

### 3. Systematic slop/craft issues

- **C01 heavy eyebrow stack**: Section kickers above titles repeated across surfaces (`TORVETH / QA HANDOFF / 11`, `WORKSPACE / QA PROJECTS`, `NEW QA PROJECT`, `01 / PROPOSED`, `01 · VALIDATION`, `01 · TRIGGER`). Keep one structural label per surface, preferably not above an already clear title.
- **C08 middle-dot metadata**: dense strings like `84 passed · 3 failed`, `Duration 0.8s · View response`, `Draft v3 · Published v2`, `12:05 UTC · Checkout API · POST /orders`, `RUN R-2041 / RESULT DETAILS`. Split into labeled fields or layout-separated metadata; keep a separator only for genuinely compact timestamps if necessary.
- **C07 greeting**: legacy login "Welcome back"; do not reintroduce generic pleasantries in an operate-mode tool.
- **Sample/prototype copy**: `Build #841`, `Checkout regression`, `r-2041`, `Release gate v2`, `Approver: Project owner`, "Open evidence is a specification." These are placeholders; implement real states and real API data.
- **Redundant subtitles**: some page subtitles explain the obvious (`Track regression coverage and recent runs.`) — acceptable as one-line page context, but avoid adding helper copy under every card/field; `* Required` is useful and consistent.
- **Inconsistent terminology**: legacy "Quality Lab", "Component registry", "Test planner" vs canonical "Quality workspace", "QA components" vs backend "components" registered frame (framework/digest) and "Triage" nodes. Settle a glossary with backend.

### 4. Design-system gaps by surface

| Surface | Ready frames | Missing visual states | Notes |
|---|---|---|---|
| Projects | `76:2` background (behind dialog) | Loading/empty/error/ready cards, hover/selected, member table from legacy | Matrix defines loading project cards, "No projects. Offer Create project.", load failure retry, cards + recent runs |
| Components | Legacy `6:73`, wireframe `62:60` only | Canonical visual page, loading/empty/error/ready, configuration actions | Backend/UI concept unresolved |
| Workflows list | `76:8` background (single card behind dialog) | Canonical list, loading/empty/error, draft/published badges, actions | Backend lists drafts only per project |
| Flow builder | `76:14` + `76:42`, legacy `6:121/6:770` | Empty "No nodes. Offer Add first node.", invalid issue list + highlight, load failure without losing edits, connections/palette, publish/validate dialogs | Backend graph schema loose; node config fields not in OpenAPI |
| Node settings | `76:14/18/42` | Dirty state, validation error visuals, focus/select states, drawer close/scrim behavior | Acceptance requires revalidate before publish |
| Run detail | Legacy `6:1419/2060/2701` only | Canonical page, loading/no events/unknown outcome, streaming/polling indicator, cancel action | Backend events endpoint separate; no status enum |
| Approval | Legacy `6:2060` action buttons; wireframe `62:251` full screen | Decision reason input, submitting state, submit error + reconcile, no-decision-required state, recorded state with actor/reason | Backend decision body lacks reason; approval gate ID needed |
| Results | `76:20` background list | Loading rows, empty with run status, load failure retry (no new run), table/card responsiveness, pagination/long lists | Backend results endpoint absent |
| Evidence | `76:20/24/45` | Missing/restricted source reason, loading/keep context, success with metadata, error retry only, focus restore | Evidence endpoint absent |
| Taxonomy/board frames | `76:26/30/33/37` | Not app screens | Use as behavior/spec source; don't implement board chrome as product |

### 5. Responsive audit summary

Handoff rules (`76:33`) are concise and mostly reflected in the three responsive frames: desktop 220px sidebar, 40px padding, 320px inspector; tablet compact nav, 24px padding, inspector drawer; mobile 16px padding, stacked fields, full-width evidence sheet; modal 480px preferred. Gaps: real compact navigation, missing mobile/tablet screens for most surfaces, 41px mobile buttons under the 44px touch target proposal, 27px tablet sheet title vs 28px desktop evidence title, and workflow card width inconsistency. See `responsive.md` for measurements.

### 6. Backend/contract audit summary

See `api-reconciliation.md` for the complete table. Highest-risk mismatches: auth/login absent; workspace path prefix/UUID paths; roles (no Admin); project description unsupported; no single-draft GET; publish component UUID; run start requires version UUID + scenario + idempotency key; decision requires gate `id` and lacks reason; no results/evidence/report/global run list endpoints; error response is `{error, request_id}`; field validation/status/event shapes unspecified.
