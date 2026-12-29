# Torveth v1.3 Figma UX Implementation Handoff

**Status:** Ready for frontend handoff  
**Date:** 2026-12-29  
**Scope:** Implement the actual UI/UX in Figma for the three core areas — Project Workbench/Task Intake, Workflow Builder, Run Workspace — with supporting states, reusable components, prototype interactions, QA review and a handoff document.

---

## 1. What was implemented

All work was generated into the existing Figma file **Torveth – Frontend design** (`ZRZjQ5WgESaUtThQsqRWCl`) via the local plugin in `design/figma-product-screens`. The plugin creates/replaces only the `13 · Product screens` page and does not touch the canonical `76:*` set, Page 1, or any existing styles/components.

| Frame | Figma position | Purpose |
|---|---|---|
| **13.1 · Project workbench** | 0, 0 | Task list, separate `QA DECISION` column, 5-step journey, intake form, recent activity |
| **13.1D · Task detail** | 1520, 0 | Task status stepper, independent QA Decision, runs, cycles, activity history, agent recommendation |
| **13.1M · Start run dialog** | 3040, 0 | Start-run confirmation (task, pinned workflow version, environment, cycle) |
| **13.2 · Workflow builder** | 0, 1080 | 3 equal activity groups, Approval≠Human note, canvas, Agent Team inspector, validation, version history |
| **13.2V · Inspector variants** | 1520, 1080 | Type-specific inspectors: Human activity, Agent/team, Automated activity |
| **13.2M · Publish & conflict dialogs** | 3040, 1080 | Publish with warning acknowledgement; conflict resolution |
| **13.3 · Run workspace** | 0, 2160 | Run state vs outcomes, progress, test case list, attempt history, evidence, failure classification, linked defect |
| **13.3F · Failure & decision flows** | 1520, 2160 | Failure → defect → decision separation; classification chips; QA decision record |
| **13.3M · Run dialogs** | 3040, 2160 | Cancel run (destructive) and Record QA decision dialogs |
| **13.1S · Workbench states** | 0, 3140 | empty, loading, error, permission, success |
| **13.2S · Builder states** | 1520, 3140 | empty canvas, validation error, saving, revision conflict, published read-only |
| **13.3S · Run states** | 3040, 3140 | running, waiting for human, cancelled, failed, evidence unavailable |

**Generated node totals:** 12 frames, 1 242 nodes, 710 text layers, 10 prototype links.  
**Verification:** `npm run build && npm test` passes; `npm run preview` renders all 12 frames with 0 text-fit issues and no nodes outside frame bounds; `node test/strict-check.mjs` reports 0 API violations; the generator was run in the live Figma file and a read-back plugin confirmed all 12 frames and 10 prototype links. [Updated Tue Dec 29 2026 after live run.]

---

## 2. v1.1 / v1.2 Product corrections implemented

| Decision | Where it appears |
|---|---|
| QA Decision is immutable and explicitly supersedes; never edits or deletes | 13.1D QA Decision card (“Decisions are immutable…”); 13.3F decision flow; 13.3M record dialog helper |
| Decision scope is exactly one (task or cycle) | 13.3F decision record; 13.3M dialog body |
| Run state is orchestration-only; outcomes are quality-only | 13.3 header caption; 13.3F footer |
| One Run = one Task + one immutable Workflow Version; cycle optional | 13.3 Run context card; 13.1M confirmation dialog |
| Attempt finality rendered from backend API (`latest_completed_attempt_wins`) | 13.3 attempts block (“derived by policy … rendered from API fields”) |
| Failure, Defect, QA Decision are distinct records | 13.3F failure → defect → decision flow; 13.3 failure classification + defect sections |
| Evidence completeness at finalization; availability is separate; no default TTL | 13.3 Evidence note; 13.3S evidence unavailable state |
| Human Activity ≠ Approval; no mandatory Manager Agent | 13.2 palette note; 13.2V Human inspector note; Agent/team authority note |
| Three equal activity types (Human / Agent / Automated) | 13.2 palette groups; 13.2V three inspector panels |
| Agent proposes, authorized human confirms QA Decision | 13.1D agent recommendation card (“NOT FINAL”); 13.3F agent proposal → human confirm history |
| No confidence scores shown as final | Removed any “0.86” type numbers; rationale text only |
| Rejected workflow version cannot return to Draft | 13.2 version history (Superseded) |
| Run can be assigned/reassigned to a cycle | 13.3 context TEST CYCLE row with “Change” |
| Cancellation marks pending activities/approvals cancelled visibly | 13.3M Cancel run dialog; 13.3S cancelled state |
| Evidence policy Required/Recommended/Not Required, missing required evidence communicated without blocking | 13.3 Evidence `Policy · Required` badge + completeness note |

