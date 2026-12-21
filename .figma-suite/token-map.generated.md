# Token Map — Torveth Frontend Design

Generated during initial setup from the proposed handoff token source `docs/handoff/tokens.json`
and the read-only Figma file `ZRZjQ5WgESaUtThQsqRWCl` version `2435452663588767546`.

## Figma bindings

- File: **Torveth - Frontend design** (`ZRZjQ5WgESaUtThQsqRWCl`), one page (`Page 1`), 40 top-level frames.
- **No Figma variable collections, variable modes, published styles (`styles: []`) or published library components exist in the file.** The REST variables endpoint returned 403 because the token lacks `file_variables:read`; the file JSON confirms there are no variable bindings to read.
- The design uses raw fills/strokes on every node. Values below were normalized from the canonical `76:*` frames. Legacy `6:*` and wireframe `62:*` values are intentionally excluded from the token contract.

## Collections (target architecture, not yet in Figma)

| Collection | Intended source | Status |
|---|---|---|
| Primitives | `docs/handoff/tokens.json` raw hex/px values | Proposed in code; not in Figma |
| Semantic | `docs/handoff/tokens.json` semantic color roles | Proposed in code; not in Figma |
| Typography | `docs/handoff/tokens.json` typography roles | Proposed in code; not in Figma |
| Spacing | `docs/handoff/tokens.json` spacing + radii | Proposed in code; not in Figma |

## Colors (`colors.*`)

| Token path | Value | Contrast checks |
|---|---|---|
| `colors.canvas` | `#f7f1e3` | Background only |
| `colors.navigation` | `#254337` | `on-navigation` 10.58:1; `navigation-accent` 5.96:1 |
| `colors.surface` | `#fffcf5` | `text-primary` 12.07:1; `text-heading` 10.58:1; `text-muted` 6.27:1 |
| `colors.surface-muted` | `#f4f5ec` | `neutral-text` 5.85:1 |
| `colors.surface-subtle` | `#e7efdf` | `text-primary` 10.49:1; `text-muted` 5.45:1 |
| `colors.border` | `#d7ddcf` | Non-text divider/border; 1px |
| `colors.text-primary` | `#23392f` | On canvas 10.98:1; on surface 12.07:1 |
| `colors.text-heading` | `#254337` | On canvas 9.63:1; on surface 10.58:1 |
| `colors.text-muted` | `#4c6457` | On canvas 5.71:1; on surface 6.27:1 |
| `colors.on-action` | `#fffcf5` | On `action-primary` 10.58:1 |
| `colors.on-navigation` | `#fffcf5` | On `navigation` 10.58:1 |
| `colors.navigation-accent` | `#a8c9a3` | On `navigation` 5.96:1. **Never use as text on canvas/surface** (1.61:1 / 1.77:1) |
| `colors.action-primary` | `#254337` | Primary fill |
| `colors.selected` | `#a8c9a3` | Selected nav fill; `on-selected` 5.96:1 |
| `colors.on-selected` | `#254337` | On selected 5.96:1 |
| `colors.success-surface` | `#a8c9a3` | `success-text` 5.96:1 |
| `colors.success-text` | `#254337` | — |
| `colors.success-subtle` | `#e7efdf` | `text-primary` 10.49:1 |
| `colors.error-surface` | `#f8e4e0` | `error-text` 7.19:1 |
| `colors.error-text` | `#822e32` | — |
| `colors.warning-surface` | `#f4e8ca` | `warning-text` 6.45:1 |
| `colors.warning-text` | `#694d13` | — |
| `colors.neutral-surface` | `#f4f5ec` | `neutral-text` 5.85:1 |
| `colors.neutral-text` | `#4c6457` | — |
| `colors.scrim` | `rgba(37, 67, 55, 0.26)` | Dialog scrim from `76:79` |
| `colors.focus-ring` | `#254337` | Proposed addition; no focus style is drawn in Figma |

### Legacy and wireframe palettes (not tokens)

- Legacy `6:*`: sidebar `#fffaef`, card `#fffaef`, border `#ddd6c4`, text `#254337`, muted `#53695b`, accent `#a8c9a3`, error `#a8452f`, warning `#94661c`. Dark duplicates use `#14241e`, `#1d342b`, `#33503f`, `#f7f1e3`, `#a9b8af`, `#a8c9a3`, `#e5b76a`, `#e79078`.
- Wireframe `62:*`: `#27352e`, `#526059`, `#355544`, `#d8e7d6`, `#d4d8d2`, `#f5f5f2`, `#ffffff`.
- Do not add these palettes to the canonical theme; they are documented in `docs/handoff/audit.md`.

