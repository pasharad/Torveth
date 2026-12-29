# 06 — Design Audit Checklist, Assumptions & Open Questions (v1.2)

## 1. Self-review checklist (Brief §10) — status after v1.2

v1.2 final consistency pass (Final Corrections §4) verified across all documents: Test Execution Outcome vs Failure Classification separate; Failed ≠ automatic Product Failure; classification only on Failure records; Cycle membership mutable+audited while Task/Workflow Version fixed Run context; Evidence Completeness historical vs Availability current; Run state vs Execution outcome independent; Defect/QA Decision confirmation via actual backend capabilities; no resolved Product decision reintroduced as an Open Question.

- [x] Every required entity has a clear home and discoverable path (01-IA §2).
- [x] Task, Cycle, Run, Test Execution, Attempt never conflated (S1–S5; two pill families per Review §2.9).
- [x] Human Activity and Approval distinct (S4 palette/inspector; waiting-kind labels per Review §2.10).
- [x] Failure and Defect distinct; additionally Failure vs Classification vs Outcome distinct (Review §3/Journey E).
- [x] QA Decision and operational statuses distinct; Decision immutability + explicit supersession (Review §2.1).
- [x] Every primary screen has loading/empty/error/permission states **specified**; Specified/Designed/Verified tracked per 04 §1 (Review §6). *Frames not yet produced.*
- [x] Publish severity and autosave behavior match PRD (canonical Error/Warning/Info; autosave + pending-save + checkpoint + conflict).
- [x] Responsive and keyboard behavior documented; Builder keyboard authoring = Production-readiness gate (Review §4/S4).
- [x] No unresolved product assumption hidden (all listed below).

## 2. Resolved decisions (do not re-open)

| ID | Decision | Where implemented |
|---|---|---|
| OQ-1 (v1.0) → **resolved** | QA Decision supersession: immutable decisions; explicit supersede with `qa.decide` + mandatory reason; history retained; Cycle lifecycle untouched; no edit/delete. | 02 Journey A/E; 03 S2/S9; 04 §3; 05 H-9 |
| OQ-2 (v1.0) → **resolved** | Test Suite versioning: ADR-007 approved — immutable Suite versions; pinned or `latest_approved` members; Run-start resolution; snapshot persisted in Run plan. Snapshot-only alternative withdrawn. | 02 Journey C; 03 S7; 05 H-3 |
| OQ-3 (v1.0) → **resolved** | Requirement references: external/imported only in v1; no native module; Coverage N/A without complete inventory. | 02 Journey F; 03 S6/S10; 05 H-11 |
| OQ-4 (v1.0) → **resolved** | Defect sync: local system of record; local title/description authoritative; external status/assignee read-only metadata; no two-way text sync in v1; conflicts visible/auditable. | 03 S8; 05 H-8 |
| OQ-5 (v1.0) → **resolved** | Evidence retention: no default 7-day TTL for Evidence; no configured policy = no automatic expiry; metadata queryable after binary expiry; completeness pinned to finalization time; availability displayed separately. | 03 S5/S10; 05 H-6/H-11 |
| OQ-6 (v1.0) → **resolved** | Retry/timeout: no automatic Run-level retry in v1; Attempt retry only; explicit user action for re-runs; Temporal retries not shown as Attempts; effective timeout display only where supported; no configurable Run retry UI; Runner Group only where backed. | 02 Journey A; 03 S1/S5; 05 H-4/FEnotes |
| OQ-7 (v1.0) → **deferred** | Personal vs Workspace Model Profile precedence: deferred — no additional UX created in this package. | 06 §4 |
| OQ-8 (v1.0) → **resolved** | Reclassification after Decision: append-only history; reason required; visible historical notification on the Decision; decision never mutated. | 02 Journey E; 03 S2/S9; 05 H-7 |
| OQ-9 (v1.0) → **resolved** | Outcomes: exactly `Passed/Failed/Blocked/Skipped/Inconclusive/Error`; separate Run state machine; Error = tooling, not product Failure. | 03 S5; 04 §2; 05 H-4/H-5 |
| OQ-10 (v1.0) → **resolved** | Cancellation: pending Manual Activities marked Cancelled (timeline-visible, actor/timestamp/reason); pending Approvals shown cancelled/not actionable. | 03 S5; 04 §1; 05 H-5 |

