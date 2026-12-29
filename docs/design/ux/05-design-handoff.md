# 05 — Design Handoff for Backend & Frontend

Read-only handoff: no backend/frontend code edited by design. Each requirement references the screen (S#) and the domain entity it must support.

## 1. New/extended API surfaces required (for Backend planning)

| # | Capability | Domain source | Screens | Notes |
|---|---|---|---|---|
| H-1 | Task CRUD + filters + archive | DM §5.1, FR-02 | S1, S2 | Task exists without Run; status ≠ QA Decision. |
| H-2 | Test Cycle CRUD + run membership (assign/move, ≤1 cycle) | DM §5.4, FR-05 | S1, S3, S5 | Run→Cycle optional, assignable later, same-task constraint enforced. |
| H-3 | Test Case/Suite entities: versioning, review lifecycle, suite snapshots | DM §5.5, FR-06 | S6, S7 | Generated cases enter Draft; approve = human action; execution binds exact version. |
| H-4 | Test Execution + Test Attempt persistence (outcome enum incl. Error; retry = new attempt; final-outcome policy documented) | DM §5.6, FR-07 | S5 | Attempt history durable & queryable — not only in orchestration engine. Outcome vocabulary mapping table required (fixes F-02). |
| H-5 | Manual Test Activity step type (distinct from approval) + Agent Team (mixed human/AI members, roles, authority scope) | DM §5.7, §5.13, FR-08/09 | S4, S5 | Step catalog and graph-config schema extension (fixes F-15); membership ≠ approval authority. |
| H-6 | Evidence: association to precise attempt/step/failure/defect/decision; policy (Required/Recommended/Not Required); "Evidence Incomplete" flag; permission-gated override with reason; retention/expiry indicator | DM §5.8, FR-10 | S5, S6, S8 | Missing Required evidence must not block recording the result. |
| H-7 | Failure records at precise scope + classification (6 values) + proposal/confirm/reclassify with full history | DM §5.9, FR-11 | S5, S8 | Classification scoped to attempt/step, not run; Skipped ≠ classification. |
| H-8 | Defect entity + multi-links + external tracker mapping with sync-state/conflict surface | DM §5.10, FR-12 | S8 | Failure ≠ Defect; no auto-creation. |
| H-9 | QA Decision (scope: exactly one Task or one Cycle; values Pass/Conditional Pass/Fail/Blocked/Not Assessed; append-only; human-confirmed) | DM §5.11, FR-13 | S2, S3, S9 | Agent recommendation is a separate record, never the decision. |
| H-10 | Waiver entity (scope, rationale, risk, approver, validity, conditions; never mutates failure/defect) | DM §5.12, FR-13 | S8, S9 | Expired/revoked waiver states queryable. |
| H-11 | Metrics endpoints exposing numerator/denominator/scope/window/exclusions per DM §7; N/A signaling | FR-14 | S10 | Error excluded from product-fail counts; defect deduped. |
| H-12 | Report snapshot + export (PDF/HTML/MD/CSV), permission-gated | FR-14 | S10 | Snapshot time + scope on artifact. |
| H-13 | Autosave + named checkpoints + revision conflict detection for workflow drafts | DM §5.2, FR-03 | S4 | Conflict must never silently overwrite (extends existing revision/409 pattern). |
| H-14 | Run lifecycle states incl. Waiting-for-Human, cancel with actor/timestamp/reason | DM §5.3, FR-04 | S5 | Completed ≠ Pass must be representable (no implicit pass field). |
| H-15 | Audit events with actor type (human/agent/system) for publish, cancel, retry, classification, decision, waiver, sync | FR-15 | all | Audit search surfaces for timeline rendering. |

Sequencing recommendation (matches audit F-01): domain model extension first (Task, Cycle, Execution/Attempt, Failure, Defect, Decision, Waiver, Agent Team, Human Activity), then H-1…H-15, then UI. Workflow Builder S4 is implementable earliest with mapping F-15 + severity semantics F-12 resolved.

## 2. Frontend implementation notes

- Reuse existing components/patterns (`components.md`, `states-and-interactions.md`, `tokens.css`); the new component deltas are listed in `04-states-and-interactions.md` §3.
- Correct before build: 44 px controls (F-08), no 10 px text (F-09), single pill height (F-10), radius scale (F-23), one style per classification value (F-11), consistent task totals (F-18), select/dropdown pattern (F-26).
- Run Workspace must render states `CANCELLED`, `FAILED`, retrying, runner-unavailable already present in backend enums (`control.openapi.yaml` run states) — design states map 1:1 to backend enums; no invented states.
- Outcome mapping (design ↔ backend, to be finalized in H-4): Passed→PASS, Failed→FAIL, Blocked→(new), Skipped→NOT_EXECUTED(skipped-reason), Inconclusive→(new), Error→(new, tooling). **Backend must not collapse these**; the mapping table is a P0 deliverable of the domain milestone.
- Decisions/waivers/classifications render from audit records with actor-type chips; frontend must not synthesize display state not present in API.

## 3. Data requirements per screen (summary)

- S1: Tasks(list+counts), published Workflows, Environments, permissions, Cycles-of-task.
- S2: Task full detail, Cycles+Runs rollups, Decisions (history), Defects, Activity.
- S3: Cycle + member Runs + completion summary + Cycle-scope decision.
- S4: Draft revision + validation results (with severity) + version history + Agent Team config + checkpoint list + conflict payload.
- S5: Run + node path + Executions + Attempts (full history) + Evidence + Failures (with classification history) + actor-attributed timeline + pinned context (Task, Workflow Version, Cycle, Environment).
- S6/S7: Cases/Suites with versions, review states, execution-count-per-version, snapshot-at-execution.
- S8/S9: Defect + linked entities + sync state; Decision + recommendation + references; Waiver + validity.
- S10: Metric blocks (with num/denom), comparison series, snapshot metadata.

## 4. Edge cases to test in implementation

1. Run with zero Test Executions (valid; progress "0 of 0 → N/A").
2. Task with zero Runs (valid; full Task UX).
3. Run assigned to Cycle after completion (audit both events).
4. Attempt retry while previous attempt's evidence still uploading.
5. Required-evidence missing + operator without override permission.
6. Waiver expiring between decision confirmation and release.
7. Concurrent draft edits by two builders (conflict flow).
8. Published version deleted-from-library while historical run exists (must remain resolvable — versions immutable).
9. Generated test case proposed while same case edited by human (draft conflict).
10. Metric with zero denominator (N/A, not 0).
