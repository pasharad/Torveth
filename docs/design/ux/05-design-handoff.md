# 05 — Design Handoff for Backend & Frontend (v1.2)

Read-only handoff: no backend/frontend code or API contracts edited by design. Each requirement references the screen (S#), the domain entity, and — where relevant — the final Product decision it implements. Capability labels are illustrative per Product Review §5; final identifiers align with the revised Backend contract.

## 1. New/extended API surfaces required

| # | Capability | Domain/decision source | Screens | Notes |
|---|---|---|---|---|
| H-1 | Task CRUD + filters + archive (no assignee field assumed) | DM §5.1, FR-02, Review §4/S1 | S1, S2 | Task exists without Run; status ≠ QA Decision. Assignee/Owner column restored only when the API exposes an authoritative field. |
| H-2 | Test Cycle CRUD + run membership: assign (incl. after Run completion), move (≤1 Cycle), membership history, terminal-Run completion gate | DM §5.4, FR-05, Review §3/Journey D | S1, S3, S5 | Completed/cancelled Cycle = read-only membership; every change audited; historical membership queryable. |
| H-3 | Test Case/Suite: **immutable versions with version-specific review records** (approval record; rejection record with mandatory reason — rejected version never modified or silently returned to Draft; further editing creates a new Draft version); derived current-status allowed with per-version history; reject ≠ archive; immutable Suite versions with pinned/`latest_approved` members (latest *approved*, not latest edited); Run-start resolution snapshot persisted in Run plan; **one logical Test Execution per Test Case Version per Run — Suite membership never duplicates Executions; Suite views reference the same Execution** | DM §5.5, FR-06, Review §2.2, §3/Journey C, §4/S6–S7, Final Corrections §1–§2 | S6, S7 | Suite snapshot reproducible for historical Runs. UI must expose the four version-lifecycle concepts (content state, review records, current Draft, latest approved). |
| H-4 | Test Execution + Attempt persistence: outcomes `Passed/Failed/Blocked/Skipped/Inconclusive/Error`; retry = new Attempt (same Execution + Run); **documented finality policy with exact API field names** for: active Attempt, latest completed Attempt, historical outcomes, and finalized Execution outcome (UI renders these fields; no frontend-only finality rule); **Execution identity deduplicated per Test Case Version per Run** (one logical Execution; another Run = new Execution) | DM §5.6, Review §2.6, §2.9, §4/S5, Final Corrections §2–§3 | S5 | Attempt history durable & queryable. Temporal/orchestration retries must NOT surface as Test Attempts. |
| H-5 | Run state machine `Queued/Running/Waiting for Human/Completed/Failed/Cancelled` with `waiting_kind` (Manual Activity / Approval); cancel marks pending Manual Activities/Approvals cancelled with actor/timestamp/reason | DM §5.3, Review §2.9, §2.10 | S5, S1 | Run state and Execution outcome never conflated; no implicit pass field on Run. |
| H-6 | Evidence: precise association; policy (Required/Recommended/Not Required); completeness computed **at result finalization**; binary availability/expiry reported **separately**; expiry must not retroactively downgrade completeness; no default 7-day TTL for Evidence | DM §5.8, Review §2.5 | S5, S6, S8, S10 | Generic Artifact TTL must not silently apply to Evidence; no configured policy = no automatic expiry; metadata stays queryable after binary expiry. |
| H-7 | Failure records: automatic creation only for Failed attempts and diagnosable infra/tooling Errors; explicit recording with rationale otherwise; classification (6 values) on Failure records; append-only classification history with reason; post-decision reclassification event | DM §5.9, Review §2.8, §3/Journey E | S5, S8 | Skipped never classified; Inconclusive/Blocked never auto-create Failure. |
| H-8 | Defect entity + multi-links; local system-of-record; external status/assignee read-only external metadata; conflict visibility; no two-way text sync in v1 | DM §5.10, Review §2.4 | S8 | Local title/description authoritative. |
| H-9 | QA Decision: scope exactly one Task or one Cycle; values Pass/Conditional Pass/Fail/Blocked/Not Assessed; **immutable on confirm**; supersession as explicit action with `qa.decide` + mandatory reason; history retained; supersession does not reopen/mutate Cycle lifecycle | DM §5.11, Review §2.1 | S2, S3, S9 | Agent recommendation is a separate record, never the decision. No edit/delete endpoints used by UI. |
| H-10 | Waiver entity (scope, rationale, risk, approver, validity, conditions; never mutates failure/defect); expiry/revocation states | DM §5.12 | S8, S9 | Expired/revoked queryable for decision-flow warnings. |
| H-11 | Metrics endpoints: numerator/denominator/scope/window/exclusions + N/A signaling; Evidence Completeness pinned to finalization time; Requirement Coverage requires complete Requirement inventory (external references), else N/A; Defect Yield unique confirmed Defects; Error excluded from product-fail counts | DM §7, Review §2.3, §2.5, §4/S10 | S10, S5 | N/A ≠ zero. Evidence availability separate from completeness. |
| H-12 | Report scope/preview/immutable snapshot (P0); file exports PDF/HTML/MD/CSV (P1) | FR-14, Review §4/S10 | S10 | Snapshot time + scope on artifact. |
| H-13 | Draft autosave + pending-save state + named checkpoints + revision-conflict detection/recovery | DM §5.2, Review §4/S4 | S4 | Never silent overwrite. |
| H-14 | Workflow publish: severity semantics (Error blocks / Warning per-warning acknowledgment / Info advisory); published Version pins **Agent Team composition + authority snapshot**; unsupported step types must not appear as available | Review §3/Journey B, §4/S4 | S4 | Team snapshot resolvable for historical Runs. |
| H-15 | Audit events with actor type (human/agent/system) for publish, cancel, retry, classification, decision/supersession, waiver, cycle membership changes, sync conflicts | FR-15, Review §2.1/§2.10 | all | Powers S3 membership history, timelines, notifications. |
| H-16 | Effective permissions API: capability checks consumed by UI per action; final identifiers per Backend contract | Review §5 | all | UI invents no role hierarchy. |

Sequencing (unchanged from audit F-01): domain model extension first, then API, then UI. S4 Builder remains earliest-implementable with H-13/H-14 + palette mapping resolved.

## 2. Frontend implementation notes

- Reuse existing components/patterns; new component deltas in `04-states-and-interactions.md` §4.
- Correct before build: 44 px controls (F-08), no 10 px text (F-09), single pill height (F-10), radius scale (F-23), one style per classification value (F-11), consistent totals (F-18), select/dropdown (F-26).
- **Run state and Execution outcome must render from separate API enums** — two pill families, no shared component state.
- **No configurable Run retry UI**; effective timeout display only where supported; Runner Group only where backed by real data + permissions (Review §2.6).
- **No unbacked controls rendered as editable** — S1 execution config shows supported fields only.
- Entity key prefixes render exactly as the API provides.
- **Execution identity:** the frontend renders one logical Test Execution per Test Case Version per Run (v1.2 §2, final); Suite grouping references — never duplicates — the Execution; counts and metrics use the deduplicated totals.
- **Attempt finality:** the frontend renders active-attempt / latest-completed / finalized-outcome states **from the revised Backend contract's exact field names** (H-4); no frontend-only finality rule is implemented.
- **A Failed outcome is never rendered as "Product Failure" by itself** — classification appears only via Failure records (auto-created only for Failed attempts and diagnosable infra/tooling Errors per v1.1 §3/Journey E).
- **Defect confirmation and QA Decision confirmation** use the actual backend capabilities (`defect.manage`, `qa.decide`) with API-provided permission states (H-16).
- Defect external panel is read-only metadata rendering; no write-back interactions implemented.
- Decision records render immutable; supersession flow writes a new record via H-9 — frontend must not offer PATCH-style editing of confirmed decisions.
- Evidence UI renders completeness (finalization-time) and availability (current) from separate fields — never derives one from the other.
- Permissions: every action's enabled/disabled state consumes effective permissions from the API (H-16); tooltips reference capabilities, not roles.

## 3. Data requirements per screen (summary)

- S1: Tasks(list+counts), published Workflows, Environments, effective permissions, eligible Cycles-of-task. **No assignee field consumed unless API provides it.**
- S2: Task detail, Cycles+Runs rollups, Decisions grouped by scope + supersession chain, Defects, Activity, reclassification notifications.
- S3: Cycle + current membership + **membership history** + completion summary + unresolved Failures + Cycle-scope decision.
- S4: Draft revision + validation (severity) + version history + Agent Team config + pinned Team snapshot at publish + checkpoint list + conflict payload + keyboard-authoring interactions.
- S5: Run (state + waiting_kind) + node path + Executions + Attempts (active/completed/final) + Evidence (completeness + availability) + Failures (classification history) + cancellation events on pending actions + actor-attributed timeline + pinned context + mutable Cycle association.
- S6/S7: Cases/Suites with per-version review states, execution-count-per-version, resolution preview at Run start, Run-plan snapshot.
- S8/S9: Defect + links + read-only external metadata + sync state; Decision + recommendation + supersession chain + reclassification notifications; Waiver + validity.
- S10: Metric blocks (num/den + inventory-completeness flag for Requirement Coverage), comparison series, snapshot metadata. Exports P1.

## 4. Edge cases to test in implementation

1. Run with zero Test Executions (valid; progress "0 of 0 → N/A").
2. Task with zero Runs (valid; full Task UX).
3. Run assigned to a Cycle after completion; then moved to another Cycle of the same Task (both events audited; move blocked if target Cycle completed/cancelled).
4. Attempt retry while previous attempt's evidence still uploading (active vs latest-completed distinction).
5. Required-evidence missing at finalization + operator without override permission (result recorded, incomplete flag set).
6. Evidence binary expires after finalization (completeness unchanged; availability badge flips; report still shows historical completeness).
7. Waiver expires between decision confirmation and release (decision immutable; warning state only).
8. Concurrent draft edits by two builders (conflict recovery flow).
9. Published version removed from library while historical Run exists (immutable version remains resolvable).
10. Generated test case proposed while same case edited by human (draft version conflict).
11. Metric with zero denominator (N/A, not 0).
12. Cycle completion attempted with a member Run still Running (blocked, blocking Run identified).
13. Cancel Run while Waiting for Human: Approval (pending approval shows cancelled/not actionable in timeline).
14. Failure reclassified after a Decision referencing it (notification appears; decision unchanged; classification chain complete).
15. Suite member with `latest_approved` at Run start when no approved version exists (resolution error before Run start — surfaced, not silently skipped).
16. Test Case Version shared by multiple Suites in one Run: exactly one logical Test Execution; Suite views reference it with an "appears in N suites" note; counts never inflate (v1.2 §2, final rule).
17. Reviewer rejects a Test Case version, then edits: the rejected version stays in history unmodified with its rejection record; the edit creates a new Draft version; `latest_approved` still resolves to the last approved version (v1.2 §1).
18. Retry running while a previous attempt completed: Execution shows "Retry in progress · latest completed attempt" — finalized outcome slot renders "not finalized"; when the backend finalizes, the marker moves (v1.2 §3).
