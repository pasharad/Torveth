---
name: Torveth
mode: operate
description: "QA regression workspace for creating projects, composing workflows, reviewing test evidence and approving runs. Calm, quiet, evidence-led."
# figma-suite:generated tokens (rewritten by `sync`; do not hand-edit)
colors:
  canvas: "#f7f1e3"
  navigation: "#254337"
  surface: "#fffcf5"
  surface-muted: "#f4f5ec"
  surface-subtle: "#e7efdf"
  border: "#d7ddcf"
  text-primary: "#23392f"
  text-heading: "#254337"
  text-muted: "#4c6457"
  on-action: "#fffcf5"
  on-navigation: "#fffcf5"
  navigation-accent: "#a8c9a3"
  action-primary: "#254337"
  selected: "#a8c9a3"
  on-selected: "#254337"
  success-surface: "#a8c9a3"
  success-text: "#254337"
  success-subtle: "#e7efdf"
  error-surface: "#f8e4e0"
  error-text: "#822e32"
  warning-surface: "#f4e8ca"
  warning-text: "#694d13"
  neutral-surface: "#f4f5ec"
  neutral-text: "#4c6457"
  scrim: "rgba(37, 67, 55, 0.26)"
  focus-ring: "#254337"
typography:
  display: { fontFamily: Inter, fontSize: 42px, fontWeight: 700, lineHeight: 56px }
  page-title: { fontFamily: Inter, fontSize: 32px, fontWeight: 700, lineHeight: 43px }
  panel-title: { fontFamily: Inter, fontSize: 28px, fontWeight: 700, lineHeight: 37px }
  mobile-title: { fontFamily: Inter, fontSize: 27px, fontWeight: 700, lineHeight: 36px }
  section-title: { fontFamily: Inter, fontSize: 24px, fontWeight: 700, lineHeight: 32px }
  brand: { fontFamily: Inter, fontSize: 22px, fontWeight: 700, lineHeight: 30px }
  brand-compact: { fontFamily: Inter, fontSize: 18px, fontWeight: 700, lineHeight: 24px }
  subsection-title: { fontFamily: Inter, fontSize: 20px, fontWeight: 700, lineHeight: 27px }
  card-title: { fontFamily: Inter, fontSize: 19px, fontWeight: 700, lineHeight: 26px }
  subheading: { fontFamily: Inter, fontSize: 16px, fontWeight: 700, lineHeight: 22px }
  body: { fontFamily: Inter, fontSize: 15px, fontWeight: 400, lineHeight: 20px }
  body-strong: { fontFamily: Inter, fontSize: 15px, fontWeight: 600, lineHeight: 20px }
  nav: { fontFamily: Inter, fontSize: 15px, fontWeight: 500, lineHeight: 20px }
  nav-active: { fontFamily: Inter, fontSize: 15px, fontWeight: 700, lineHeight: 20px }
  body-sm: { fontFamily: Inter, fontSize: 14px, fontWeight: 400, lineHeight: 19px }
  body-sm-strong: { fontFamily: Inter, fontSize: 14px, fontWeight: 600, lineHeight: 19px }
  label: { fontFamily: Inter, fontSize: 13px, fontWeight: 500, lineHeight: 18px }
  caption: { fontFamily: Inter, fontSize: 13px, fontWeight: 400, lineHeight: 18px }
  overline: { fontFamily: Inter, fontSize: 12px, fontWeight: 700, lineHeight: 16px }
  micro: { fontFamily: Inter, fontSize: 11px, fontWeight: 700, lineHeight: 15px }
rounded:
  pill: 6px
  control: 8px
  button: 9px
  callout: 10px
  card: 12px
  panel: 14px
  dialog: 16px
spacing:
  space-1: 4px
  space-2: 8px
  space-3: 12px
  space-4: 16px
  space-5: 20px
  space-6: 24px
  space-8: 32px
  space-10: 40px
