# Component inventory and contracts

**Status:** there are **no Figma components/component sets** in the file (0 of each). The 13 entries in `.figma-suite/component-mappings/*.json` are `figma-only` mappings anchored to representative raw frames so code and tests can refer to stable names. They do not assert Figma props or a published library. When real components exist, create `matched` mappings with `propertyMap` and update `DESIGN.md`.

Canonical visual direction: `76:*` only. Do not build from legacy `6:*` or wireframe `62:*` styling. See `screens.md` for screen context and `states-and-interactions.md` for behavior.

## Inventory (canonical anchors)

| ID | Anchor | Canonical dimensions / key tokens | Structure & states to build | Issues / missing design |
|---|---|---|---|---|
| `sidebar-navigation` | `76:3` | 220×900, `colors.navigation` `#254337`, text `on-navigation` `#fffcf5`, radius 8 items | 24px side padding; brand block y=24 (22/700) + workspace label (11/700 sage); 4 items 172×42 at y=97/153/209/265 (15px, 18px vertical gaps? 153-97=56 => 42+14 gap). Active: sage fill `#a8c9a3`, dark text 15/700; inactive: transparent, off-white 15/500. Footer y=815: workspace name 14/700 + team 13/400 sage | No icons; no hover/focus/collapsed; no active indicator beyond fill; nav destinations conflict with API routes; footer "team" has no backend model |
| `compact-navigation` | `76:40` | 390×66 or 768×66; `#254337`; wordmark 18/700 at 16/24px left | Left wordmark; right sage pill 101×41 (`QA journey`) in mock. Prototype link, not product nav | **Real mobile/tablet nav is not designed.** Do not ship a "QA journey" button as the menu |
| `button` | `76:64` | Primary 43px high (mobile 41px), radius 9 desktop / 8 mobile, text 14/600 | Primary: `#254337` fill + `#fffcf5` text. Secondary: `#fffcf5` fill + 1px `#d7ddcf` border + `#254337` text. Tertiary/sage secondary: `#e7efdf` fill + border (`Open evidence`). Dialog Cancel 80×45, Create 76×43. Actions are equal-weight pair Cancel left / primary right | Hover, pressed, disabled, focus, loading/spinner and full-width variants undrawn; no icon policy; mobile 41px < 44px target |
| `dialog` | `76:5` | 480×426, radius 16, surface, 24px padding; scrim `#254337` 26%; mobile sheet 358×398 radius 14 at 16px margins | Scrim; centered card; eyebrow + title 32/700 + description 15/400 + `* Required` + stacked fields + action row at bottom (24px content padding; actions at y=596 in 426 dialog) | No close `×`; mobile create-project variant not drawn (only workflow sheet 76:41); no focus trap visual; no error placement |
| `form-field` | `76:84` | Input 44px desktop / 46px mobile; radius 8; surface fill; 1px `#d7ddcf`; text 15/400 `#23392f`; label 14/600 `#23392f`; required `*` in label | Label + input + (helper/error). Prefilled values and placeholder use same visual weight in mocks. Required marker plus form-level `* Required` note | Focus, invalid, disabled, read-only, helper text, character count, select/dropdown states absent. Select currently shows `▾` glyph |
| `project-card` | `76:67` | 350×117, radius 12, surface, border, padding ~20px horizontal | Eyebrow category 12/700 muted; title 19/700 `#254337`; summary 14/400 muted. Three-up row at 1440 with 18px gaps | Hover/selected/focus; loading skeleton; empty/error states only in matrix; counts/data not in backend schema |
| `workflow-card` | `76:137` | 450×117, radius 12, surface, border | Eyebrow status/version `PUBLISHED · V2` 12/700 muted; title 19/700; last-run summary 14/400. Whole card is a destination | Draft vs published vs never-run variants not drawn; width/alignment inconsistent with project cards; card actions/menu missing |
| `workflow-canvas` | `76:202` | 820×241, radius 14, surface, border; heading 20/700; node cards 235×117; tablet compact canvas 350×190 radius 10 | Heading `Workflow canvas`; node cards laid horizontally with gaps; caption describing flow (`Trigger → API test → Assertion`, 14/500 muted). Mobile not drawn | No connectors/handles/drag/pan/zoom; no add-node palette; no invalid highlight; no empty state visual; scroll containment not shown |
| `node-card` | `76:209` | Desktop 235×117 radius 12; tablet rows 318×44 radius 7 sage fill | Step eyebrow (12/700), title (19/700), helper (14/400). Selected state in canonical is only eyebrow `02 · SELECTED`; tablet uses row title `02 · API test (selected)` | No distinct selected/error/focus styling; no ports; no keyboard selection model |
| `node-inspector` | `76:17` | Desktop 320×900 full-height surface at right; 25px side padding; tablet drawer 360×834 from y=66 | Eyebrow `SELECTED NODE · API TEST` 12/700; title 25/700; `* Required`; 4 field groups (69px vertical rhythm); divider; Validation heading 16/700; status pill; hint; Discard/Apply actions | No close/collapse; dirty state, error visuals, loading, long-field overflow, focus trap and tablet scrim/close absent; field list may not match backend node config schema |
| `status-pill` | `76:239` | 28px high; radius 6; 12/700; horizontal padding ~9–12px | Success: bg `#a8c9a3` text `#254337`; error: bg `#f8e4e0` text `#822e32`; state `Waiting approval`: bg `#f4e8ca` text `#694d13`; neutral/sage-subtle: bg `#e7efdf` text `#254337`. Text labels always present | Enumerate variant names with product; define which states use which color; no icon policy defined |
| `test-result-row` | `76:292` | 580×117, radius 12, surface, border, 18–20px horizontal padding | Eyebrow `SELECTED TEST · FAILED` or `TEST · PASSED` 12/700 muted; title 19/700; duration + evidence action 14/400 muted. Selected result opens evidence drawer | Skipped/unknown/running/error row styles absent; long names/wrapping; hover/focus; virtualization/pagination absent; durations/evidence actions not in backend response fields |
| `evidence-drawer` | `76:23` | Desktop 560×900 surface from x=880; 33px side padding, 496 content width; mobile full-width 390×778 from y=66 with 16px padding | Header eyebrow/title/status pill; assertion heading 20/700; expected/actual comparison cards 242×117 (stacked 358×72 on mobile); divider; Evidence heading + helper + metadata card (`#e7efdf`, radius 10 desktop /8 mobile); actions Close + Open evidence. Mobile uses sage fill for Open evidence | Loading/error/missing/restricted source and retry visuals absent; close/backdrop/focus behavior undrawn; evidence endpoint missing; long content scroll behavior unspecified; desktop/mobile copy mismatch |

