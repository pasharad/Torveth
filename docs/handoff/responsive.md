# Responsive specification

Source rules: `76:33` (04 / RESPONSIVE RULES) and acceptance check (`Verify 1440, 768 and 390 px layouts`). Measured frames: `76:39` (390×844), `76:42` (768×900), `76:45` (390×844), plus desktop `76:2/8/14/20` (1440×900).

## Breakpoint rules (`76:33` verbatim)

- **Desktop ≥1200 px:** 220 px sidebar, 40 px padding, 320 px inspector.
- **768–1199 px:** compact nav, 24 px padding, inspector opens as a drawer.
- **<768 px:** 16 px padding, stacked fields and full-width evidence sheet.
- **Preserve test name and status; allow local canvas/table scrolling only.**
- **Modal: 480 px preferred, clamp to viewport; keep actions reachable.**

## Measured layouts

### Desktop 1440×900 (canonical `76:2/8/14/20`)

| Element | Measurement |
|---|---|
| Sidebar | 220×900 at x=0, `#254337`; brand block starts x=24, y=24; workspace label y=68; nav items 172×42 at x=24, y=97/153/209/265; footer at x=24, y=815 |
| Content area | Starts x=260 (220 sidebar + 40 padding); width 1140 in list screens (`76:2/8`), 820 when 320 inspector is open (`76:14`), 580 when 560 evidence drawer is open (`76:20`); header breadcrumb y=40, title y=74, subtitle y=135 |
| Page header | Eyebrow 12/700; title 32/700 lh 43; helper 15/400; primary CTA vertically aligned around y=173–185 (43px high) at x=260 |
| Project cards | 350×117 at x=260/628/996 (18px gutters), y=234 |
| Workflow card | 450×117 at x=260, y=234 — differs from project card width; confirm intent |
| Create project/workflow dialog | 480×426 at x=590, y=240 over full-viewport `#254337` 26% scrim; 24px inner padding; 432px content width; actions y=596–641 |
| Node settings inspector | 320×900 at x=1120, full height; content 272 wide starting x=1145 (25px inner padding); field inputs 272×44 at 86px vertical group rhythm; title 25/700 |
| Workflow canvas | 820×241 at x=260, y=236; radius 14; header 20/700; 235×117 node cards at relative x=20/267/514 (12px gaps) |
| Test evidence drawer | 560×900 at x=880, full height; content 496 wide starting x=913 (33px padding); comparison cards 242×117; metadata callout 496×79; actions 71×45 and 134×45 |
| Results rows | 580×117 at x=260, y=219/354 (18px vertical gap) |
| Controls | Inputs 44px high (radius 8); desktop buttons 43–45px (radius 9); pills 28px (radius 6); cards radius 12; canvas/dialog radii 14/16 |

### Tablet 768×900 (`76:42`)

| Element | Measurement |
|---|---|
| Compact navigation | 768×66 at y=0 `#254337`; 24px side padding; wordmark 18/700 at x=24, y=21; prototype `QA journey` pill 101×41 at x=643 |
| Content | 24px padding; workflow context block x=24, y=103, width 350; eyebrow 11/700, title 28/700 lh 37, subtitle 15/400 |
| Compact canvas | 350×190 at x=24, y=214, surface, radius 10; 3 rows 318×44 at x=41 (17px inset), y=231/287/343, sage fill `#e7efdf`, radius 7, title 15/600 |
| Node settings drawer | 360×834 at x=408, y=66 (right side below nav); surface fill; inner content 312 wide starting x=433 (25px padding); title 27/700; inputs 312×46; field groups 86–87px apart; pill 119×30; actions at y=638: Discard 80×43, Apply 66×41 |
| Missing | No backdrop/scrim on the 768 frame; no drawer header close button; drawer covers right 360px while workflow context remains visible at left. No tablet Projects/Components/Results/Run detail/Approval layouts |

### Mobile 390×844 (`76:39`, `76:45`)

Shared compact nav: 390×66 at y=0 `#254337`; 16px side padding; wordmark 18/700 at x=16, y=21; prototype `QA journey` pill 101×41 at x=273; no real nav menu.

**Create workflow (`76:39`):**

- Sheet 358×398 at x=16, y=97 (16px margins; 31px below nav; radius 14, surface); content x=33, width 326 (17px inner padding); eyebrow 11/700; title `Create workflow` 27/700 lh 36 at y=144; helper 15/400 at y=195; `* Required` y=230; field groups: label y=263/349, inputs 326×46 at y=288/374; actions at y=435: Cancel 76×43, Create 72×41 (x=287).
- Sheet is only 398px tall on 844 viewport; bottom ~349px empty. Design doesn't show whether sheet should be bottom-anchored, scrollable with keyboard, or vertically centered. Define before mobile build.
- No mobile create-project variant exists.

**Test evidence (`76:45`):**

- Sheet starts x=0, y=66, width 390, height 778 (extends to bottom); full-width surface, no radius. Content 16px side padding, width 358.
- Header: eyebrow 12/700 at y=82; `Test evidence` 27/700 lh 36 at y=114; pill `Failed · assertion mismatch` 179×30 at y=166; assertion `Assertion: order confirmation` 20/700 at y=212.
- Comparison is stacked: `Expected` card 358×72 at y=255 (surface-subtle fill `#e7efdf`, radius 8; label 13/700; value `Order status = confirmed` 16/500); `Actual` card 358×72 at y=343 (error fill `#f8e4e0`, radius 8; value `Order status = pending`).
- Evidence section: heading 20/700 at y=431; summary 15/600 y=474; timestamp/source 14/400 y=510; disclaimer 13/500 y=545; actions y=579: Close 67×43, Open evidence 128×41 (sage fill `#a8c9a3` in mobile vs `#e7efdf` in desktop — reconcile button hierarchy).
- Content ends around y=624 on 844 viewport; no keyboard-safe scrolling or sticky actions shown.