# /figma-suite:generated
components:
  sidebar-navigation:
    use: "Primary workspace navigation on desktop at 1200px and wider; the dark forest rail carries the wordmark, workspace label, four destinations and team footer."
    icon: none
    backgroundColor: "{colors.navigation}"
    textColor: "{colors.on-navigation}"
    rounded: "{rounded.control}"
  compact-navigation:
    use: "Tablet and mobile top bar under 1200px. The QA journey pill in the mock is a prototype link and must be replaced by a real menu or clear navigation."
    icon: none
    backgroundColor: "{colors.navigation}"
    textColor: "{colors.on-navigation}"
  button:
    use: "One primary action per surface; secondary actions use the surface fill with a 1px border. Never place an icon in a button until an icon direction is chosen."
    icon: none
    backgroundColor: "{colors.action-primary}"
    textColor: "{colors.on-action}"
    rounded: "{rounded.button}"
  dialog:
    use: "Create project and create workflow flows. Width 480px on desktop, clamped to the viewport and sheet-like on mobile; scrim is 26% forest."
    icon: none
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-heading}"
    rounded: "{rounded.dialog}"
  form-field:
    use: "Label above a 44px input with required marker in the label. Show validation beside the field and keep changes on failure."
    icon: none
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.control}"
  project-card:
    use: "A project destination showing category eyebrow, project name and latest pass/fail summary. Clicking opens the project workflow list."
    icon: none
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-heading}"
    rounded: "{rounded.card}"
  workflow-card:
    use: "A workflow destination showing publication status/version eyebrow, name and last-run summary. Clicking opens the draft builder."
    icon: none
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-heading}"
    rounded: "{rounded.card}"
  workflow-canvas:
    use: "Flow builder surface containing node cards and their flow caption. Keep canvas scrolling local; validation errors focus affected nodes."
    icon: none
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-heading}"
    rounded: "{rounded.panel}"
  node-card:
    use: "A workflow node showing step eyebrow, node name and configuration summary. Selected and error variants still need visual design."
    icon: none
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-heading}"
    rounded: "{rounded.card}"
  node-inspector:
    use: "Right-side settings panel on desktop for the selected node; opens as a drawer at tablet and below. Apply updates the draft; Discard restores saved settings."
    icon: none
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.control}"
  status-pill:
    use: "Compact status label that always pairs color with text. Success uses sage text; error uses the error surface/text pair; warning uses the warning pair; neutral uses muted fill."
    icon: none
    backgroundColor: "{colors.success-surface}"
    textColor: "{colors.success-text}"
    rounded: "{rounded.pill}"
  test-result-row:
    use: "A selectable test result showing outcome eyebrow, test name and duration/evidence affordance. Never collapse or hide the test name and status while scrolling."
    icon: none
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-heading}"
    rounded: "{rounded.card}"
  evidence-drawer:
    use: "Result detail surface with expected vs actual comparison and evidence metadata. Desktop is 560px wide; mobile is a full-width sheet. Retry evidence without starting a new run."
    icon: none
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.callout}"
---

## Overview

Torveth is a QA work tool for teams running regression and smoke suites. The canonical design direction is the newer `76:*` frame set: a warm cream canvas (`#f7f1e3`), a deep-green 220px navigation rail (`#254337`), quiet surface panels (`#fffcf5`), and sage (`#a8c9a3`) reserved for selection, positive status and evidence/expected fills. Mode is `operate`: repeated daily use, clear state feedback, no marketing flourishes.

Personality: **calm, precise, evidence-led**. The UI should feel closer to a laboratory notebook than a dashboard: show the test name, outcome, evidence and run version before decoration.

The file also contains a legacy `6:*` visual generation (including dark duplicates) and a third wireframe palette (`62:*`). They are intentionally **not** part of these tokens. See `docs/handoff/audit.md` and `docs/handoff/screens.md` for the divergence record.

## Colors

Use semantic tokens, not raw hex.

