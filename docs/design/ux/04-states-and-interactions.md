# 04 — State & Interaction Inventory, Accessibility (v1.2)

Revision per Product Review §6: the state matrix now distinguishes **Specified / Designed / Verified**. Nothing is marked Designed or Verified merely because it appears in a text table.

Legend:
- **S** = Specified — documented behavior in this package.
- **D** = Designed — a Figma frame exists showing the state.
- **V** = Verified — interaction/prototype tested with evidence.

Today's evidence: the only existing Figma frames are 13.1/13.1S, 13.2/13.2S, 13.3/13.3S (page `111:2`, audit 2026-12-29). Zero prototype reactions exist (audit F-22), so **nothing is Verified**. State strips are spec boards ("outside viewport"), so a strip card is treated as Specified, not Designed, unless the state renders inside a main frame.

## 1. State matrix (v1.1)

| State | S1 Workbench | S2 Task Detail | S3 Cycle Detail | S4 Builder | S5 Run Workspace | S6/S7 Cases/Suites | S8/S9 Defect/Decision | S10 Reporting |
|---|---|---|---|---|---|---|---|---|
| Empty | S · D (13.1S-01) | S | S | S · D (13.2S-01) | S · partial D (no-cycle 13.3S-04) | S | S | S |
| Loading | S · D (13.1S-02) | S | S | S | S | S | S | S |
| Error (load) | S · D (13.1S-03) | S | S | S | S (evidence-error only: D 13.3S-02) | S | S | S |
| Permission denied | S | S | S | S | S | S | S | S |
| Unsaved / dirty guard | S (intake) | S (edit) | S | S | n/a | S (case editor) | S | n/a |
| Pending-save | S | n/a | n/a | S | n/a | S | n/a | n/a |
| Conflict (revision/sync) | n/a | n/a | n/a | S (revision) | n/a | S (case version) | S (tracker sync) | n/a |
| Runner/agent unavailable | S | n/a | n/a | S (validate) | S | n/a | n/a | n/a |
| Queued / Running | S · D (task row) | S | S | n/a | S · D (13.3S-01) | n/a | n/a | n/a |
| Waiting for human — Manual Activity | n/a | n/a | n/a | n/a | S (kind-labeled) | n/a | n/a | n/a |
| Waiting for human — Approval | n/a | n/a | n/a | n/a | S (kind-labeled; awaiting-approval D 13.3S-03) | n/a | n/a | n/a |
| Retrying (new Attempt in progress) | n/a | n/a | n/a | n/a | S | n/a | n/a | n/a |
| Cancelled (Run) | n/a | n/a | S (cycle) | n/a | S | n/a | n/a | S (comparison) |
| Pending Manual Activity/Approval shown cancelled | n/a | n/a | n/a | n/a | S | n/a | n/a | n/a |
| Failed (Run) | n/a | n/a | n/a | n/a | S | n/a | n/a | S |
| Evidence incomplete | n/a | n/a | n/a | n/a | S | S (policy badge) | S | S (metric) |
| Evidence expired / unavailable | n/a | n/a | n/a | n/a | S | S | S | S |
| Expired waiver | n/a | S (decision) | S | n/a | n/a | n/a | S | S |
| Superseded decision history | n/a | S | S | n/a | n/a | n/a | S | S |
| Reclassification-after-decision notification | n/a | S | n/a | n/a | S | n/a | S | n/a |
| Success/confirmation | S | S | S | S · D (13.2S-04 published) | S · D (13.3S-05 completed) | S | S | S |

**Matrix conclusions (Product §6):**
- States already represented in Figma: the 13.xS strip cards noted above.
- States described but not designed: every "S" without a "D" — the majority, including all of S2, S3, S6–S10 and the v1.1-specific states (pending-save, waiting kinds, cancelled-pending-actions, evidence-expired, supersession history).
- States not yet specified: none known for the P0/P1 list — any discovered later must be added here before design.
- Interactions/prototype links: **none verified (0 reactions)** — all navigation wiring pending the Figma round.

## 2. Distinctions that must remain visible (Product §6)

1. Attempt in progress vs finalized Attempt (S5: active / latest-completed / historical outcomes / finalized Execution outcome — four distinct states per v1.2 §3; no early "final" label; finality rendered from backend API fields, no frontend-only rule).
2. Run state vs Test Execution outcome (two pill families; separate state machines).
3. Failure vs Failure Classification vs Defect (record / field on record / separate entity).
4. Evidence Completeness vs Evidence Availability (finalization-time value vs current binary state).
5. Local Defect status vs External tracker status (local authoritative vs read-only external metadata).
6. Task status vs QA Decision (separate panels/columns; decision never transitions status).
7. Manual Activity vs Approval (palette, inspector, and `Waiting for Human` kind labels).

## 3. Confirmation & recovery patterns