## Responsive implementation requirements

1. **Use breakpoints 1200px and 768px** as boundaries from `76:33`; confirm whether standard CSS boundaries are 1199.98/767.98 in implementation. The handoff only names the bands.
2. **Desktop ≥1200px**: persist 220px sidebar; 40px content padding; inspector 320px right panel; evidence drawer 560px (measured; handoff text only mentions 320px inspector — confirm 560px as designed); modal 480px max-width clamped to viewport (`min(480px, calc(100vw - 32px))` or similar) and max-height with internal scroll; keep actions reachable.
3. **Tablet 768–1199px**: replace sidebar with 66px compact top nav; 24px content padding; inspector/evidence as right drawer (measured 360px for node settings); ensure drawer has a scrim/backdrop and close control (not shown); main content should not be hidden or horizontally overflow.
4. **Mobile <768px**: 66px compact top nav; 16px page padding; single-column stacked cards and fields; evidence as full-width sheet below nav; modal/sheet actions stay reachable with keyboard/soft keyboard (use sticky footer or scrollable body); allow local scrolling of sheets/canvas/results only, not the whole page horizontally.
5. **Preserve test name and status** when results scroll; do not turn them into truncated unlabeled rows. Avoid nested scroll traps; make scroll regions keyboard accessible (focusable scroll containers where appropriate).
6. **Touch targets** ≥44×44px; measured mobile Create/Open evidence are 41px high — increase hit area or height. Ensure nav/menu action is a real labeled control on mobile.
7. **Typography at compact sizes**: `76:39/42/45` use 27/700 titles (or 28/700 on desktop drawer), 15–16/500 body values, 11–12/700 eyebrows. Keep readable body text ≥14px; use token roles rather than raw values. On 768 the title is 28px, on 390 it is 27px — consolidate or tokenize both.
8. **Canvas/table behavior**: canvas can scroll locally; results table (if implemented as table for desktop) must collapse or scroll locally on mobile while preserving test name/status. Pay attention to card/list widths: 580px results and 820px canvas fit only desktop; define tablet/mobile layouts (not provided beyond compact canvas at 768).
9. **No horizontal card cutoff**: desktop project card row uses fixed 350px widths starting at x=260 with 18px gaps; at widths between 1200–1440 the three-card row needs wrap/fluid widths (wireframe note: "Cards wrap at narrower widths").
10. **Modals/sheets**: clamp to viewport, allow internal body scroll when content taller than viewport, keep action bar reachable, trap focus. The 480px desktop dialog is 480×426 for both create flows; on mobile the create-workflow sheet is 358×398 at 16px margins — decide bottom-sheet vs inline card behavior.

## Responsive coverage gaps / what to design next

| Surface | Desktop | Tablet 768 | Mobile 390 | Missing |
|---|---|---|---|---|
| Projects list + create project | `76:2` (background behind modal) | — | — | Full list driven by data, empty/loading/error; mobile create-project sheet; tablet wrapping |
| Workflows list + create workflow | `76:8` (background) | — | `76:39` create workflow only | Mobile workflow list/card; tablet list; empty/error |
| Components | Legacy `6:73` / wireframe `62:60` only | — | — | Entire canonical page at all breakpoints |
| Flow builder + node settings | `76:14` | `76:42` | — | Mobile builder/canvas/settings; tablet without drawer?; real compact nav |
| Run results + evidence | `76:20` | — | `76:45` evidence sheet | Tablet results/evidence; mobile results list; long list/table layout |
| Approval | Legacy `6:2060`/wireframe `62:251` only | — | — | All canonical breakpoints + reason field + pending/error states |
| Run detail / events | Legacy `6:1419/2060/2701` only | — | — | All canonical breakpoints; status/unknown/no-events states |
| Report export | Journey text only | — | — | Entry point, progress/error/success, format |

**Prototype-only note:** the `QA journey` pill in compact nav (`76:39`, `76:42`, `76:45`) and footer on desktop frames are prototype/board navigation, not product UI. Do not ship them as the responsive menu. A product mobile/tablet nav (projects selector, workspace menu, section links) must be designed before mobile implementation.

## Responsive verification checklist

- [ ] 1440×900: 220px sidebar, 40px padding, content widths align with 76:2/8/14/20; no overlap at inspector/drawer; dialog 480px stays centered and actions reachable.
- [ ] 1200px boundary: desktop layout still fits without horizontal scrolling; cards wrap/fluid rather than clipping.
- [ ] 1024×768 / 768×900: compact nav 66px, 24px padding, drawer opens/closes, focus returns, main content usable behind drawer; no horizontal page scroll.
- [ ] 390×844 and 320px minimum: 16px padding, stacked comparisons, full-width evidence sheet, sheet actions reachable with keyboard open; no clipped labels/status.
- [ ] Long strings: project/workflow/test names wrap or truncate with accessible full value; status never disappears while scrolling results.
- [ ] Touch targets ≥44px; visible focus on every control; screen reader/live announcements work at all widths.