## Component design details

### Buttons and action hierarchy

- One primary action per dialog/panel:
  - Dialogs: `Cancel` (secondary) + `Create` (primary).
  - Inspector: `Discard` (secondary) + `Apply` (primary).
  - Evidence drawer: `Close` (secondary) + `Open evidence` (secondary sage; not primary dark because it is a secondary inspect action).
  - Page headers: `New project` / `New workflow` (primary).
  - Run approval (legacy only): Approve/Reject styles not canonical; wireframe uses Reject/Approve; decide styles in design.
- Button heights are 43–45px desktop, 41–43px mobile. Normalize interactive height to at least 44px where possible and keep padding ≥15–16px horizontally (text `Create` is 14/600 in a 76px button).
- Disabled/loading behavior required by states: while loading, keep width stable, disallow duplicate clicks, expose `aria-busy`/status message. The exact visual (spinner vs text swap) is undecided; preserving the label and adding an adjacent live progress message (`Creating project…`) is the copy spec.

### Forms and fields

- Group structure: label above input, 14/600 `#23392f`; input 44px desktop/46px mobile; input radius 8; 1px `#d7ddcf`; fill `#fffcf5`; value 15/400 `#23392f`; horizontal padding ~12px (text x offset 12px in `76:84` input).
- Vertical rhythm: field group 69px (label 19px + gap + input 44px + spacing ~6px); next group starts 85–86px later (e.g., y=143, 229, 315, 401 in `76:17`) → 16px gap between groups.
- Required indicator: `* Required` at form top in muted 13/500 plus `*` in every required label. Do not rely on color alone for invalid fields; add message text + border/focus treatment (not yet designed).
- Selects currently display `▾`; replace with accessible select/combobox when building. No open-menu visuals exist.