## Typography (`typography.*`)

All canonical frames use **Inter** only. Legacy frames also use **IBM Plex Mono** for versions/digests/event logs; the canonical `76:*` set does not.

| Token path | Family / size / weight / line-height | Typical role |
|---|---|---|
| `typography.display` | Inter 42 / 700 / 56 | Handoff board title |
| `typography.page-title` | Inter 32 / 700 / 43 | Desktop page/dialog title |
| `typography.panel-title` | Inter 28 / 700 / 37 | Evidence drawer title |
| `typography.mobile-title` | Inter 27 / 700 / 36 | Compact/tablet sheet title |
| `typography.section-title` | Inter 24 / 700 / 32 | Journey section title |
| `typography.brand` | Inter 22 / 700 / 30 | Desktop wordmark |
| `typography.brand-compact` | Inter 18 / 700 / 24 | Compact wordmark |
| `typography.subsection-title` | Inter 20 / 700 / 27 | Canvas/evidence heading |
| `typography.card-title` | Inter 19 / 700 / 26 | Card and result value |
| `typography.subheading` | Inter 16 / 700 / 22 | Inspector group heading |
| `typography.body` | Inter 15 / 400 / 20 | Body, inputs |
| `typography.body-strong` | Inter 15 / 600 / 20 | Evidence summary |
| `typography.nav` | Inter 15 / 500 / 20 | Inactive navigation |
| `typography.nav-active` | Inter 15 / 700 / 20 | Active navigation |
| `typography.body-sm` | Inter 14 / 400 / 19 | Secondary body/meta |
| `typography.body-sm-strong` | Inter 14 / 600 / 19 | Buttons, field labels |
| `typography.label` | Inter 13 / 500 / 18 | Required/helper text |
| `typography.caption` | Inter 13 / 400 / 18 | Small meta/helper |
| `typography.overline` | Inter 12 / 700 / 16 | Uppercase eyebrow/status pill |
| `typography.micro` | Inter 11 / 700 / 15 | Sidebar workspace label; not body text |

The source frames contain 17 distinct font sizes (11, 12, 13, 14, 15, 16, 18, 19, 20, 21, 22, 24, 25, 27, 28, 32, 42). Roles above preserve the observed sizes; `27/28`, `21/22/24/25` are consolidation candidates (see `docs/handoff/audit.md`).

## Radii (`rounded.*`)

| Token path | Value | Use |
|---|---|---|
| `rounded.pill` | 6px | Status/state pills |
| `rounded.control` | 8px | Inputs, nav items, compact actions |
| `rounded.button` | 9px | Desktop buttons |
| `rounded.callout` | 10px | Evidence metadata |
| `rounded.card` | 12px | Cards, result rows, node cards |
| `rounded.panel` | 14px | Workflow canvas, sheets, matrix |
| `rounded.dialog` | 16px | Desktop dialog |

A 7px radius appears on the tablet compact node list (`76:42`) and legacy frames use `2, 5, 18`; these are not promoted to canonical tokens.

## Spacing (`spacing.*`)

Base scale proposed as 4px: `space-1` 4px, `space-2` 8px, `space-3` 12px, `space-4` 16px, `space-5` 20px, `space-6` 24px, `space-8` 32px, `space-10` 40px.

Observed gaps/paddings in `76:*` also include off-scale raw values `6, 7, 9, 10, 11, 13, 14, 15, 17, 18, 19, 22` px. Normalize to the scale unless matching a measured frame constraint (e.g., 24px dialog padding, 40px desktop page padding, 16px mobile padding).

## Layout tokens

- Desktop ≥1200px: sidebar 220px, content padding 40px, inspector 320px, evidence drawer 560px, dialog 480px.
- Tablet 768–1199px: compact nav height 66px, content padding 24px, drawer 360px.
- Mobile <768px: compact nav 66px, padding 16px, full-width evidence sheet; controls 44–46px high (proposed minimum 44px touch target).

## Missing token families

No hover, pressed, disabled, focus, selection-within-input, link, tooltip, or dark-mode tokens are defined for `76:*`. Add them as design decisions before implementation; dark mode exists only as legacy `6:*` duplicate frames and must not be ported as canonical.
