# Design Product Review Resolution — v1.2

**Date:** 2026-12-29 · **Scope:** resolution of the v1.1 review — Final Product Corrections; supersedes the v1.1 resolution sections below where noted.
**Result:** IA, navigation, journeys and screen structure accepted. All previously resolved Product decisions remain authoritative. This round applies only the two final corrections plus a consistency pass. **No Figma edits; no frames created or claimed.**

## 1. Product decisions and where they are implemented

### v1.2 Final Corrections (this round)

| # | Decision (final) | Implemented in |
|---|---|---|
| FC-1 (§1) | Immutable Test Case/Suite review lifecycle: versions immutable once submitted; Approve = version-specific approval record; Reject/Request Changes = version-specific rejection record with mandatory reason (rejected version never modified or silently returned to Draft; remains in history); further editing = new Draft version; previously approved versions remain approved and usable; `latest_approved` = latest approved, not latest edited; UI distinguishes version content state / review state-history / current editable Draft / latest approved — no single parent-level Approved badge | 02 Journey C · 03 S6/S7 · 04 §3/§4 (version review-state set) · 05 H-3 + edge case 17 |
| FC-2 (§2) | Duplicate Test Execution resolved (removes R-6): one logical Test Execution per Test Case Version per Run; multi-Suite membership never duplicates; Suite views reference the same Execution; retry = new Attempt; another Run = new Execution | 02 Journeys A/C · 03 S5/S6/S7/S10 · 04 §4 (suite-reference note) · 05 H-3/H-4 + FE note + edge case 16 |
| FC-3 (§3) | Attempt finality: UI explicitly distinguishes Active Attempt / Latest completed Attempt / Historical completed outcome / Finalized Execution outcome; a running retry never presents the previous completed result as the final outcome; finality rendered from exact revised-contract API field names — no frontend-only rule | 03 S5 + acceptance · 04 §2/§4 · 05 H-4 + FE note + edge case 18 · 06 R-2 (re-scoped as backend dependency) |
| FC-4 (§4) | Final consistency pass verified: outcome vs classification separate; Failed ≠ automatic Product Failure; classification only on Failure records; Cycle membership mutable/audited vs Task+Version fixed context; Evidence Completeness historical vs Availability current; Run state vs outcome independent; defect/decision confirmation via actual backend capabilities; no resolved decision reintroduced as Open Question | 06 §1 · verified across all six documents |

### v1.1 decisions (carried forward, unchanged)