- **Canvas**: `colors.canvas` `#f7f1e3` is the application background.
- **Navigation**: `colors.navigation` `#254337` is the left rail and primary action fill. `colors.on-navigation` `#fffcf5` passes 10.58:1; `colors.navigation-accent` `#a8c9a3` is reserved for the workspace label/team label on dark (`5.96:1`).
- **Surfaces**: `colors.surface` `#fffcf5` for cards, dialogs, inputs and drawers. `colors.border` `#d7ddcf` is a 1px divider/input border. `colors.surface-subtle` `#e7efdf` is the secondary sage tint.
- **Text**: `colors.text-primary` `#23392f` for body/input text; `colors.text-heading` `#254337` for headings/card titles; `colors.text-muted` `#4c6457` for metadata and helpers. On cream, muted is `5.71:1`; on surface, `6.27:1`.
- **Selection**: `colors.selected` `#a8c9a3` with `colors.on-selected` `#254337` (`5.96:1`). Never use `#a8c9a3` as text on light canvas or surface (`1.61–1.77:1`); that pair is a documented accessibility trap.
- **Status**: pair surface and text tokens and always include a text label. Success `#a8c9a3`/`#254337` (`5.96:1`), success-subtle `#e7efdf`/`#254337` (`9.2:1`), error `#f8e4e0`/`#822e32` (`7.19:1`), warning `#f4e8ca`/`#694d13` (`6.45:1`), neutral `#f4f5ec`/`#4c6457` (`5.85:1`).
- The legacy light palette (`#fffaef`, `#ddd6c4`, `#53695b`, `#a8452f`, `#94661c`), legacy dark palette (`#14241e`, `#1d342b`, `#33503f`, `#a9b8af`) and wireframe palette (`#27352e`, `#355544`, `#d8e7d6`, ...) must not leak into new components.

## Typography

**Inter only** in canonical frames. Use the role tokens in the front matter; do not paste arbitrary pixel sizes from legacy screens. Legacy `6:*` uses IBM Plex Mono for versions/digests/events and larger display sizes; that is not canonical.

- Desktop page title `typography.page-title` 32/43 700; compact/tablet sheets use `typography.mobile-title` 27/36 700; evidence drawer uses `typography.panel-title` 28/37 700; node inspector uses 25px (flagged as a consolidation candidate; use `typography.mobile-title` or add a token before diverging).
- Card titles `typography.card-title` 19/26 700; section heading `typography.subsection-title` 20/27 700; body `typography.body` 15/20 400; field labels/buttons `typography.body-sm-strong` 14/19 600; metadata `typography.caption` 13/18 400.
- Eyebrows/status pills use `typography.overline` 12/16 700 (uppercase). `typography.micro` 11/15 700 is legal only for the sidebar workspace label/board micro-labels, not body copy.
- Keep at most 4 type roles visible in a single content area (title, card/section title, body/helper, eyebrow). Long-form mixed 11–15px size runs in the mocks should be normalized.
- The source frames use 17 distinct sizes (42, 32, 28, 27, 25, 24, 22, 21, 20, 19, 18, 16, 15, 14, 13, 12, 11); consolidate near-duplicates (e.g., 27/28, 21/22/24/25) when the frontend design system is formalized.

## Layout

- **Desktop ≥1200px**: 220px dark sidebar, 40px content padding (main content starts at x=260 in a 1440 frame), 320px right node inspector, 560px result evidence drawer, 480px preferred dialog width, 26% `#254337` dialog scrim. Main page header: 12px overline breadcrumb at y=40, 32px title at y=74, helper at y=135.
- **Tablet 768–1199px**: 66px compact top navigation, 24px padding, node settings opens as a 360px right drawer (768 frame keeps a 350px workflow context behind it).
- **Mobile <768px**: 66px compact top bar, 16px padding, stacked fields, create workflow sheet 358px wide inside a 390 viewport, full-width evidence sheet below the bar. Normalize measured 41px mobile primary buttons to at least 44px touch targets.
- Spacing scale: base 4px (`space-1` 4, `space-2` 8, `space-3` 12, `space-4` 16, `space-5` 20, `space-6` 24, `space-8` 32, `space-10` 40). Source frames include off-scale gaps (6, 7, 9, 10, 11, 13, 14, 15, 17, 18, 19, 22px); normalize them unless matching the measured layout tokens.
- Preserve local scrolling only: results table/card list and workflow canvas scroll inside their pane; keep test name and status visible while scrolling. Do not let the whole page scroll horizontally on mobile.
- Card rhythm: project cards are 350×117 and sit at relative x=260, 628, 996 (18px gutters) in a 3-up row at 1440; workflow card is 450×117 at x=260. Inner text starts 20px from the card left and is 312px wide for project cards, so use ~20px horizontal padding (confirm in implementation). Dialog padding is 24px.

