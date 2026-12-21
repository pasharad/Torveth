# Component Contracts — Torveth Frontend Design

**Important:** the Figma file contains **0 components and 0 component sets**. Every entry below is a
`figma-only` mapping anchored to a representative **frame/text group** in canonical frame `76:*`.
The mappings exist so a future frontend can be checked against the same names; they do not claim
that the Figma nodes are published components or that props exist yet.

Source file: `ZRZjQ5WgESaUtThQsqRWCl` (version `2435452663588767546`).
Canonical frames: `76:*`. Legacy `6:*` and wireframes `62:*` are excluded from implementation.

## Contracts

| Mapping id | Anchor node | Anchor name | Canonical evidence | Key states still missing in Figma |
|---|---|---|---|---|
| `sidebar-navigation` | `76:3` | Workspace navigation | 220×900 `#254337`; brand, workspace label, 4 nav items 42px tall, team footer | Hover, focus, collapsed/compact behavior, overflow on short viewports |
| `compact-navigation` | `76:40` | Compact navigation | 390×66 dark bar; brand + prototype "QA journey" pill | Real nav menu/controls (currently only prototype link) |
| `button` | `76:64` | New project | Primary 112×43 `#254337`, radius 9; secondary 80×45 surface + border | Hover, pressed, disabled, loading, focus ring |
| `dialog` | `76:5` | Create project dialog | 480×426, radius 16, scrim 26%; 24px padding | Mobile/full-screen variant, close affordance, focus trap, error placement |
| `form-field` | `76:84` | Project name field | Label 14/600; input 44px, radius 8, `#fffcf5` + `#d7ddcf`; 432 wide | Focus, invalid, disabled, helper/character count |
| `project-card` | `76:67` | Checkout regression | 350×117, radius 12, title, eyebrow, pass/fail summary | Loading skeleton, hover/selected, empty/error (only described in matrix) |
| `workflow-card` | `76:137` | Checkout smoke | 450×117, radius 12, published version eyebrow, last-run summary | Draft vs published status variations, menu/actions |
| `workflow-canvas` | `76:202` | Workflow canvas | 820×241, radius 14; title, 3 node cards, flow caption | Pan/zoom, connections, drag/drop, empty/invalid states |
| `node-card` | `76:209` | API test | 235×117, radius 12, eyebrow, title, helper; selected state implied | Selected/error/disabled variants, handles, connection affordance |
| `node-inspector` | `76:17` | Node settings inspector | 320×900 surface panel; eyebrow, title, 4 required fields, validation pill, Discard/Apply | Dirty state, validation errors, loading, close/collapse, field focus |
| `status-pill` | `76:239` | Ready to validate | 28px high, radius 6, 12/700; token families for success/error/warning/neutral | All status variants formalized; icon-not-required rule |
| `test-result-row` | `76:292` | Order confirmation API | 580×117, radius 12; eyebrow, title, duration, open evidence affordance | Selected, skipped, unknown, loading, error, focus |
| `evidence-drawer` | `76:23` | Test evidence drawer | 560×900 surface; title, status pill, assertion, comparison cards, evidence metadata, actions | Restricted/missing evidence, loading, error, long content, mobile full-width |

## Cross-checks

- Component colors and rounded values in `DESIGN.md` resolve to `docs/handoff/tokens.json`.
- No enum `variants` are declared in `DESIGN.md` because Figma encodes no component properties; adding
  variants later requires a real mapping with `propertyMap` enum values.
- Status always combines color with a text label. The audit records the measured contrast pairs and
  explicitly forbids using `#a8c9a3` as text on light surfaces.
- No icon library exists in the file. Text glyphs `▾`, `→`, `＋`, `✓`, `○`, `·` are drawn as text and
  must be replaced by an accessible component or properly labeled control, not pasted as icon glyphs.

## Not represented as components in Figma (do not invent silently)

Toast/announcement banner, tooltip, select/dropdown menu, checkbox/radio/toggle, spinner/skeleton,
empty-state block, inline error/validation summary, tabs, pagination, breadcrumb, avatar, table (legacy
`6:*` only), and any authentication controls are absent in the canonical set. The state matrix
(`76:30`) specifies their behavior in prose and must guide implementation until designs exist.
