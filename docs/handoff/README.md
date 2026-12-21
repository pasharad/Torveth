# Torveth frontend design handoff

**Status:** design review + developer handoff (2026-12-21). This milestone adds design artifacts only; there is no frontend code in the repository yet.

## Source

- **Figma:** [Torveth - Frontend design](https://www.figma.com/design/ZRZjQ5WgESaUtThQsqRWCl/Torveth---Frontend-design?node-id=0-1)
- **File key:** `ZRZjQ5WgESaUtThQsqRWCl`
- **File version:** `2435452663588767546` (last modified `2026-12-21T14:19:04Z`)
- **Structure:** 1 page (`Page 1`), 40 top-level nodes: 39 frames (`6:*`, `62:*`, `76:*`) plus one hidden/empty non-rendering spec block (`75:2` "Complete frontend handoff").
- **Figma inventory:** **0 components, 0 component sets, 0 published styles, no variable collections.** Every visual value in the file is a raw node fill/stroke/text style. The REST variables endpoint returned 403 for the available token, and the file snapshot confirms no variable bindings exist.
- **Method:** read-only Figma REST (`v1/files/:key`, `v1/images`) with the desktop export JSON and renders. No Figma mutations were made.

## Read this first: canonical direction

The file contains **three visual generations**. Do not mix them:

| Generation | Frames | Palette / type | Status |
|---|---|---|---|
| **Canonical** | `76:*` — 15 frames: 08.1–08.4 flows + state strips, 09 journey, 10 state matrix, 11 handoff, 11S contract review, 12.1–12.3 responsive | Cream canvas `#f7f1e3`, forest sidebar `#254337`, surface `#fffcf5`, sage `#a8c9a3`, Inter only | **Implement this** |
| Legacy | `6:*` light (9 frames) and `6:*` dark duplicates (9 frames) | Cream sidebar `#fffaef`, card `#fffaef`, border `#ddd6c4`, muted `#53695b`; Inter + IBM Plex Mono; fixed 1440×900; dark palette on duplicate frames | Reference / divergent — do not copy |
| Wireframes | `62:*` — 6 boards (Projects, Components, Flow builder, Test results, Approval, Execution states) | Third palette `#27352e` / `#526059` / `#355544` / `#d8e7d6` / `#f5f5f2` | Requirements/copy clues only; not visual reference |

The newer `76:*` set agrees with the written **frontend handoff** (`76:33`) and **contract review** (`76:37`), including responsive rules and acceptance checks. It is the intended direction. Legacy and wireframe frames still expose requirements not re-drawn in `76:*` (e.g., actual list/table layouts, components configuration, results table, approval reason, export, execution state explanations); they are recorded in [`screens.md`](screens.md) with conflicts called out.

## Deliverables

| File | Purpose |
|---|---|
| [`audit.md`](audit.md) | Design review: generation divergence, system gaps, accessibility, copy/anti-slop findings, missing states, severity and required decisions |
| [`screens.md`](screens.md) | Canonical frame-by-frame specs, legacy/wireframe map, proposed routes, content and anatomy |
| [`components.md`](components.md) | Component inventory anchored to frame nodes, anatomy/states/tokens, missing components |
| [`states-and-interactions.md`](states-and-interactions.md) | State matrix, exact interaction-state copy, async/focus/accessibility behavior, run/outcome model |
| [`responsive.md`](responsive.md) | Breakpoint rules, measured frame layouts, coverage gaps and mobile/tablet constraints |
| [`api-reconciliation.md`](api-reconciliation.md) | Proposed routes/data/events reconciled against the real backend contract; contract gaps and open questions |
| [`tokens.json`](tokens.json) | Proposed DTCG-style tokens extracted from `76:*` (not a Figma export) |
| [`tokens.css`](tokens.css) | CSS custom properties for the same tokens |
| [`tailwind.preset.cjs`](tailwind.preset.cjs) | Tailwind preset bound to the CSS variables (optional; frontend framework not chosen) |
| [`.figma-suite/`](../../.figma-suite) | `figma-suite` workspace: config, token map, component contracts, code rules, 13 `figma-only` mappings, sync state |
| [`DESIGN.md`](../../DESIGN.md) | Design contract (tokens, component policy, voice, project decisions, open decisions) |

Run the contract check:

```sh
node ~/.agents/skills/figma-suite/scripts/check-contract.mjs --setup --project .
```

It currently passes: `Contract OK — 13 mapping file(s), 0 warning(s)`.

## Canonical frames

| Frame | Size | Surface | Notes |
|---|---|---|---|
| `76:2` 08.1 · Create project | 1440×900 | Projects + create dialog | Projects page background with 3 cards; 480px dialog; field validation, loading/success/error/cancel copy lives in `76:6` |
| `76:8` 08.2 · Create workflow | 1440×900 | Workflows + create dialog | Workflow card behind dialog; state copy in `76:12` |
| `76:14` 08.3 · Node settings | 1440×900 | Flow builder + inspector | 3-node canvas + 320px right inspector; state copy in `76:18` |
| `76:20` 08.4 · Test evidence | 1440×900 | Run results + evidence drawer | 2 result rows + 560px evidence drawer; state copy in `76:24` |
| `76:26` 09 · QA user journey | 1440×900 | Journey map | Project → Workflow → Configure → Validate → Publish → Run → Review → Report; branches for invalid draft, waiting approval, failure, unknown outcome |
| `76:30` 10 · QA state matrix | 1440×900 | Behavior matrix | Loading/empty/error/ready per surface + accessibility defaults |
| `76:33` 11 · Frontend handoff | 1440×900 | Handoff | Proposed routes, data shapes, UI events, responsive rules, acceptance checks — all marked PROPOSED |
| `76:37` 11S · Contract review notes | 1440×126 | Open assumptions | Lists what must be confirmed against backend/Markdown; explicitly says referenced Markdown/backend contract were not available when drawn |
| `76:39` 12.1 · Create workflow / 390px | 390×844 | Mobile create workflow | Compact nav + sheet |
| `76:42` 12.2 · Node settings / 768px | 768×900 | Tablet node settings | Compact nav + 360px right drawer over canvas context |
| `76:45` 12.3 · Test evidence / 390px | 390×844 | Mobile evidence sheet | Compact nav + full-width sheet below bar |

## Backend contract warning

Treat **`docs/control.openapi.yaml` + `docs/control.md`** as the confirmed backend contract. The Figma handoff (`76:33`/`76:37`) is **explicitly PROPOSED** and was drawn without that contract. There are major mismatches: workspace-scoped UUID paths, no login/signup endpoint, `viewer`/`editor`/`owner` roles (no Admin), no `description` on Project, no results/evidence/report endpoints, no decision reason field, and run start requiring a published version UUID plus `Idempotency-Key` and `scenario`. Read [`api-reconciliation.md`](api-reconciliation.md) before wiring anything. Do not invent responses or endpoints; resolve the P0 questions there first.

## Open questions (summary)

1. **Canonical design**: confirm `76:*` is authoritative and that legacy `6:*` (including the dark duplicates) is retired; confirm whether dark mode is required at all.
2. **Auth**: what replaces the legacy email/password login screen? Backend has CLI-provisioned bearer tokens, no signup/login endpoint, and `/v1/me`.
3. **Routes & navigation**: the handoff routes omit workspace scope and top-level `Workflows`/`Runs` list routes that the sidebar shows; how should frontend map them?
4. **Data shapes & versions**: backend `revision` is an integer for draft concurrency, published versions are UUIDs (not `v2` strings), `Project.description` is absent, and single-draft GET/result/evidence schemas are unspecified.
5. **Publish / run / decisions**: how does publish choose an approved component (required by backend)? How is `Idempotency-Key` generated? What is `scenario` in production UI? Decision requires an approval gate `id` and has no `reason` field though design requires a reason and shows actor/reason.
6. **Missing API surfaces**: results, evidence access, report export, retry semantics, realtime/event transport, global run list, field-level validation errors, and status enums are not defined in OpenAPI.
7. **Design system**: no real Figma components/variables/styles; decide whether to model them in Figma or proceed code-first using the `.figma-suite` mappings/tokens. Decide icon library, focus/hover/disabled styling, mobile nav menu, RTL/localization, and typography/spacing consolidation.

## Recommended next steps

1. Resolve the P0 items in `api-reconciliation.md` with backend/product; amend `docs/control.openapi.yaml` or the UI proposal before implementation.
2. Confirm canonical direction and the open design decisions in `DESIGN.md`.
3. Scaffold the frontend against `docs/handoff/tokens.css`/`tokens.json` (or Tailwind preset), and implement screens using `states-and-interactions.md` + `responsive.md` as behavioral requirements.
4. Add real component mappings and Figma variables/components if the design moves into Figma; run `figma-suite` sync and re-check the contract.