## Elevation

Flat. The canonical file contains **no shadows, no blur and no gradients**. Separate planes with surface color + 1px `colors.border`. Dialogs are the only overlay plane shown and use the 26% dark-green scrim; drawers/inspectors sit above the canvas via surface contrast and border, not shadow. Focus rings and hover states are not drawn and must be added as accessible states (see Accessibility).

## Shapes

- `rounded.pill` 6px: status pills, state labels.
- `rounded.control` 8px: inputs, nav items, compact/mobile action buttons, tablet node list.
- `rounded.button` 9px: desktop buttons/actions.
- `rounded.callout` 10px: evidence metadata block.
- `rounded.card` 12px: project, workflow, node, test result and comparison cards.
- `rounded.panel` 14px: workflow canvas, sheets, state matrix container.
- `rounded.dialog` 16px: desktop dialog.
- The legacy 2/5/18px radii and the single 7px tablet node radius are not canonical tokens.

## Components

Usage policy is in the front matter `components:` map; anchors are in `.figma-suite/component-contracts.generated.md` and `.figma-suite/component-mappings/`.

- **Navigation**: desktop `sidebar-navigation` (220px, all labels visible, no icons in canonical design). Active item fills sage with dark text; inactive items use off-white text on forest. Compact `compact-navigation` exists only in responsive mocks; the "QA journey" pill is a prototype link, not product navigation. A real mobile menu is missing and must be designed.
- **Buttons**: primary = forest fill + off-white text; secondary = surface fill + 1px border + forest text. One primary action per dialog/panel (Create, Apply). Disable while pending and keep the action label visible or replace with progress text per state copy. No icons until an icon system is approved.
- **Forms**: label 14/19 600 above 44–46px input; required marker `*` in the label plus a `* Required` helper at the top of the form. Placeholder/value use 15/20. Retain input after recoverable errors; show inline errors and a top-level error message where the state specs call for it.
- **Cards**: flat `colors.surface` + 1px `colors.border` + `rounded.card`. Cards are destinations, not generic wrappers. Do not nest cards except evidence comparison/metadata blocks inside the evidence drawer.
- **Status pills**: 28px high, 12/700, include a text label. Do not use icons to encode status; status is text + color.
- **Dialogs/sheets**: 480px desktop dialog, 24px padding, title/description/actions order. Mobile sheet 358px wide inside a 390 viewport with 16px outer margins. Actions at the bottom with Cancel left and primary right. Focus trap and focus restoration are required even though not drawn.
- **Workflow canvas/node cards**: static canvas is 820×241; node cards 235×117 on desktop, 318×44 rows on tablet. Canvas is missing pan/zoom/connection/drag states—treat those as undefined behavior, not implied.
- **Inspector/drawer**: 320px desktop right panel with four required fields (Node name, Test suite, Environment, Timeout seconds), validation pill and Discard/Apply actions. At 768px the drawer is 360px and content is padded 25px from the drawer edge.
- **Evidence drawer**: 560px desktop / full-width mobile sheet. Show selected test title, status pill (`Failed · assertion mismatch`), expected vs actual comparison, evidence title + summary + metadata and Close/Open evidence actions. Disable Open evidence when source missing/restricted and explain why.
- **Missing components to build from state specs**: skeleton/loading rows, empty-state block, inline error/retry banner, toast/live announcement region, select/dropdown, tooltip, focus ring, spinner/progress indicator, responsive menu, pagination/list container. Do not pretend the Figma file defines them visually.

## Icons

No icon library or vector icon set is defined for the canonical `76:*` set. Legacy logo/envelope vectors exist only in `6:*` and must not be copied as a UI icon system. The characters `▾`, `→`, `＋`, `✓`, `○`, `·` in mock copy are **text glyphs**, not approved icons. Use text labels or add a licensed icon set and document icon-only control labels with accessible names.

## Motion

Motion is approved (M5) for a calm, evidence-led feel: Studio should feel alive and modern without delaying or obscuring information. Tokens live in `docs/handoff/tokens.css` (`--motion-*`); keyframes live in `frontend/src/motion.css`.