## 3. Remaining explicit assumptions (documented, not hidden)

1. **A-1** Agent Teams contain Human and AI members (Domain §5.13), labeled per member; membership grants no approval authority. Unchanged.
2. **A-2** Task status set uses the baseline lifecycle; custom transitions deferred (PRD open decision 1). Unchanged.
3. **A-3** Test Cases are Project-scoped (DM §9 baseline). Unchanged.
4. **A-4 (revised)** Severity rule canonical: Error blocks; Warning requires per-warning acknowledgment; Info advisory (final per Review §3/Journey B — no longer an assumption).
5. **A-5 (revised)** Execution config shows only supported fields; Runner Group only where backed by real data + permissions (Review §4/S1). Blanks removed, not hidden behind "defaults".
6. **A-6** Cycle purpose labels are free-text, not an enum (DM §5.4). Unchanged.
7. **A-7** No AI confidence/quality scores anywhere. Unchanged.
8. **A-8** Reports are snapshots; exports are P1 (Review §4/S10).
9. **A-9 (new)** Entity key prefixes render exactly as the API provides; specs use placeholders, no hard-coded `TASK-` strings (Review §4/S1).
10. **A-10 (new)** Capability labels (`task.manage`, `run.start`, `run.cancel`, `workflow.edit`, `workflow.publish`, `case.approve`, `failure.classify`, `qa.decide`, `waiver.approve`, `defect.manage`, `integration.manage`) are illustrative; final identifiers come from the revised Backend contract (Review §5).

## 4. Deferred decisions (explicitly not decided in v1)

- Personal vs Workspace Model Profile precedence (Review §2.7) — no UX created here.
- Task status customization / transition matrix (PRD open decision 1).
- Release entity and multi-Task release assessment (PRD open decision 8).
- Evidence storage backend and retention defaults (PRD open decision 7) — UX renders whatever policy is configured; no default expiry assumed.
- Integration (palette category) is P1/deferred; it must not appear as an implemented step type (Review §3/Journey B).

## 5. Open product questions remaining after v1.2

| ID | Question | Impact | Recommended direction |
|---|---|---|---|
| R-1 | Final capability identifiers and permission matrix (Review §5) — UI consumes API; exact names pending Backend contract revision. | High — blocks permission-gated UI implementation | Backend publishes the matrix; UI binds labels mechanically. |
| R-2 | Final-outcome/finality policy for a Test Execution — **the Backend's documented policy and exact API field names are the authority** (v1.2 §3); the UI renders them and invents no frontend-only finality rule. Remaining dependency: the revised Backend contract must publish the field names. | Medium — S5 finality rendering | Backend publishes fields (active/latest-completed/finalized) in the revised contract; UI binds mechanically (H-4). |
| R-3 | Whether automatic Failure creation is on by default or configurable per Workflow/Project (Review §3/Journey E defines *which* outcomes may auto-create, not the default). | Low — S5 empty-state copy | Default on for Failed + diagnosable Error; configurable later. |
| R-4 | Exact audit event taxonomy for cycle membership changes and cancellation of pending actions (UI must render these timelines). | Low | Backend defines event names; UI renders actor-type chips generically. |
| R-5 | Whether Suite resolution preview (dry-run at Run start) is a blocking confirmation or advisory panel in S1 intake. | Low | Advisory panel in v1; blocking only if resolution fails (edge case 15). |

**Resolved in v1.2 (Final Product Corrections):**
- **R-6 → resolved:** one logical Test Execution per Test Case Version per Run; multi-Suite membership never duplicates Executions; Suite views reference the same Execution; retry = new Attempt; another Run = new Execution. Implemented in 02 Journeys A/C, 03 S5/S6/S7/S10, 04 §4, 05 H-3/H-4 + edge case 16. No longer an Open Question.

