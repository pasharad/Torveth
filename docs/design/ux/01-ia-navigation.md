# 01 — Information Architecture & Navigation Map

Authority: PRD §4 (IA concepts), Domain Model §2–§4. The exact arrangement is a UX decision; all concepts must remain discoverable with clear ownership.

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

## 2. Entity homes (every entity has one discoverable path)

| Entity | Primary home | Cross-links (read paths) |
|---|---|---|
| Task | Project Workbench → Tasks | Task detail (runs, cycles, cases, defects, decisions) |
| Test Cycle | Task detail → Cycles tab | Cycle detail (member runs, summary, decision); Runs Monitor badge |
| Workflow / Version | Workflow Library | Task intake; Run context; Version history in Builder |
| Workflow Run | Runs Monitor; Task detail → Runs | Run Workspace; Cycle detail |
| Test Case / Suite | Project → Test Cases / Test Suites | Run Workspace case rows (version-pinned); Reports |
| Test Execution | Run Workspace → Test cases panel | Case detail drawer |
| Test Attempt | Run Workspace → case → attempt list (never collapsed) | Evidence viewer scoped to attempt |
| Evidence | Attempt/step/Failure/Defect/Decision detail → Evidence viewer | — |
| Failure | Attempt or step detail → Failure record | Classification history; Defect links; Waiver links |
| Defect | Project → Defects | Failure rows; Task detail; Reports |
| QA Decision | Task detail → QA Decision panel; Cycle summary | Reports; superseded decision history |
| Waiver | Defect/Failure detail → Waiver section; QA Decision flow | Audit; expiry state |
| Agent Team / Actor | Agent Registry; Workflow Builder inspector | Run activity timeline (actor attribution) |
| QA Report | Reports | Export artifacts |

## 3. Navigation rules

1. Every context-preserving drill-in (Task → Run → Attempt) uses breadcrumbs: `RUNS / <TASK> / R-2041`. Back returns to the same scroll/filter state.
2. Run Workspace always pins its context (Task, Workflow Version, Cycle membership, environment) — a Run is never reachable as a decontextualized artifact.
3. A read-only Stakeholder/Viewer sees the same IA with action controls hidden/disabled plus "permission denied" tooltips (see 04-states).
4. Cycle and Run badges are mutually distinguishable everywhere: Cycles use `CY-` prefix chips; Runs use `R-`/`r-` chips with state pill.

## 4. Domain separation rules surfaced in IA

- **Task status vs QA Decision**: Task detail has two visually separate panels — operational status stepper (Draft→QA Complete) and QA Decision panel (Pass/Conditional Pass/Fail/Blocked/Not Assessed + history). Never a single merged "state" field.
- **Run vs Cycle vs Task**: three distinct navigation objects with distinct detail screens; a Cycle detail lists member Runs; a Task detail lists both.
- **Failure vs Defect**: separate list surfaces, cross-linked. Failure rows say "may confirm as defect" only as an explicit action, never automatic.
- **Manual Activity vs Approval**: distinct step categories in Builder palette and distinct step views in Run Workspace (see 03-screens).
