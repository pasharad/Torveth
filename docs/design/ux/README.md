# Torveth UX Design Package — v1.2

**Author:** UX & Product Design agent
**Inputs (authority):** `00-Domain-Model-Specification.md`, `01-Product-Requirements-Document.md`, `02-UX-Design-Agent-Brief.md` (all v1.0, 2026-12-29)
**Extends:** existing Torveth product and Figma file *Torveth - Frontend design* (`ZRZjQ5WgESaUtThQsqRWCl`), page `111:2 "13 · Product screens"` (frames 13.1/13.1S, 13.2/13.2S, 13.3/13.3S) and Page 1 canonical set `76:*`.
**Prior audit:** `docs/handoff/design-audit-report.md` — this package incorporates its P0 corrections (F-01…F-27).

## Deliverables in this package

| # | Document | Brief §5 deliverable |
|---|---|---|
| 1 | `01-ia-navigation.md` | Information Architecture and navigation map |
| 2 | `02-user-flows.md` | Persona-based core user flows (Journeys A–F) |
| 3 | `03-screen-inventory.md` | Screen inventory: purpose, primary/secondary actions, states, data dependencies, acceptance criteria |
| 4 | `04-states-and-interactions.md` | Component/state inventory, interaction notes, P1 supporting states, accessibility |
| 5 | `05-design-handoff.md` | Handoff annotations for Backend and Frontend, data requirements per screen |
| 6 | `06-audit-checklist-open-questions.md` | Updated design audit checklist, explicit assumptions, open product questions |
| 7 | `design-product-review-resolution.md` | v1.1 review resolution: decisions→implementation map, resolved questions, contradictions corrected, Specified/Designed/Verified status, dependencies, Figma backlog, readiness assessment |

## v1.2 revision (Final Product Corrections)

The package has been revised per the Final Product Corrections review: (1) immutable Test Case/Suite review lifecycle — version-specific approval/rejection records, rejected versions never modified or silently returned to Draft, four distinct UI lifecycle concepts (version content state, review history, current Draft, latest approved); (2) duplicate Test Execution resolved — one logical Execution per Test Case Version per Run, Suite references never counted twice (R-6 removed); (3) explicit four-way Attempt finality in the Run Workspace rendered from revised-contract API field names (no frontend-only rule); (4) final consistency pass verified. See `design-product-review-resolution.md` §1 (FC-1…FC-4) for the traceability map. **No Figma edits; no frames claimed.**

## v1.1 revision (Product review)

The package has been revised per the Product Review v1.1 (`design-product-review-resolution.md`): final decisions implemented (decision supersession, ADR-007 Suite versioning, external Requirement References, local-authoritative Defects, Evidence completeness vs availability, retry scope, outcome/run-state separation, cancellation semantics, capability-driven permissions); mandatory journey and screen corrections applied; the state matrix now distinguishes Specified/Designed/Verified. **No Figma edits in this round** — Figma deliverables are listed in `06 §7` and executed only after v1.1 Product approval.

## Scope statement (v1.1)

- Covers **P0 core journeys/screens** (Project Workbench, Workflow Builder, Run Workspace, Test Management, Quality Management, Reporting) and **P1 supporting states** at specification level. **Reporting file exports (PDF/HTML/MD/CSV) are P1** per review §4/S10.
- High-fidelity Figma frames exist only for Workbench/Builder/Run Workspace (13.x, **predating v1.1 corrections**); all other screens and all corrected states are **Specified only** — see `04 §1` and `06 §7`.
- Domain semantics are never weakened to simplify a screen. Where a conflict or feasibility issue exists, it is raised in `06-audit-checklist-open-questions.md` with impact and a recommended alternative (per Brief §9).

## Non-negotiable rules embedded throughout

All designs obey Brief §6 (Task before Run; Run = 1 Task + 1 published Workflow Version; Run in ≤1 Cycle; retry history never collapsed; Completed ≠ QA Pass; Manual Activity ≠ Approval; agent recommendation ≠ QA Decision; waiver never hides failure/defect; missing Required evidence = incomplete result, not blocked result; Failure ≠ Defect; no unapproved confidence scores; confirmation for destructive actions).