## 6. Feasibility flags (documented, with alternatives)

1. **Autosave + conflict recovery** (S4): current API is explicit-save with revision conflicts. Required by DM §5.2 and Review §4/S4; H-13 either way. Alternative if expensive at first: debounced autosave writing minor revisions + explicit named checkpoints.
2. **Keyboard authoring** (S4): full keyboard create/connect/configure/remove is significant frontend work and is a **Production-readiness gate** per Review §4/S4. v1 implementation may stage the outline view, but Production declaration waits for full authoring. Not optional.
3. **Agent Team snapshot resolution** (S4/S5): pinned composition must remain resolvable for historical Runs even if the Team is later edited or deleted — requires immutable Team snapshots in published Versions (H-14).
4. **Evidence availability reporting** (S5/S10): binary expiry + retained metadata requires backend support for a separate availability signal (H-6); UI cannot derive it.

## 7. Delivery status — Figma and interaction deliverables (Review §7)

**Status legend: Specified (text only) · Designed (Figma frame exists) · Verified (tested).**

| Deliverable | Status |
|---|---|
| S1 Project Workbench frame (with v1.1 corrections) | **Designed (outdated)** — 13.1 exists but contains v1.0 content; corrected frame pending |
| S1 state strip (full matrix row) | Specified (13.1S partial) |
| S2 Task Detail frame | **Not started** — Specified |
| S3 Cycle Detail frame | **Not started** — Specified |
| S4 Workflow Builder frame (v1.1 corrections) | **Designed (outdated)** — 13.2 exists; corrections pending |
| S4 state strip incl. pending-save, conflict | Specified (13.2S partial) |
| S5 Run Workspace frame (v1.1 corrections) | **Designed (outdated)** — 13.3 exists; corrections pending |
| S5 state strip incl. waiting kinds, cancelled-pending, evidence-expired | Specified (13.3S partial) |
| S6 Test Case Library frame | **Not started** — Specified |
| S7 Test Suite Library frame | **Not started** — Specified |
| S8 Defect Detail frame | **Not started** — Specified |
| S9 Quality Decision Center frame | **Not started** — Specified |
| S10 Reporting frame | **Not started** — Specified |
| Corrected 13.x state strips (full rows per 04 §1) | Specified only |
| 768 px and 390 px responsive variants | **Not started** — Specified |
| Prototype reactions / linked navigation | **Not started** (0 reactions today) — flows specified in 02 |
| Keyboard-accessible Builder authoring | **Not started** — Specified (Production gate) |
| Accessibility verification (focus, SR, contrast, color-blindness) | **Not started** — Specified |

No claim of Figma completion is made: all "Specified" items exist as text in this package only.

## 8. Design audit checklist (for reviewing future design frames)

- [ ] Domain separations verbatim from Brief §6 present on screen.
- [ ] The seven Review §6 distinctions visible (attempt-active vs final; run state vs outcome; failure vs classification vs defect; completeness vs availability; local vs external defect status; task status vs decision; manual activity vs approval).
- [ ] Every metric: numerator/denominator/scope/exclusions/N-A inspectable; no N/A-as-zero.
- [ ] Status = color + label; canonical palette/contrast pairs.
- [ ] 44 px controls; ≥14 px essential copy; 28 px pills (24 documented variant); canonical radii.
- [ ] States per 04 §1 matrix for the screen's row; each new state frame updates its matrix cell to D.
- [ ] Confirmation/guard for every destructive action (04 §3 table); no edit/delete on confirmed decisions.
- [ ] No unsupported controls/palette items shown as implemented; future capabilities visibly labeled.
- [ ] Responsive variants at 768/390 verified; Auto Layout used.
- [ ] Actor-type attribution wherever audit events render.
- [ ] No confidence scores; recommendations labeled as recommendations.
- [ ] No entity renamed/merged to simplify a screen — conflicts go to §5 of this document.
- [ ] Capability-based action gating; no role-hierarchy inference.