### Cards and lists

- Card = surface + 1px border + 12px radius; title 19/700; metadata 14/400 muted; eyebrow 12/700 muted uppercase. Do not replace cards with dense generic tables unless a responsive table design is approved.
- Status pills use semantic surface/text pairs and always include text. Project/workflow cards show summary strings with middle dots; replace/split per copy guidance if possible.
- Preserve test name and status while scrolling results (`76:33` responsive rules). Decide whether desktop results stay card rows with sticky summary or become a table; wireframe `62:183` uses a table, canonical `76:20` uses cards.
- No skeleton visuals exist; use neutral surface/sage placeholder rows matching card dimensions (`580×117` for results, `350×117` for projects) and announce loading per state matrix.

### Drawers and overlays

- Desktop evidence drawer is a fixed 560px right panel; node inspector is a fixed 320px right panel. Tablet node settings drawer is 360px wide starting at y=66 (below compact nav). Mobile evidence is a full-width sheet below the 66px nav; mobile create workflow is a centered/full-width sheet with 16px side margins.
- Implement focus trap for modal/sheets/drawers, Esc to close where cancellation is defined, restore focus to trigger (dialog: `New project`/`New workflow`; drawer: originating result row or selected node), and `aria-modal`/landmark labeling. The Figma mocks show no close icon; add a clear close/cancel action using an accessible labeled control rather than an unlabeled glyph.

## Missing reusable components (need design or explicit code-first decisions)

| Missing piece | Required by | Interim implementation rule |
|---|---|---|
| Focus ring/focus visible | Accessibility, acceptance checks | 2px `#254337` outline, 2px offset on light; `#a8c9a3` on dark nav; never remove outline |
| Hover/pressed/disabled styles | All interactive controls | Derive from semantic tokens; disabled must not reduce text below 4.5:1 unless non-essential disabled control exception is documented |
| Spinner/skeleton | All async loading | Use text labels + skeleton blocks; no animation requirement; honor reduced motion |
| Toast/live status region | Async success/failure, announcements | `role="status"`/`aria-live="polite"` for progress/success; `role="alert"` for errors; retry action reachable |
| Empty-state block | Projects, Components, Flow builder, Results | One sentence why empty + one action (e.g., "No projects. Offer Create project.") |
| Inline error/validation summary | Forms, flow validation, approval submit | Text message + retry; retain input; move focus to first invalid field/node |
| Select/dropdown | Project select, Test suite, Environment | Native or accessible combobox; no raw `▾` glyph |
| Tooltip/help | Evidence restrictions, disabled reasons | Accessible description; disabled controls explain reason in visible text |
| Responsive menu | Compact nav 768/390 | Replace prototype QA journey pill with real workspace navigation (design needed) |
| Pagination/virtualization | Runs/results/projects lists | Backend defines run list cap (last 100) and no default workflow results list; confirm paging behavior |
| Icons | Potential future actions | No icon library defined; do not add ad-hoc unicode glyphs |

## Figma → code handoff rules

1. Use the mapping ids above as component names (`SidebarNavigation`, `CompactNavigation`, `Button`, `Dialog`, `FormField`, `ProjectCard`, `WorkflowCard`, `WorkflowCanvas`, `NodeCard`, `NodeInspector`, `StatusPill`, `TestResultRow`, `EvidenceDrawer`).
2. Pull tokens from `docs/handoff/tokens.css` (or `tokens.json`/Tailwind preset); do not copy raw hex values from frame JSON.
3. Treat the mappings as `figma-only` until Figma components + `propertyMap` exist; do not synthesize Figma prop names or pretend Code Connect is available.
4. Update `.figma-suite/component-mappings/*.json`, `DESIGN.md`, and `component-contracts.generated.md` together when real components/props are added; run `figma-suite` contract check.
