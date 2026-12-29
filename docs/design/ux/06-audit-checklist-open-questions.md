# 06 — Design Audit Checklist, Assumptions & Open Questions

## 1. Self-review checklist (Brief §10) — status after this package

- [x] Every required entity has a clear home and discoverable path (01-IA §2).
- [x] Task, Cycle, Run, Test Execution, Attempt never conflated (S1–S5; IA badges).
- [x] Human Activity and Approval distinct (S4 palette/inspector; Domain §5.7).
- [x] Failure and Defect distinct (S5, S8; recommendation card vs decision record).
- [x] QA Decision and operational statuses distinct (S1 columns, S2 panels).
- [x] Every primary screen has loading/empty/error/permission states (04 §1 matrix — *frames to be produced in Figma strips before final handoff*).
- [x] Publish severity and autosave behavior match PRD (S4; canonical Error/Warning/Info rule; autosave + checkpoint + conflict).
- [x] Responsive and keyboard behavior documented (04 §4; canvas outline alternative).
- [x] No unresolved product assumption is hidden (all listed below).

Remaining design TODOs before Figma handoff: produce frames for S2, S3, S6–S10; update 13.xS strips to full state matrix (§04); add 768/390 responsive variants; prototype reactions per `02-user-flows.md` (fixes F-20/F-22); convert new frames to Auto Layout (F-21).

## 2. Explicit assumptions (documented, not hidden)

1. **A-1** Agent Teams may contain Human and AI members (per Domain Model §5.13/§2 Collaboration). The prior audit's F-13 flagged the opposite reading of the older spec; the v1.0 Domain Model resolves it — mixed teams are assumed and labeled per member.
2. **A-2** Task status set uses the baseline lifecycle (Draft→…→QA Complete) with Cancelled/On Hold; custom transitions deferred (DM §5.1, PRD open decision 1).
3. **A-3** Test Cases are Project-scoped (no cross-project sharing) per DM §9 baseline.
4. **A-4** Warning-level validation requires per-warning acknowledgment at publish time (single canonical rule resolving F-12). If Product prefers a blanket "acknowledge all", the publish modal copy changes only.
5. **A-5** "Runner group" surfaces as read-only policy default until the backend supports the entity (design avoids F-17 by not implying unsupported overrides).
6. **A-6** Cycle purpose labels (Initial Testing, Retest, …) are free-text labels, not a hard-coded enum (DM §5.4).
7. **A-7** No AI confidence/quality scores shown anywhere; agent outputs render as labeled recommendations with rationale and evidence links only.
8. **A-8** Reports are snapshots: no live-updating report views; regenerating creates a new snapshot with its own scope banner.

## 3. Open product questions (raised, not silently decided)

| ID | Question | Impact | Recommended alternative |
|---|---|---|---|
| OQ-1 | Exact QA Decision supersession/reopen rules (PRD open decision 5): can a decision on a Cycle be reopened after Cycle completion, and who may supersede a Task-scope decision? | Medium — S2/S3/S9 history UI | Append-only with explicit "Supersede" action requiring `qa-decision` permission + reason; render chain, keep all records. |
| OQ-2 | Test Suite versioning strategy (PRD open decision 2): immutable suite version vs execution-time membership snapshot. | Medium — S7 UI and handoff H-3 | Execution-time snapshot (cheaper, satisfies DM rule 7); revisit immutable versions if editing history disputes arise. |
| OQ-3 | Requirement entity: native vs imported references (PRD open decision 3) — Coverage & Traceability report (S10) needs the answer. | Medium — S10 coverage metrics | v1: imported external requirement references (links) with coverage metrics computed over testable linked requirements only; N/A otherwise. |
| OQ-4 | Defect sync conflict field-level source-of-truth (PRD open decision 6). | Medium — S8 conflict UI | Field-level precedence: local audit fields (status rationale, links) never overwritten; external text fields two-way with conflict list requiring human resolution. |
| OQ-5 | Evidence retention defaults + expiry presentation (PRD open decision 7): when evidence expires, metrics must not falsify history. | Medium — S5 evidence viewer, S10 metrics | Show "Evidence expired — outcome retained" state; metrics show Evidence Completeness with expired items excluded from numerator and listed in exclusions. |
| OQ-6 | Per-run retry/timeout override precedence (PRD open decision 10) — needed before S1 execution config shows editable fields. | Low — S1 fields hidden until decided | Keep read-only defaults in v1 UI; add overrides after policy exists. |
| OQ-7 | Personal vs Workspace Model Profile precedence UX (PRD open decision 9) — affects Intelligence screens (existing, out of P0 scope here) but referenced from Agent Team inspector. | Low | Inspector shows resolved profile with scope chip; precedence decided by Product before v1. |
| OQ-8 | Whether a Test Attempt may be reclassified after the parent Test Execution has a final outcome and after a QA Decision referencing it exists (chained supersession). | Medium — S5/S9 | Allow reclassification with reason (DM §5.9 allows later reclassification); decision history shows a "classification changed after decision" notice rather than mutating the decision. |
| OQ-9 | F-02 outcome mapping: do Blocked/Inconclusive/Error become new backend enums or composite statuses? | High — blocks Run Workspace implementation | New first-class enum values (matches DM §5.6 exactly; avoids conflation). |
| OQ-10 | Cancellation of a Run while it holds the Waiting-for-Human state: does the pending human activity get an explicit "cancelled" notification record? | Low — S5 timeline | Yes: timeline records cancellation event attributed to canceller; pending activity shows "Run cancelled" state. |

## 4. Feasibility flags (Brief §9: document with impact + alternative)

1. **Autosave** (S4): current API is explicit-save with revision conflict. Design keeps autosave per DM §5.2 requirement; alternative if expensive: debounced autosave writing minor revisions + explicit checkpoint for named revisions — backend H-13 either way.
2. **Cycle→Runs list** (S3): trivial once H-2 exists; until then, Run Workspace keeps Cycle as label-only (today's F-03 gap) — flagged as **not implementable before H-2**.
3. **Evidence viewer richness** (S5): v1 renders screenshots/logs/textual evidence inline; video/perf viewers are P1 per FR-10 — specified as placeholder states, not promised UI.
4. **Canvas keyboard alternative** (S4): full outline/tree editing is significant frontend work; minimum viable alternative shipped first: read-only outline with keyboard node selection + inspector editing, full keyboard node authoring as fast-follow. Both satisfy Brief §8 only if authoring is eventually possible — fast-follow is committed, not optional.

## 5. Design audit checklist (for reviewing *future* design frames)

- [ ] Domain separations verbatim from Brief §6 present on screen.
- [ ] Every metric: numerator/denominator/scope/exclusions/N-A inspectable; no N/A-as-zero.
- [ ] Status = color + label; contrast pairs from the 13-token palette only.
- [ ] 44 px controls; ≥14 px essential copy; 28 px pills (24 px documented variant); canonical radii.
- [ ] States per 04 §1 matrix for the screen's row.
- [ ] Confirmation/guard for every destructive action (04 §2 table).
- [ ] Responsive variants at 768/390 verified; Auto Layout used.
- [ ] Actor-type attribution visible wherever audit events render.
- [ ] No confidence scores; recommendations labeled as recommendations.
- [ ] No entity renamed/merged to simplify a screen — conflicts go to §3 of this document.