---

## 3. Reusable components / behaviors documented in frames

- **Navigation:** workspace sidebar (Projects/Workflows/Runs/Agents/Intelligence/Components, Configure sub-items).
- **Status badges:** success/warning/error/neutral/subtle/outline tones, 6px radius, 11px semibold.
- **Chips:** human/agent/system actor type chips (used in task detail, run workspace, flow frames).
- **Select control:** 44px height, label, helper line, dropdown chevron mark.
- **Textarea / input fields:** 44px canonical control height, explicit policy notes.
- **Modal dialog:** overlay + centered dialog with title, tag, body, actions, helper; supports destructive and confirmation variants.
- **Switch:** visible ON/OFF state with label.
- **Validation card:** error/warning/info tone rows with severity rule footer.
- **Canvas node:** rounded cards with ports and connector lines (preserved from v1 generator).
- **State strip cards:** 5-card horizontal strip per area, each with tone, headline and behavior description.

---

## 4. Prototype flows and wiring

The plugin resolves prototype reactions to real destination frame IDs. 10 wired hotspots map to the 9 required flows:

| # | User flow | Trigger (frame) → Destination |
|---|---|---|
| 1 | Create task + associate workflow | 13.1 Task intake **Start run…** → 13.1M Start run dialog |
| 2 | Confirm and start run | 13.1M **Confirm & start run** → 13.3 Run workspace |
| 3 | Open task detail | 13.1 selected task row → 13.1D Task detail |
| 4 | Open builder and configure activity types | 13.2 canvas/inspector + adjacent 13.2V Inspector variants |
| 5 | Validate workflow / publish | 13.2 **Publish…** → 13.2M Publish & conflict dialogs |
| 6 | Open run and inspect executions | 13.1 activity link “Open run r-2041” → 13.3 Run workspace; 13.1D run row r-2041 → 13.3 Run workspace |
| 7 | Inspect failed execution + attempts | 13.3 test case list + attempts/retry history (in-frame); linked 13.3F |
| 8 | Attach/inspect evidence; record/classify failure; create/inspect linked defect | 13.3 evidence + failure classification + **Create or link defect** → 13.3F Failure & decision flows |
| 9 | Review final QA Decision | 13.3 **Record QA decision…** → 13.3M Run dialogs |

Flows 4 and 7–8 are also supported by adjacent/spec frames (13.2V, 13.3F) and in-frame content rather than only cross-frame wires, which keeps the prototype navigable without adding artificial buttons.

---

## 5. What was preserved vs changed

**Preserved from v1 generator:**
- 13-token palette (`C.*` constants), Inter-only typography, no shadows/icons/gradients.
- 220px dark-green workspace sidebar, `fffcf5` surface cards, 1px `d7ddcf` borders, 12/14px card radii.
- Overall 3-area layout (workbench 2-column, builder 3-pane, run workspace 3-column).
- Canvas node/connector rendering in builder, run workspace evidence viewer layout.
- Idempotent plugin behavior: re-running replaces only tagged frames.