| Action | Capability | Pattern |
|---|---|---|
| Publish workflow | `workflow.publish` | Summary modal: revision, validation result, acknowledged warnings, pinned Agent Team snapshot, immutability statement. |
| Discard draft changes | `workflow.edit` | Confirm-if-dirty; option "Save checkpoint before discarding". |
| Cancel Run | `run.cancel` | Confirmation with optional reason; actor+timestamp recorded; pending Manual Activities/Approvals marked Cancelled and visible in timeline. |
| Complete Cycle | `task.manage` | Explicit summary; blocked while any member Run non-terminal; unresolved-Failures acknowledgment step. |
| Assign/Move Run to Cycle | `task.manage` | Confirmation + audit; disabled on completed/cancelled Cycles. |
| Delete/Archive Task, Case, Suite, Defect | `task.manage` / `case.approve` / `defect.manage` | Archive preferred; confirm with consequence list. |
| Approve Test Case/Suite version | `case.approve` | Inline confirm on a specific immutable version. |
| Reject / Request Changes (version) | `case.approve` | Creates a **version-specific rejection review record with a mandatory reason**; the immutable version stays in history unmodified (never silently returned to Draft) — explicitly not Archive. Further editing creates a new Draft version. |
| Confirm QA Decision | `qa.decide` | Scope + rationale required; immutable on confirm. |
| Supersede QA Decision | `qa.decide` | Explicit action, **mandatory reason**; history chain rendered; Cycle lifecycle untouched. |
| Approve Waiver | `waiver.approve` | Human approval; validity/conditions recorded. |
| Retry (Test Attempt) | per backend | Non-destructive (new Attempt); notice "previous attempts preserved"; orchestration retries never shown as Attempts. |
| Evidence-incomplete override | per backend | Permission-gated modal requiring reason. |
| Reclassify Failure | `failure.classify` | Reason required; append-only history; post-decision reclassification triggers historical notification on the Decision. |

## 4. Component inventory (deltas vs `docs/handoff/components.md`)

1. **Entity chips** — API-rendered key chips (no hard-coded prefixes), 28 px canonical pill (24 px compact variant documented, ≥44 px hit area) (F-10).
2. **Outcome pill set** — Passed/Failed/Blocked/Skipped/Inconclusive/Error; Error carries "tooling" sub-label; color + label always (never color-only).
3. **Run state pill set** — Queued/Running/Waiting for Human/Completed/Failed/Cancelled — visually distinct family from outcome pills; "Waiting for Human" renders its kind (Manual Activity / Approval).
4. **Classification chip set** — six classification values, one style per value, shown only on Failure records (F-11).
5. **Decision record card** — value, scope, rationale, actor, timestamp, references, immutable badge, supersession chain.
6. **Supersession history list** — append-only decision chain with reasons.
7. **Recommendation card** — agent recommendation, "Recommendation — not final", rationale, evidence links. No confidence scores.
8. **Metric block + inspect popover** — numerator/denominator/scope/window/exclusions/N-A flag.
9. **Attempt history list** — per-attempt rows with **four-way status distinction: Active Attempt / Latest completed Attempt / historical completed outcomes / finalized Execution outcome** (v1.2 §3), retry reason, evidence counts; never collapsed; finality state rendered from backend API fields.
9b. **Version review-state set (Test Case/Suite, v1.2 §1)** — per-version content state (Draft/Submitted), per-version review record chips (Approved / Rejected with reason), current-editable-Draft marker, and latest-approved marker — four separate visual elements; **no single parent-level "Approved" badge**.
9c. **Suite-reference note (v1.2 §2)** — "appears in N suites" annotation on deduplicated logical Test Executions.
10. **Waiver chip** — active (with expiry), expired, revoked; always beside failure/defect.
11. **Severity banner set** — Error / Warning (per-warning acknowledge checkbox) / Info; identical wording everywhere.
12. **Conflict modal** — draft revision conflict; case-version conflict; tracker-sync conflict (read-only external metadata, local-authoritative fields).
13. **External tracker metadata panel** — read-only external status/assignee/sync state, visually distinct from local Defect status.
14. **Evidence availability badge** — "Evidence unavailable (expired — retained metadata)" distinct from completeness badge.
15. **Reclassification notification banner** — historical notice on Decision records.
16. **44 px control normalization** — buttons 43–44 px, inputs 44 px (F-08); type scale: no 10 px, min 11 sidebar-only, essential copy ≥14 (F-09); ≤4 type roles per content area (F-14); canonical radii only (F-23).
17. **Keyboard authoring set (Builder)** — outline/tree view + canvas keyboard commands covering create, connect, configure, remove nodes (Production-readiness requirement).

## 5. Interaction notes

- Status = label + color always; color-blindness simulation before handoff.
- No hover-only information; tooltips have click/focus equivalents; metric/evidence popovers are button-triggered.
- Dense tables: sticky header, density toggle, key/outcome column pinning, keyboard row navigation, responsive priority column hiding (Tablet: key+title+status+outcome; Mobile: list cards).
- Responsive breakpoints per `responsive.md`: 1440/1200/768/390/320 verification required (F-20); new frames ship with 768/390 variants; Auto Layout for new frames (F-21). **Status: Specified only — no variants exist yet.**
- Localization: English baseline; locale-ready date/number formatting.
- Audit attribution: timeline entries render actor-type chips (Human / Agent / System).
- Permissions: every action's enablement consumes effective permissions from the API; disabled actions show capability-based tooltips; no role-hierarchy inference in UI (Product §5).

## 6. Accessibility checklist (per screen, at future handoff)

- [ ] Keyboard operable end-to-end; Builder authoring (create/connect/configure/remove) fully keyboard-operable.
- [ ] Visible focus ring on all interactive elements.
- [ ] Semantic labels / ARIA for pills, steppers, tabs, popovers, waiting-kind labels.
- [ ] Color not sole status indicator.
- [ ] Contrast ≥ 4.5:1 (audited palette pairs).
- [ ] Touch targets ≥ 44×44.
- [ ] Screen-reader announcements for Run state changes, waiting-kind, decision confirmations, cancellation events.
- [ ] Color-blindness simulation pass recorded per screen.

**Status: all items Specified; none Designed or Verified yet.**