- Every animation reflects a real state change. Never fake progress, never delay information or controls for effect, and never animate a state that did not change.
- Animate only `transform` and `opacity` with CSS (or SVG for the handover envelope). The envelope moves along a static edge path with `offset-distance`; nothing else animates layout, size, color or stroke.
- Stay smooth with 50 nodes: assembly stagger applies to the first 12 nodes only, at most 6 envelopes run at once, and only cards in RUNNING or WAITING_APPROVAL animate continuously.
- Respect `prefers-reduced-motion: reduce` with a static equivalent: cards appear instantly, no envelopes, halos become static rings, success/failure rely on pill text and border, dialogs/drawers/tabs change instantly.
- State is always readable as text and color; motion is never the only signal.
- No in-app motion toggle; the OS/browser setting is the single control.

| Animation | Trigger | Motion | Duration / easing | Reduced motion |
| --- | --- | --- | --- | --- |
| Card assembly | Flow opened or created in the builder, a run view opens or starts, a node is added in the builder | opacity 0→1, translateY(8px) scale(0.97)→none; 35ms stagger for the first 12 nodes, the rest together | 220ms `--motion-ease-out` | Instant, no stagger |
| Output envelope | Live run graph: a node enters RUNNING or WAITING_APPROVAL with a SUCCEEDED upstream source, once per edge and never on the first snapshot | a small SVG envelope travels along the edge path and fades in and out at the ends; at most 6 at once | 600ms `--motion-ease-in-out` | No envelope |
| Running card | Node state RUNNING, while it persists | sage halo ring breathes: opacity 0.15↔0.45, scale 1↔1.015 | 1.8s `--motion-ease-in-out` infinite | Static 2px ring |
| Waiting for approval | Node state WAITING_APPROVAL with a pending decision | slower warning halo: opacity 0.2↔0.55, scale 1↔1.01; the Approve/Reject row fades and lifts in once | 2.6s infinite; row 220ms | Static warning border; buttons appear instantly |
| Success moment | A node transitions to SUCCEEDED, once | scale 1→1.03→1 with a sage overlay fading opacity 0.35→0 | 360ms `--motion-ease-out` | None; pill text and border only |
| Failure moment | A node transitions to FAILED, once | translateX shake 0→-3px→3px→-2px→0 with an error overlay fading opacity 0.35→0 | 320ms `--motion-ease-in-out` | None; pill text and border only |
| Dialog | Dialog opens or closes | scrim opacity 0→1; panel opacity 0→1, translateY(8px) scale(0.98)→none; exit reverses in 140ms after the action is committed | 180ms in, 140ms out, `--motion-ease-out` | Instant |
| Drawer | Node/evidence drawer opens or closes | slide from the right (from the bottom on mobile) 24px with opacity; exit 140ms | 200ms in, 140ms out, `--motion-ease-out` | Instant |
| View change | Switching a run view tab | new panel opacity 0→1 and translateY(4px)→none | 160ms `--motion-ease-out` | Instant |
| Button press | `:active` on buttons | scale 0.98 | 90ms `--motion-ease-out` | None |

The legacy run header's "Reduce motion" toggle remains a legacy idea and is not built; the browser setting is honored instead.

## Accessibility

- Target **WCAG 2.2 AA**. Text/background pairs in `76:*` were checked with compositing: primary/muted/status pairs pass 4.5:1 for normal text; the forbidden pairs are documented in Colors and must be encoded in lint/review.
- Focus is not drawn anywhere in Figma. Add a visible focus ring (proposed `colors.focus-ring` `#254337`, 2px outline + 2px offset; use `#a8c9a3` on forest surfaces). Never remove browser focus outlines without a replacement.
- Dialogs trap focus, close on Escape and restore focus to the trigger; drawers restore focus to the originating result row. Invalid workflow drafts move focus to the first affected node; errors are announced.
- Every async action exposes loading, success and failure feedback. Announce loading/completion with polite status; errors with alert semantics. Prevent duplicate submissions while pending.
- Keep empty, failed and unknown distinct in text; never label unknown as failed. Retrying a failed results read must not start a new run; no automatic replay of unknown runs.
- Touch targets: measured mobile primary buttons are 41px high and should be normalized to at least 44×44px. Nav items are 42px high; ensure comfortable clickable row height.
- Do not use color alone for status; the state matrix requires text labels with color. Do not rely on 11–12px uppercase copy for essential instructions; keep body copy at 14–15px.

