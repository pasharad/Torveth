# Torveth product screens — local Figma plugin

Adds three implementation-aware screens and three interaction-state strips to the **existing** Torveth design file, without creating a duplicate file and without touching existing pages or frames.

- Target file: [Torveth - Frontend design](https://www.figma.com/design/ZRZjQ5WgESaUtThQsqRWCl/Torveth---Frontend-design)
- Target page created by the plugin: `13 · Product screens`
- Visual source of truth: canonical `76:*` frames, `DESIGN.md`, `docs/handoff/tokens.json`
- Implementation source of truth: `frontend/src` (Studio, Workflows, Run Monitor, Agents, Intelligence) and `agentic-qa-architecture/docs/specifications/core-data-model.md`

## Why a local plugin instead of a direct write

A Figma personal access token can **read** the file through `GET /v1/files/...`, but the public Figma REST API has no endpoint that writes canvas nodes. Figma's remote MCP endpoint requires OAuth. The officially supported non-destructive write path is therefore a local Figma plugin using the Plugin API, run inside the existing file.

The plugin has been executed in Figma Desktop against the target file. Page `13 · Product screens` (node `111:2`) contains the generated frames, and the existing `Page 1` top-level frames are unchanged. The generator and mock harness in this folder also verify layout geometry, text fit, tokens, and idempotency outside Figma; re-running the plugin in Figma replaces only its tagged frames.

**v2 (UX implementation round):** the frame set grew from 6 to 12 frames — the three primary screens were corrected to the v1.1/v1.2 Product decisions (QA Decision separated from task status, three equal activity types, waiting kinds, attempt finality, evidence completeness vs availability), and six supporting frames were added (task detail, inspector variants, publish/conflict dialogs, failure/decision flows, run dialogs) plus prototype wiring between primary navigation targets.

## Run it in Figma

1. Open the existing file: https://www.figma.com/design/ZRZjQ5WgESaUtThQsqRWCl/Torveth---Frontend-design
2. From the Figma editor menu choose **Plugins → Development → Import plugin from manifest…**
3. Select `design/figma-product-screens/manifest.json` in this repository.
4. Run **Torveth Product Screens** from **Plugins → Development**.
5. Review the new page **`13 · Product screens`**. The plugin selects and zooms to the six new frames.

The plugin has no UI, makes no network requests (`allowedDomains: ["none"]`), and contains no credentials.

### What is created

| Frame | Size | Position | Purpose |
|---|---|---|---|
| `13.1 · Project workbench` | 1440×900 | 0, 0 | Project nav, task table with separate TASK STATUS / QA DECISION columns, 5-step task journey, task intake (type, title/description, acceptance criteria, attachments, related suites/cases, workflow + published version, optional test cycle, environment), recent activity |
| `13.1D · Task detail` | 1440×900 | 1520, 0 | Task status lifecycle stepper, independent QA decision badge, description & context, test cycles, runs, QA decision with supersession chain, activity with Human/Agent/System attribution, agent recommendation (never final) |
| `13.1M · Start run dialog` | 1440×900 | 3040, 0 | Start-run confirmation: task, pinned workflow version, environment, run-outside-cycle option, run.start capability note |
| `13.2 · Workflow builder` | 1440×900 | 0, 1080 | Three equal activity groups (Human / Agent / Automated), Approval ≠ Human Activity note, no mandatory manager agent, canvas with parallel branches, selected Agent Team inspector with authority + pinned-at-publish notes, severity-badged validation (Error/Warning/Info), version history with draft/published/immutable semantics |
| `13.2V · Inspector variants` | 1440×900 | 1520, 1080 | Type-specific inspectors for the three equal activity types |
| `13.2M · Publish & conflict dialogs` | 1440×900 | 3040, 1080 | Publish confirmation with warning acknowledgment; revision-conflict resolution (compare / keep mine / reload — never silent overwrite) |
| `13.3 · Run workspace` | 1440×900 | 0, 2160 | Run state (orchestration) vs execution outcomes (quality) explicitly separated, progress with processed/executed split, pinned run context with mutable cycle, actor-attributed timeline, test cases with attempts/skip reasons, attempts & retry history with finality policy, evidence with policy + completeness vs availability, failure classification with agent proposal → human confirm, linked defect |
| `13.3F · Failure & decision flows` | 1440×900 | 1520, 2160 | Failure → defect → decision separation rules, classification chips, proposal/confirm/reclassify history, QA decision record with supersession and waiver semantics |
| `13.3M · Run dialogs` | 1440×900 | 3040, 2160 | Cancel-run destructive confirmation (pending activities marked cancelled, visible); record QA decision (single scope, recommendation reviewed then confirmed, immutability) |
| `13.1S · Workbench states` | 1440×232 | 0, 3140 | Empty, loading, error, permission, success |
| `13.2S · Builder states` | 1440×232 | 1520, 3140 | Empty canvas, validation errors, saving, revision conflict, published read-only |
| `13.3S · Run states` | 1440×232 | 3040, 3140 | Running, waiting for human (waiting_kind: manual_activity), cancelled, failed, evidence unavailable |

Prototype wiring between frames covers 9 flows: task row → task detail, Start run → confirmation dialog → run workspace, open run link → run workspace, open task → task detail, Publish → publish/conflict dialogs, record QA decision → decision dialog, create/link defect → failure & decision flows.

Re-running the plugin replaces **only** frames tagged with plugin data `generator=torveth-product-screens` on `13 · Product screens`. Any other frame placed on that page, every other page, and existing styles/components are left untouched. To remove the result manually, delete the page `13 · Product screens` (or use Figma undo).

## Design decisions

- **Shell and tokens** follow the canonical `76:*` frames: 220px dark-green workspace nav, `#f7f1e3` canvas, `#fffcf5` surface cards, 1px `#d7ddcf` borders, 12/14px card radii, 9px button radii, 6px status pills, Inter only, no shadows, gradients, blur, or icon fonts.
- **Navigation** adapts the existing Studio workspace categories (Projects, Workflows, Runs, Agents, Intelligence, Components, plus Configure: Environments, Runners, Members) into the canonical shell. Projects/Workflows/Runs are kept prominent because the task → workflow → run loop is the focus; Workflows and Runs are project-scoped in the backend even though the shell lists them at workspace level.
- **Forward-looking concepts are clearly framed as product UX, not claims about current backend endpoints.** `Task`, `Test Cycle`, `Test Attempt`, `Human Step`, `Agent Team`, and first-class defect references come from the proposed core data model; existing repo capabilities mapped into the screens are draft/versioned workflows with publish, run monitor, node configuration, approvals (bound to output digests), agents, model profiles, environments, runners, and intelligence. The backend/OpenAPI does not yet expose task, test-cycle, attempt, or defect endpoints.
- **Domain distinctions made visible:**
  - Task, Workflow version, and Run are separated in the workbench journey and in the run context card (published version is pinned and immutable).
  - Approval and Human step are separate palette categories and nodes, with an explicit note: approval is a decision gate, not human execution.
  - Parallel paths are separate labelled lanes with their own ports and nodes.
  - Failures, failure classification, and linked defects are separate concepts (`Failed` outcome vs `Product failure` classification vs `TOR-418` defect).
  - Test attempts preserve retry history: attempt number, timestamp, outcome, error/classification, retry reason, and final-attempt marker.
  - Outcomes cover Passed, Failed, Blocked, Skipped, and Inconclusive; failure classification covers Product, Test definition, Test data/setup, Environment/dependency, Runner/tool, and Inconclusive.
  - Evidence is opened in the context of the selected test case and attempt, not as a generic log.
- **New reusable patterns introduced beyond the existing canonical screens**: dense status-table row, compact filter chips, task journey stepper, compact form controls with text affix instead of a raw dropdown glyph, node cards with ports and branch lanes, version history rows, contextual evidence viewer with expected/actual comparison, attempt history block, classification chip grid, and outcome/assessment badges. They reuse the same token set and typography roles as `76:*`.

## Verification

```bash
cd design/figma-product-screens
npm run build    # concatenates src/*.js into code.js
npm test         # mock Figma plugin execution + assertions
npm run preview  # optional: HTML/Inter render + overflow check + PNGs (needs local Chrome)
```

`npm test` asserts: only one new page is created, existing page frames are untouched, six tagged frames exist with the expected names/sizes/positions, all text is Inter with loaded font styles and allowed sizes, only canonical token colors are used, no node leaves its frame bounds, no token appears in the bundle, re-runs replace only tagged frames while preserving user frames, and output is deterministic.

`npm run preview` renders the same node tree through a local HTML renderer using real Inter webfont metrics and checks every text box for horizontal/vertical clipping. These previews are approximations for review, not captures from Figma. Sample previews are in `previews/`.

In Figma Desktop 126.13.7 the plugin completed with `Torveth product screens ready on “13 · Product screens” (6 frames). Existing pages were not changed.` Figma REST `GET /v1/files/ZRZjQ5WgESaUtThQsqRWCl/nodes?ids=111:2` then returned the six frames at the expected positions and sizes, while `0:1` (`Page 1`) still held its 40 existing top-level frames.

## Files

```
manifest.json          local Figma plugin manifest (no network access)
code.js                generated single-file plugin bundle
src/00-kit.js          tokens, typography, node helpers, input/badge/button primitives
src/01-chrome.js       workspace nav and state strips
src/10-workbench.js    13.1 screen + 13.1S states
src/20-builder.js      13.2 screen + 13.2S states
src/30-run.js          13.3 screen + 13.3S states
src/99-main.js         idempotent page/frame creation and cleanup
build.mjs              source concatenation
test/mock-figma.mjs    minimal Plugin API mock for Node
test/verify.mjs        structural/token/geometry/idempotency tests
test/preview.mjs       HTML/PNG renderer and text overflow check
previews/              local-render review images (not from Figma)
```
