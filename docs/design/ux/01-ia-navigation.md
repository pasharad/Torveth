# 01 — Information Architecture & Navigation Map (v1.1)

Authority: PRD §4 (IA concepts), Domain Model §2–§4, Product Review v1.1 §1–§5.
Revision: v1.1 — capability-driven permissions, external Requirement References (v1), no hard-coded entity-key prefixes, Agent Team positioned as a Workflow configuration element.

## 1. Navigation hierarchy

```
Workspace (switcher)
├── Projects
│   └── Project → Project Workbench (default landing)
│       ├── Tasks (default tab)
│       ├── Test Cycles (per-task drill-in + project-level index)
│       ├── Test Cases
│       ├── Test Suites
│       ├── Defects
│       └── Reports (project-scoped)
├── Workflow Library (Workspace/Project scope)
│   ├── Workflows → Draft editor (Builder) / Versions
│   └── Templates
├── Agent Registry (Actors, AI Agents) / Agent Teams
├── Intelligence (Providers, Model Profiles, Knowledge, Credentials, Tool Grants)
├── Environments & Runners
├── Runs / Execution Monitor (all runs across project/workspace)
├── Reports (workspace-scoped)
└── Members & Audit
```

Rationale: the PRD lists 10 concepts; we group them into 7 top-level nav entries (Projects, Workflow Library, Agent Registry, Intelligence, Environments & Runners, Runs, Reports; Members & Audit under workspace settings). Cycles are reached via the Task (their owner) — never a top-level orphan — but a project-level Cycles index provides cross-task comparison for QA Leads.

**Agent Teams note (Product §4/S4):** Agent Team is a Workflow configuration element (Domain §5.13), surfaced in navigation as a reusable registry *plus* inside the Workflow Builder inspector. The IA never presents a Team as though it were necessarily a standalone Step Type; standalone "Agent Team step" is a future capability, clearly labeled as such where it appears in palette spec.

## 2. Entity homes (every entity has one discoverable path)

| Entity | Primary home | Cross-links (read paths) |
|---|---|---|
| Task | Project Workbench → Tasks | Task detail (runs, cycles, cases, defects, decisions) |
| Test Cycle | Task detail → Cycles tab | Cycle detail (member runs + membership history, summary, decision); Runs Monitor badge |
| Workflow / Version | Workflow Library | Task intake; Run context (pinned, immutable); Version history in Builder |
| Workflow Run | Runs Monitor; Task detail → Runs | Run Workspace; Cycle detail (membership, audited association) |
| Test Case / Suite | Project → Test Cases / Test Suites | Run Workspace case rows (version-pinned); Reports |
| Test Execution | Run Workspace → Test cases panel | Case detail drawer (attempts, finalized outcome) |
| Test Attempt | Run Workspace → case → attempt list (never collapsed) | Evidence viewer scoped to attempt |
| Evidence | Attempt/step/Failure/Defect/Decision detail → Evidence viewer | Evidence availability state (separate from completeness) |
| Failure | Attempt or step detail → Failure record | Classification history (append-only); Defect links; Waiver links |
| Defect | Project → Defects | Failure rows; Task detail; Reports; external tracker status shown as read-only metadata |
| QA Decision | Task detail → QA Decision panel; Cycle summary | Reports; supersession history (immutable records) |
| Waiver | Defect/Failure detail → Waiver section; QA Decision flow | Audit; expiry state |
| Agent Team / Actor | Agent Registry; Workflow Builder inspector | Run activity timeline (actor attribution) |
| Requirement Reference | External/imported links on Test Cases (no native module in v1) | Coverage metrics in Reports (N/A without complete inventory) |
| QA Report | Reports | Snapshot artifacts (export is P1) |

## 3. Navigation rules

1. Every context-preserving drill-in (Task → Run → Attempt) uses breadcrumbs: `RUNS / <TASK> / <RUN>`. Back returns to the same scroll/filter state.
2. Run Workspace always pins its **immutable** context (Task, Workflow Version, environment) and shows **Cycle membership as a mutable, audited association** — a Run is never reachable as a decontextualized artifact, and Cycle is never presented as pinned-immutable context (Product §4/S5).
3. Entity key chips use stable IDs with prefixes **only as rendered by the API** — the design does not hard-code `TASK-`, `CY-`, `R-` etc. as literal UI strings until repository/product evidence confirms them (Product §4/S1). In spec frames they appear as `<TaskKey>`, `<CycleKey>`, `<RunKey>` placeholders.
4. Cycle and Run badges are mutually distinguishable everywhere: Cycles show Cycle key + lifecycle chip; Runs show Run key + Run state pill. Run state and Test Execution outcome use different pill families (Product §2.9).
5. A read-only user sees the same IA with action controls hidden/disabled plus permission tooltips driven by **effective permissions returned by the API** (see §4 below).

## 4. Permissions in the IA (Product §5)

Navigation surfaces no invented role hierarchy. Every action in this package is specified by capability, to be bound to the Backend's approved permission matrix:

`task.manage` · `run.start` · `run.cancel` · `workflow.edit` · `workflow.publish` · `case.approve` · `failure.classify` · `qa.decide` · `waiver.approve` · `defect.manage` · `integration.manage`

Illustrative capability labels only — final identifiers align with the revised Backend contract. The UI consumes effective permissions from the API; it never assumes a role automatically includes a capability.

## 5. Domain separation rules surfaced in IA

- **Task status vs QA Decision**: Task detail has two visually separate panels — operational status stepper (Draft→QA Complete) and QA Decision panel (Pass/Conditional Pass/Fail/Blocked/Not Assessed + supersession history). Never a single merged "state" field. **Task-scope and Cycle-scope QA Decisions are listed and grouped separately** (Product §4/S2).
- **Run vs Cycle vs Task**: three distinct navigation objects with distinct detail screens; Cycle detail shows current Run membership *and* a separate membership-history section; Task detail lists both.
- **Run state vs Test Execution outcome**: separate state machines (`Queued/Running/Waiting for Human/Completed/Failed/Cancelled` vs `Passed/Failed/Blocked/Skipped/Inconclusive/Error`) rendered with distinct component families (Product §2.9).
- **Failure vs Failure Classification vs Defect**: three separate surfaces. Classification belongs to a Failure record — it is never attached to a bare outcome (Product §3/Journey E).
- **Evidence Completeness vs Evidence Availability**: completeness (computed at result finalization) and current binary availability/expiry are two separate UI states (Product §2.5).
- **Local Defect status vs External tracker status**: external status/assignee render as read-only external metadata, visually distinct from the local Defect lifecycle status (Product §2.4).
- **Manual Activity vs Approval**: distinct step categories in the Builder palette and distinct Run "Waiting for Human" kinds — `Waiting for Human: Manual Activity` vs `Waiting for Human: Approval` (Product §2.10, §3/Journey B).