## Voice and content

Sentence case for headings, buttons, labels, empty and error copy: "New project", "Create project", "Track regression coverage and recent runs.", "Project name is required." Uppercase is reserved for structural eyebrows/labels (e.g., `WORKSPACE / QA PROJECTS`, `NEW QA PROJECT`, `REGRESSION`, `PUBLISHED · V2`), not sentences.

- Buttons are verb + object: `New project`, `New workflow`, `Create`, `Validate`, `Publish`, `Run`, `Apply`, `Discard`, `Cancel`, `Approve`, `Reject`, `Open evidence`, `Close`, `Export report`.
- Errors say what failed and what to do next, without blame or apology: `Could not create project` + `Retain name and description; retry.`, `Could not load results. Retry without starting a new run.`
- Loading copy uses ellipsis: `Creating project…`, `Loading evidence…`; success confirms the result (`Project created`, `Evidence loaded`); cancel copy names the dismissal and focus restoration.
- Vocabulary: use **project**, **workflow**, **node**, **run**, **test result**, **evidence**, **decision**, **version**, **draft**. Do not use marketing language; avoid "Welcome back" greetings, exclamation marks, "seamless", "powerful", "Oops".
- English only in the source; RTL/Persian localization is not designed. If localizing, preserve the same sentence-case and status-pair rules and confirm a font with Persian coverage.
- **Anti-slop rulings to fix during implementation**: C01 heavy stacked eyebrows/kickers (`WORKSPACE / QA PROJECTS`, `NEW QA PROJECT`, `01 · VALIDATION`, `01 · TRIGGER`) — keep at most one breadcrumb/eyebrow per surface and do not repeat a title above a title; C08 middle-dot meta strings (`84 passed · 3 failed`, `Draft v3 · Published v2`, `12:05 UTC · Checkout API · POST /orders`) — split into labeled fields or short separate metadata items; C07 "Welcome back" greeting on the legacy login — do not carry it into a future auth screen.

## Project decisions

These are derived from the canonical `76:*` frames and marked **inferred** until the product/design owner confirms. Overrides reference anti-slop defaults where applicable.

- **Canonical visual generation**: implement `76:*`; treat `6:*` (including dark duplicates) and `62:*` as legacy/wireframe references only (inferred from frame naming, recency and handoff/responsive specs).
- **Mode**: `operate` — a dense, repeated-use QA workspace; no marketing/consumer flourishes (inferred).
- **Casing**: sentence case for prose/controls; uppercase 11–12px overline only for structural labels (inferred).
- **Icons in buttons**: none in canonical frames; legacy `＋`/`→`/`✓` glyphs are not a system. Add icons only with a documented icon library and accessible labels (C04/K02; inferred).
- **Cards**: flat surface + 1px border + 12px radius, no shadow; no nested cards except evidence comparison/metadata (inferred).
- **Status**: always text label + semantic surface/text pair; never color-only; unknown stays distinct from failed (confirmed by `76:30`).
- **Descriptions under titles**: allowed only when they explain consequence or context (dialog subtitle, page helper); avoid descriptions that merely repeat the heading. Trim the heavy eyebrow stack (C01; inferred).
- **Middle-dot metadata**: replace dense dot-separated strings with spacing or labeled fields where they carry meaning; keep a single separator only for compact timestamps if necessary (C08; inferred).
- **No marketing greeting**: do not include "Welcome back" in any future auth surface (C07; inferred).
- **Dark mode**: not designed for canonical `76:*`; do not ship a dark theme by porting legacy `6:*` values (inferred). Confirm whether dark mode is required.
- **Elevation**: flat; scrim only for modality; no shadows (confirmed by file: zero effects).
- **Accessibility target**: WCAG 2.2 AA, visible focus, 44px touch targets, reduced motion (confirmed).
- **Motion**: calm and evidence-led, transform/opacity only, static equivalents under `prefers-reduced-motion: reduce`, no in-app toggle (confirmed, see Motion).
- **Auth**: the legacy login screen is not supported by the backend contract (CLI-provisioned bearer token, no signup); do not build the login form until auth is specified (see `docs/handoff/api-reconciliation.md`).