| # | Decision (final) | Implemented in |
|---|---|---|
| 2.1 | QA Decision supersession: immutable; explicit supersede with `qa.decide` + mandatory reason; history visible; Cycle lifecycle untouched; no edit/delete affordances | 02 Journey A/E · 03 S2/S9 · 04 §3 · 05 H-9 |
| 2.2 | Suite versioning per ADR-007: immutable versions; pinned/`latest_approved`; Run-start resolution; snapshot in Run plan; OQ-2 resolved, snapshot-only alternative withdrawn | 02 Journey C · 03 S7 · 05 H-3 · 06 §2 |
| 2.3 | External/imported Requirement References only in v1; Coverage N/A without complete inventory; explained in S6/S10 | 01 §2 · 02 Journey F · 03 S6/S10 · 05 H-11 |
| 2.4 | Defect sync: local system of record; read-only external metadata; no two-way text sync; visible/auditable conflicts; external status never shown as local status | 03 S8 · 04 §2/§4 · 05 H-8 |
| 2.5 | Evidence: no 7-day Artifact TTL applied; no policy = no auto expiry; metadata queryable after binary expiry; completeness at finalization time; availability displayed separately | 02 Journey F · 03 S5/S10 · 04 §2/§4 · 05 H-6/H-11 |
| 2.6 | Retry/timeout: no automatic Run-level retry in v1; Attempt retry only; explicit re-run action; Temporal retries not shown as Attempts; effective timeout display only where supported; no configurable Run retry UI; Runner Group only where backed | 02 Journey A · 03 S1/S5 · 05 H-4 + FE notes · 06 A-5 |
| 2.7 | Model Profile precedence deferred; no new UX | 06 §4 |
| 2.8 | Reclassification after Decision: append-only; reason required; visible historical notification; Decision never mutated | 02 Journey E · 03 S2/S9 · 04 §3/§4 · 05 H-7 |
| 2.9 | Outcomes exactly `Passed/Failed/Blocked/Skipped/Inconclusive/Error`; Run state a separate machine (`Queued/Running/Waiting for Human/Completed/Failed/Cancelled`); Error = tooling | 01 §5 · 02 (all) · 03 S5 · 04 §2 · 05 H-4/H-5 |
| 2.10 | Cancellation: pending Manual Activities marked Cancelled (timeline-visible, actor/timestamp/reason); pending Approvals shown cancelled/not actionable | 02 Journey A · 03 S5 · 04 §1/§3 · 05 H-5 + edge case 13 |
| §3 A | QA Decision never auto-changes Task status; separate authorized operation; Task creation independent of Run creation | 02 Journey A · 03 S1/S2 |
| §3 C | Review: approve = approve a specific immutable version; reject/request-changes = return to revision with reason (≠ archive); approved versions remain usable after new versions | 02 Journey C · 03 S6 · 04 §3 · 05 H-3 |
| §3 D | Cycle: post-completion Run assignment; ≤1 Cycle; explicit audited reassignment; completed/cancelled Cycle read-only; completion requires terminal Runs; unresolved-Failures acknowledgment; history inspectable | 02 Journey D · 03 S3 · 05 H-2 + edge cases 3/12 |
| §3 E | Failure creation: auto only for Failed + diagnosable infra/tooling Error; Inconclusive/Blocked never auto; explicit recording with rationale; classification on Failure records; Skipped = skip reason; Defect always explicit | 02 Journey E · 03 S5/S8 · 05 H-7/H-8 |
| §3 B | Severity preserved (Error blocks / per-warning acknowledgment / Info advisory); no unsupported palette items shown as implemented; categories separated; Agent Team = Workflow configuration element, pinned at publish; waiting kinds distinguished | 02 Journey B · 03 S4 · 05 H-14 |
| §4 S1 | Assignee column removed; retry controls removed; only supported config; no hard-coded key prefixes; Decision separate from status; Run-outside-Cycle explicit | 03 S1 · 05 §2/§3 |
| §4 S2 | Task-scope vs Cycle-scope Decisions separated; supersession history; no implied status change; reclassification notification | 03 S2 |
| §4 S3 | Current membership vs membership history; post-completion assignment; read-only after completion; terminal-Run gate; unresolved Failures in summary | 03 S3 |
| §4 S4 | Team composition pinned into published Version/Run context; unsupported categories removed/flagged; pending-save + conflict recovery; keyboard authoring = Production gate | 03 S4 · 04 §4/§5 · 06 §6 |
| §4 S5 | Task/Version immutable context; Cycle = mutable audited association; active vs latest-completed vs finalized Attempt (no early final label); classification only on Failure; waiting kind; cancellation of pending actions; completeness vs availability | 03 S5 · 04 §2 |
| §4 S6/S7 | Version-specific review state; derived current-status allowed with per-version history; edit→new Draft; `latest_approved` semantics; reject ≠ archive; snapshots reproducible; duplicate-execution semantics flagged (R-6) *(superseded in v1.2: R-6 resolved by FC-2 — one logical Execution per Test Case Version per Run)* | 03 S6/S7 · 06 §5 (R-6 resolved) |
| §4 S8/S9 | Local vs external status separated; write-back removed; explicit supersession with reason; reclassification notifications; waivers independent | 03 S8/S9 |
| §4 S10 | Snapshot P0; exports P1; Requirement Coverage N/A rules; completeness at finalization; availability separate; unique confirmed Defects; Error separate | 02 Journey F · 03 S10 · 05 H-11/H-12 |
| §5 | Capability-driven permissions (`task.manage`…`integration.manage`, illustrative); API-consumed effective permissions; no invented role hierarchy | 01 §4 · 04 §5 · 05 H-16 + FE notes · 06 A-10 |

## 2. Resolved open questions