**Changed / corrected:**
- v1.1/v1.2 semantic corrections across all three primary screens (see section 2).
- New `modal()`, `selectControl()`, `switchControl()` and prototype `wire()` primitives in `00-kit.js`.
- Control height standardized to 44px where possible (fixes design-audit F-08).
- No 10px body text; 10px reserved for micro labels/eyebrows only (fixes design-audit F-09).
- Frame set expanded from 6 to 12 frames.
- Prototype reactions added for the first time (file previously had 0 reactions).

---

## 6. Frontend dependencies

| Dependency | Implication |
|---|---|
| **Capability-based permissions** | UI shows/hides actions by capability: `task.manage`, `run.start`, `run.cancel`, `workflow.edit`, `workflow.publish`, `case.approve`, `failure.classify`, `qa.decide`, etc. (exact IDs from Backend). Frames mark required capabilities in helpers. |
| **Backend field names** | Attempt finality field: backend policy name (`latest_completed_attempt_wins`) rendered verbatim. Manual-activity wait: `waiting_kind: manual_activity`. Decision confirmation uses `decision.confirm` capability. |
| **Immutability / supersession** | Decision UI must never offer Edit/Delete; supersede with mandatory reason. Workflow published versions read-only. |
| **Evidence completeness vs availability** | UI communicates missing required evidence without blocking outcome recording; binary availability may differ from completeness timestamp. |
| **Test case / suite versions** | Suite resolves to concrete test-case versions at run start; run plan stores snapshot. |

---

## 7. Remaining gaps / unresolved questions

| # | Item | Owner / next step |
|---|---|---|
| 1 | **Agent Team Builder standalone screens** were deferred from this scope per assignment. | Backend/Product to schedule follow-up milestone. |
| 2 | **Integration steps** are shown as planned, not implemented. | Product confirmation of roadmap. |
| 3 | **Icons / illustrations** are omitted (flat frames only). If icons are later required, they must be sourced from the canonical `76:*` iconography. | Design/frontend to evaluate. |
| 4 | **Responsive mobile breakpoints** are not explicitly designed; the current frames are desktop-first. | Frontend may implement responsive wrappers using existing tokens. |
| 5 | **Figma REST/MCP automated write** remains unavailable without owner PAT; the proven write path is the local plugin. | Owner to run the plugin in Figma Desktop or re-provide PAT if REST write becomes available. |

---

## 8. How to view / update the implementation

1. Open the Figma file: https://www.figma.com/design/ZRZjQ5WgESaUtThQsqRWCl/Torveth---Frontend-design
2. In Figma Desktop: **Plugins → Development → Import plugin from manifest…** → select `design/figma-product-screens/manifest.json`
3. Run **Torveth Product Screens**; review page `13 · Product screens`.
4. To regenerate after local edits:
   ```bash
   cd design/figma-product-screens
   npm run build   # concatenates src/*.js into code.js
   npm test        # mock verification
   npm run preview # optional PNG render + overflow check
   ```
5. Commit the updated `code.js` and any `src/*.js` changes; push to the milestone branch.

---

## 9. QA summary

- ✅ All 12 frames generated with canonical tokens and typography.
- ✅ No node outside frame bounds; no text overflow; 0 text-fit issues in preview.
- ✅ 10 prototype links wired and resolved to real destination frames.
- ✅ v1.1/v1.2 Product corrections reflected across screens.
- ✅ Key domain distinctions visible: Task/Run/Workflow, Human vs Approval, Failure vs Defect, agent recommendation vs QA decision, run state vs outcome, evidence completeness vs availability.
- ✅ Idempotency verified: re-running the plugin replaces only tagged frames and preserves user-added frames on the page.
- ✅ Live file verified (Tue Dec 29 2026): generator run in Figma Desktop produced all 12 frames (1 242 nodes, 710 text layers) and 10 prototype links; a read-back plugin confirmed the counts in the real document. [Live check — the plugin replaced only `generator=torveth-product-screens` frames.]

**Readiness statement:** The Figma implementation is sufficient for frontend engineering. All three core areas, their supporting states, the required prototype flows, and the v1.1/v1.2 Product corrections are implemented and QA-checked.