## Figma bindings

<!-- figma-suite:generated bindings -->
- Design file: **Torveth - Frontend design** (`ZRZjQ5WgESaUtThQsqRWCl`), version `2435452663588767546`; one page (`Page 1`), 40 top-level frames.
- No published library, variable collections, styles or Figma components exist. Canonical screens live in `76:*`; legacy `6:*`; wireframes `62:*`.
- Token source: `docs/handoff/tokens.json` (proposed extraction, not Figma variables); CSS variables in `docs/handoff/tokens.css`; Tailwind preset in `docs/handoff/tailwind.preset.cjs`.
- Mapping anchors (representative frames, not components): sidebar-navigation `76:3`, compact-navigation `76:40`, button `76:64`, dialog `76:5`, form-field `76:84`, project-card `76:67`, workflow-card `76:137`, workflow-canvas `76:202`, node-card `76:209`, node-inspector `76:17`, status-pill `76:239`, test-result-row `76:292`, evidence-drawer `76:23`.
- Handoff source frames: frontend handoff `76:33`, contract review `76:37`, state matrix `76:30`, journey `76:26`.
<!-- /figma-suite:generated -->

## Reference screens

- **`76:2` 08.1 · Create project**: canonical project list background + 480px dialog; copy the dark-green 220px sidebar, 40px content padding, flat 12px cards, and calm dialog hierarchy. Ignore prototype-only parts of the treatment when building production states.
- **`76:14` 08.3 · Node settings**: canonical flow builder canvas + 320px inspector; copy the 3-node canvas card, inspector field rhythm, and `Ready to validate` pill pairing.
- **`76:20` 08.4 · Test evidence**: canonical result list + 560px evidence drawer; copy the expected/actual comparison cards, evidence metadata callout and text-labeled status pill.
- **`76:30` 10 · QA state matrix**: behavioral source of truth for loading/empty/error/ready states across all surfaces.

## Open decisions

- Confirm canonical visual direction and retire or archive legacy `6:*` dark duplicates from the active design file.
- Define real auth flow (token provisioning, storage, session expiry) or explicitly scope this frontend to local/behind-proxy bearer use.
- Reconcile routes/IDs/workspace scoping with `docs/control.openapi.yaml`; see `docs/handoff/api-reconciliation.md`.
- Decide whether Projects carry a description; whether workflows expose draft/published versions as numbers or IDs; how publish chooses an approved component; how run start selects scenario and idempotency key.
- Design decision reason capture, evidence loading/restricted states, report export, and result retry behavior against actual endpoints.
- Define real components and variables in Figma (and a content/state kit for loading/empty/error/toast/focus) or continue with code-first implementation and map after the fact.
- Decide icon library, mobile navigation, dark mode, RTL/localization, and keyboard shortcuts.
- Confirm typography consolidation and spacing scale cleanup before implementation; `27/28` and `21/22/24/25` are near-duplicates.

## Do's and Don'ts

- Do use the `76:*` tokens and role names; reference semantic variables, never raw hex/px.
- Do keep status text labels paired with their semantic surface/text tokens; map unknown, failed and empty distinctly.
- Do preserve the measured responsive layout rules and keep scrolling local to canvas/results panes.
- Do design/implement loading, empty, error and pending feedback for every async action, with duplicate-submit prevention and input retention.
- Do restore focus on dialog/sheet/drawer close and announce async status changes.
- Do verify project/workflow actions against the real backend contract before wiring them; flag gaps instead of inventing endpoints.
- Don't ship `#a8c9a3` as text on light surfaces or port legacy colors/IBM Plex Mono/dark duplicates into `76:*`.
- Don't add shadows, gradients, nested cards or decorative icons; the canonical system is flat and restrained.
- Don't repeat stacked eyebrow/kicker labels or middle-dot metadata strings where clear labels/spacing suffice.
- Don't treat the legacy "Welcome back" login screen as an approved design; backend auth is unresolved.