All ten v1.0 open questions (OQ-1…OQ-10) are resolved or deferred by the v1.1 review — mapping in `06-audit-checklist-open-questions.md` §2. **v1.2 additionally resolves R-6** (duplicate Test Execution across Suites): one logical Test Execution per Test Case Version per Run (FC-2 above); it is removed from Open Questions and appears nowhere as unresolved. Remaining open items are R-1…R-5 in `06 §5`, of which R-2 is now purely a Backend-contract dependency (finality field names).

## 3. Deferred decisions

1. Personal vs Workspace Model Profile precedence (2.7) — no UX created.
2. Task status customization / transition matrix (PRD open decision 1).
3. Release entity / multi-Task release assessment (PRD open decision 8).
4. Evidence storage backend and retention defaults (PRD open decision 7).
5. Integration step type — P1/deferred; must not appear as implemented.

## 4. Contradictions found and corrected

| # | v1.0 contradiction | v1.1 correction |
|---|---|---|
| C-1 | Journey A implied the QA Decision updates Task operational status | Decision recorded independently; Task status transition is a separate authorized operation (02 Journey A, 03 S1/S2) |
| C-2 | Journey C reject path led to "Archive with reason" (rejection silently meant archive) | Reject/Request changes returns the version to revision with recorded reason; Archive is a separate operation (02 Journey C, 03 S6) |
| C-3 | v1.0 proposed snapshot-only Suite versioning as an alternative (OQ-2) | Withdrawn; ADR-007 immutable Suite versions + Run-plan resolution snapshot (02 Journey C, 03 S7) |
| C-4 | v1.0 F-17 fix kept "Retry limit / Timeout / Runner group" as read-only defaults (implied the entities exist) | Removed; only supported execution config displayed; Runner Group only where backed (03 S1, 05 §2) |
| C-5 | v1.0 F-13 resolution assumed standalone Agent Team step; palette categories presented as implementable | Agent Team = Workflow configuration element; unsupported categories removed from active palette or visibly flagged as future (02 Journey B, 03 S4) |
| C-6 | v1.0 presented Cycle membership as "pinned at start" alongside immutable Run context | Task/Workflow Version pinned immutable; Cycle membership is a mutable, audited association (03 S5) |
| C-7 | v1.0 classification could appear on any outcome (audit F-19 partially addressed) | Classification exists only on Failure records; Skipped shows skip reason; auto-Failure only for Failed + diagnosable Error (02 Journey E, 03 S5) |
| C-8 | v1.0 reported Evidence Completeness without separating binary expiry; implicitly allowed retroactive downgrade | Completeness pinned to finalization time; availability shown separately; no retroactive downgrade (03 S5/S10, 05 H-6) |
| C-9 | v1.0 role-suffix permissions ("QA Operator+", "QA Reviewer+") implied an approved role hierarchy | Replaced with capability-driven gating consuming API effective permissions (01 §4, 05 H-16) |
| C-10 | v1.0 S10 kept exports in P0 acceptance | Exports moved to P1; snapshot remains P0 (02 Journey F, 03 S10) |
| C-11 | v1.0 marked states "✅" in a text table, implying design completeness | State matrix rewritten with Specified/Designed/Verified; nothing D/V without Figma/prototype evidence (04 §1, 06 §7) |
| C-12 | v1.0 hard-coded entity key prefixes (`TASK-`, `CY-`, `R-`) in component spec | API-rendered keys only; specs use placeholders (01 §3, 03 S1, 06 A-9) |
| C-13 | v1.0 Task list included an Assignee/Owner column | Removed pending an authoritative API field (03 S1, 05 H-1) |
| C-14 | v1.0 QA Decision flow allowed "undo window" thinking on decisions (supersede-vs-edit ambiguity) | Decisions immutable; explicit supersede with mandatory reason; no edit/delete affordances (04 §3, 03 S9) |
| C-15 | v1.0 S5 could label the latest completed Attempt as "final" while a retry was running | Active / latest-completed / finalized distinction; final marker only at finalization (03 S5, 04 §2) |

## 5. Status table — Specified / Designed / Verified (summary)

Full per-screen matrix: `04-states-and-interactions.md` §1. Summary:

