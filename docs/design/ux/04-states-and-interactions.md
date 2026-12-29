# 04 — State & Interaction Inventory, Accessibility

## 1. Global state matrix (P1 supporting states, Brief §4/P1)

Required for every primary screen (S1–S10). ✅ = specified in this package (either existing corrected strips or new spec below); each state must appear as a frame in the updated `13.xS` strips before handoff (fixes F-07).

| State | S1 | S2 | S3 | S4 | S5 | S6/S7 | S8/S9 | S10 |
|---|---|---|---|---|---|---|---|---|
| Empty | ✅ | ✅ (no cycles/runs copy) | ✅ | ✅ | ✅ (no cases) | ✅ | ✅ | ✅ |
| Loading | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Error (load) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Permission denied | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Unsaved / dirty guard | ✅ (intake) | ✅ (edit) | ✅ | ✅ (conflict spec) | n/a | ✅ (case editor) | ✅ | n/a |
| Conflict (revision/sync) | n/a | n/a | n/a | ✅ (revision) | n/a | ✅ (case version) | ✅ (tracker sync) | n/a |
| Runner/agent unavailable | ✅ (intake warn) | n/a | n/a | ✅ (validate) | ✅ | n/a | n/a | n/a |
| Queued / Running | ✅ (task row) | ✅ | ✅ | n/a | ✅ | n/a | n/a | n/a |
| Waiting for human | n/a | n/a | n/a | n/a | ✅ | n/a | n/a | n/a |
| Retrying | n/a | n/a | n/a | n/a | ✅ (attempt row spinner) | n/a | n/a | n/a |
| Cancelled | n/a | n/a | ✅ (cycle) | n/a | ✅ | n/a | n/a | ✅ (comparison) |
| Failed (run) | n/a | n/a | n/a | n/a | ✅ | n/a | n/a | ✅ |
| Evidence incomplete | n/a | n/a | n/a | n/a | ✅ | ✅ (policy badge) | ✅ | ✅ (metric) |
| Expired waiver | n/a | ✅ (decision) | ✅ | n/a | n/a | n/a | ✅ | ✅ |
| Success/confirmation | ✅ | ✅ | ✅ | ✅ (publish) | ✅ | ✅ (approve) | ✅ (decision) | ✅ (export) |

## 2. Confirmation & recovery patterns (Brief §8)

| Action | Pattern |
|---|---|
| Publish workflow | Summary modal: revision, validation result, acknowledged warnings, immutability statement. Irreversible → primary button "Publish version". |
| Discard draft changes | Confirm-if-dirty; option "Save checkpoint before discarding". |
| Cancel Run | Confirmation with optional reason; recorded actor+timestamp; cancelled run remains fully inspectable. |
| Complete Cycle | Explicit summary step listing unresolved failures; can proceed with confirmation. |
| Delete/Archive Task, Case, Suite, Defect | Archive preferred over delete; confirm with consequence list; archive reversible within policy. |
| Approve (case review / decision / waiver) | Inline confirm; actor recorded; undo window not applicable to append-only records → show "supersede instead of edit" affordance for decisions. |
| Retry (Test Attempt) | Non-destructive (creates new attempt) → no blocking confirm, but shows "new attempt will be added; previous attempts preserved". |
| Evidence-incomplete override | Permission-gated modal requiring reason. |

## 3. Component inventory (deltas vs `docs/handoff/components.md`)

New/updated components required:

1. **Entity chips** — `TASK-`, `CY-`, `R-`, `TC-`, `DEF-` prefixed identity chips, 28 px height (fixes F-10: one canonical pill, compact variant documented at 24 px minimum with 44 px hit area).
2. **Outcome pill set** — Passed/Failed/Blocked/Skipped/Inconclusive/Error; Error pill carries "tooling" sub-label; every pill = color + label + shape/text (never color-only).
3. **Classification chip set** — the six classification values, single style per value (fixes F-11: "Product failure" gets one neutral-identity chip, selected state only in the classification grid).
4. **Decision record card** — value, scope, rationale, actor, timestamp, references, supersession chain.
5. **Recommendation card** — agent recommendation, clearly labeled "Recommendation — not final", rationale, evidence links. No confidence score (Brief §6).
6. **Metric block + inspect popover** — value, sparkline optional, "i" affordance → numerator/denominator/scope/window/exclusions/N-A.
7. **Attempt history list** — per-attempt rows: #, timestamps, actor, outcome pill, method, context, retry reason, evidence count, final marker; expandable, never collapsed.
8. **Waiver chip** — active (with expiry date), expired, revoked variants; always rendered beside failure/defect, never replacing.
9. **Severity banner set (builder)** — Error / Warning (with per-warning acknowledge checkbox) / Info; identical wording across all surfaces.
10. **Conflict modal** — draft revision conflict; tracker-sync conflict (defect).
11. **44 px control normalization** — buttons 43–44 px, inputs 44 px; compact table controls get ≥44 px hit areas (fixes F-08); type scale: eliminate 10 px, minimum 11 px sidebar-only, essential copy ≥ 14 px (fixes F-09); ≤4 type roles per content area (fixes F-14); radius scale only (no 2 px, fixes F-23).
12. **Keyboard canvas alternative** — outline/tree view of the workflow graph with full keyboard operation (add/connect/configure nodes), alongside the visual canvas (Brief §8).

## 4. Interaction notes

- Status is always label + color (+ optional icon-free shape distinction); test palette with color-blindness simulation before handoff.
- No hover-only information: tooltips have click/focus equivalents; evidence/metric inspect popovers are button-triggered.
- Dense tables (Tasks, Runs, Cases): sticky header, row density toggle (comfortable/compact), column pinning for key/outcome, keyboard row navigation with visible focus, responsive priority column hiding (Tablet: key+title+status+outcome; Mobile: list cards).
- Responsive breakpoints per `docs/handoff/responsive.md`: verify 1440/1200/768/390/320 (fixes F-20); new screens must ship with 768 and 390 variants; recommend Auto Layout conversion for new frames (mitigates F-21).
- Localization: English baseline; no baked-in string concatenation for statuses; date/number formatting locale-ready.
- Audit attribution: timeline entries render actor type chip (Human / Agent / System) — audit records must distinguish the three (Domain §5.13).

## 5. Accessibility checklist (per screen, at handoff)

- [ ] Keyboard operable end-to-end (incl. canvas outline alternative).
- [ ] Visible focus ring on all interactive elements (code-first pattern per components.md, verify in built UI).
- [ ] Semantic labels / ARIA for pills, steppers, tabs, popovers.
- [ ] Color not sole status indicator (pills carry text).
- [ ] Contrast ≥ 4.5:1 measured pairs (reuse audited compliant palette).
- [ ] Touch targets ≥ 44×44.
- [ ] Screen-reader announcement for run state changes and decision confirmations.
