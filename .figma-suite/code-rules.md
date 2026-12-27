# Code Rules — Torveth Frontend Handoff

Rules for coding the frontend from the Torveth Figma file. This repository currently has a Go
backend only; when the frontend is added, these rules apply to it. The canonical design source is
the `76:*` frame set. Legacy `6:*` and wireframe `62:*` values are not implementation tokens.

## Component mapping

- Consult `.figma-suite/component-mappings/{id}.json` before generating a component from a Figma
  node. Every mapping is currently `figma-only` and anchored to a frame, not a real Figma component.
- Never treat a frame anchor as a published Figma component and never invent Figma props. When a
  real component library exists, update the mapping to `matched` with a property map first.
- `code-only` mappings may be added for hooks/wrappers (form state, focus management, polling) that
  have no Figma counterpart.
- Component ids and file names are kebab-case; see `DESIGN.md` front matter for the policy of each
  canonical component.

## Naming and files

- No frontend framework or directory exists in this repository yet. Confirm the framework before
  scaffolding; if none is chosen, prefer a typed React/TypeScript app with route-level code
  splitting, but record the decision in an ADR rather than assuming it silently.
- Use kebab-case component ids from the mappings; exported component names are PascalCase
  (`SidebarNavigation`, `NodeInspector`, `EvidenceDrawer`).
- Keep design tokens in one place (`docs/handoff/tokens.css` or a generated equivalent). Components
  consume semantic variables only; do not duplicate hex values in component files.

## Props and types

- When Figma components exist, translate VARIANT → union type, BOOLEAN → boolean, TEXT → string,
  INSTANCE_SWAP → node/children. Until then, define explicit TypeScript unions for the UI state
  matrix (loading, empty, error, ready, invalid, unknown) rather than unstructured booleans.
- Keep domain types aligned to the backend contract (`docs/control.openapi.yaml`); do not make the
  handoff data shapes the source of truth. See `docs/handoff/api-reconciliation.md`.
- Status and outcome are separate fields; never collapse run status into test outcome or treat
  `unknown` as `failed`.

## Tokens in code

- Reference CSS custom properties (`var(--color-action-primary)`, `var(--radius-card)`) or Tailwind
  preset classes; never hardcode a hex, radius, spacing or font size that has a token.
- Never use `#a8c9a3` (`navigation-accent` / `success-surface`) as text on light canvas or surface
  (`#f7f1e3` / `#fffcf5`): contrast is 1.61–1.77:1. Use `text-heading`/`text-muted` on light and
  reserve sage as fill or text on the dark `#254337` navigation.
- Use `text-muted` `#4c6457` on light surfaces (5.71–6.27:1). `#a9b8af`, the legacy dark-mode muted
  color, must not appear on light surfaces (1.83–2.02:1).
- Status-facing components pair semantic surface + text tokens (e.g., `error-surface` +
  `error-text` = 7.19:1) and include a text label; never color alone.
- Normalize off-scale raw gaps from Figma (6, 7, 9, 10, 11, 13, 14, 15, 17, 18, 19, 22px) to the
  spacing scale unless matching a measured layout constraint (sidebar, paddings, modal/sheet widths).
- No shadows: canonical frames contain zero effects. Use borders (`1px solid var(--color-border)`)
  and the existing scrim for modal elevation.

## Styling system

- The design is responsive at desktop ≥1200px, tablet 768–1199px, mobile <768px. Preserve the
  220px sidebar / 40px desktop padding, 66px compact nav + 24px tablet padding, and 16px mobile
  padding. Keep table/canvas scrolling local; preserve test name and status while scrolling results.
- Use `Inter` with the role tokens in `docs/handoff/tokens.json`. Do not add IBM Plex Mono from
  legacy frames; monospace/digest treatment in legacy `6:*` is not canonical.
- There is no dark-mode design for canonical `76:*`; do not implement `prefers-color-scheme` dark
  mode from the legacy palette without a design decision.

## Accessibility

- Target WCAG 2.2 AA. Keyboard focus must be visible (proposed focus token: 2px `#254337` outline,
  2px offset on light surfaces; `#a8c9a3` on dark navigation) — the Figma file does not draw focus.
- Use native controls or ARIA-correct equivalents; ensure dialogs trap focus and restore focus to
  the trigger, and drawers restore focus to the originating result row. Invalid drafts focus the
  first affected node; errors are announced with `role="alert"`/`aria-live` as appropriate.
- Announce loading and completion for async actions; keep the loading copy/state matrix behavior.
- Touch targets: measured mobile actions include 41px-high buttons; normalize to at least 44×44px
  (`layout.touch-target-min`). Labels at 11–12px are eyebrows only, never body copy.
- Respect reduced motion: provide the static equivalent described in the Motion section below.

## Motion

Motion is approved for Studio (full table in `DESIGN.md` "Motion").

- Every animation reflects a real state change; never fake progress or delay information or controls for effect.
- Use the `--motion-*` tokens in `docs/handoff/tokens.css` and keyframes in `frontend/src/motion.css`; do not hardcode durations or easings.
- Animate only `transform` and `opacity`. SVG handover envelopes move along a static edge path with `offset-distance`; nothing else animates layout, size, color or stroke.
- Card assembly staggers the first 12 nodes at 35ms and the rest together; at most 6 envelopes run at once; only RUNNING and WAITING_APPROVAL cards animate continuously.
- Wrap all motion in `@media (prefers-reduced-motion: reduce)` static equivalents: instant assembly, no envelopes, static rings for running/waiting, no success/failure moments, instant dialogs/drawers/tabs. There is no in-app toggle.
- Motion never carries state on its own: keep the text label and semantic color pair on every pill and card.

## Do not

- Do not copy the legacy `6:*` cream sidebar, IBM Plex Mono, fixed 1440×900 absolute positioning,
  or dark-mode palette into the new UI.
- Do not copy wireframe `62:*` visual styling; its screens define requirements/copy, not visuals.
- Do not implement authentication, evidence, report export or decision reasons as if the backend
  supports them; they are unresolved contract gaps (`api-reconciliation.md`).
- Do not send evidence payloads or free-text test content to telemetry; use entity IDs, version and
  request ID only, as required by `76:33`.
- Do not auto-retry a failed evidence read by starting a new run, and do not auto-replay unknown
  outcomes.
- Do not use `▾`, `→`, `＋`, `✓`, `○`, `·` as raw glyph icons without accessible semantics; replace
  with labeled controls/icon components when an icon system is chosen.