| Category | Specified | Designed | Verified |
|---|---|---|---|
| Screens S1–S10 with v1.2 corrections | All ten | S1, S4, S5 (outdated v1.0 frames; v1.1+v1.2 corrections pending redraw) | none |
| State matrix cells (04 §1) | ~95% of required cells | 12 cells (13.xS strips, partial rows) | none |
| User flows A–F (Mermaid) | All six, incl. v1.2 Journey C lifecycle | — | none (0 prototype reactions in Figma) |
| Components (04 §4) | All deltas incl. v1.1+v1.2 additions (supersession list, external-metadata panel, evidence-availability badge, waiting-kind pills, reclassification banner, keyboard-authoring set, version review-state set, suite-reference note, four-way attempt finality) | 0 components as Figma instances (file has 0 components) | none |
| Responsive variants (768/390) | Specified | 0 exist | none |
| Accessibility verification | Checklist specified | none | none |

**No design item is marked complete without evidence.** Nothing is Verified; "Designed" applies only to the three pre-existing 13.x frames, whose content predates the v1.1 and v1.2 corrections and must be redrawn.

## 6. Remaining dependencies on Backend

1. Domain model extension (Task, Cycle, Execution/Attempt, Failure, Defect, Decision, Waiver, Agent Team, Human Activity) — prerequisite for S1–S3, S5–S10 implementation (audit F-01, unchanged).
2. H-1…H-16 API surfaces (05 §1), notably: decision supersession endpoint semantics (H-9); waiting_kind on Run state (H-5); evidence completeness vs availability fields (H-6); membership history events (H-2/H-15); Suite resolution snapshot in Run plan (H-3); pinned Agent Team snapshot in published Version (H-14); effective-permissions endpoint (H-16).
3. Final capability identifiers / permission matrix (R-1).
4. Documented final-outcome policy for Test Executions (R-2).
5. Audit event taxonomy for membership changes and pending-action cancellation (R-4).
6. ~~Confirmation of duplicate-execution semantics for shared Test Cases~~ **Resolved in v1.2 (FC-2)** — removed as a dependency.
7. Exact API field names for Attempt finality (active / latest-completed / finalized Execution outcome) and for version review records (approval/rejection with reason) — UI binds to these names; no frontend-only rules (FC-1/FC-3, 05 H-3/H-4).

## 7. Remaining Figma deliverables (next round, after v1.2 Product approval)

1. Corrected S1, S4, S5 frames incorporating v1.1 + v1.2 changes.
2. New frames: S2 Task Detail, S3 Cycle Detail, S6 Test Case Library (incl. version review-state set, four-lifecycle-concepts layout), S7 Test Suite Library (incl. suite-reference note), S8 Defect Detail, S9 Quality Decision Center, S10 Reporting (deduplicated execution counts).
3. Full corrected 13.xS state strips covering each screen's complete matrix row (04 §1), including v1.1/v1.2-specific states (pending-save, revision-conflict, waiting kinds, cancelled-pending-actions, evidence-expired, supersession history, reclassification notification, version rejection record, retry-in-progress with non-final outcome).
4. 768 px and 390 px responsive variants for all primary screens (plus 1200/320 checks per `responsive.md`).
5. Prototype reactions / linked navigation implementing the flows in 02 (fixes F-22).
6. Keyboard-authoring interaction evidence for the Builder (Production-readiness gate).
7. Accessibility verification evidence: focus states, screen-reader labels, contrast and color-blindness simulation per screen.

## 8. Final UX readiness assessment

- **Specification readiness: ready for final Product review.** All six documents are internally consistent at v1.2; the two final corrections (FC-1, FC-2) and the finality requirement (FC-3) are implemented and traceable; the §4 consistency pass is verified (FC-4); R-6 is resolved and removed; no product decision is re-opened; no entity/lifecycle/permission/interaction was invented to simplify a screen.
- **Handoff readiness: not ready.** The package remains a UX specification, not a completed high-fidelity handoff: seven screens have no frames, the three existing frames predate the v1.1/v1.2 corrections, zero states/interactions are Verified, and responsive/keyboard/accessibility evidence does not exist.
- **Recommended next step:** Product confirms v1.2; upon approval, execute the Figma round (§7) before any frontend implementation; in parallel, Backend resolves the dependencies in §6 (domain model, permission matrix, and finality/review-record field names first).
