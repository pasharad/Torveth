# 02 — Persona-Based Core User Flows (v1.2)

Maps PRD §5 Journeys A–F to interaction flows, revised per Product Review v1.1 §3 (mandatory corrections). Each flow lists: actor, trigger, steps, decision points, error exits. These flows define required prototype wiring for the future Figma round (no Figma edits in this round).

## Journey A — Intake and run QA for a Task (QA Practitioner)

```mermaid
flowchart TD
  A1[Open Project] --> A2{Task exists?}
  A2 -- no --> A3[Create/Import Task<br/>type, context, AC, links] --> A4
  A2 -- yes --> A4[Open Task detail]
  A4 --> A5[Select published Workflow Version]
  A5 --> A6[Choose Environment / Execution target<br/>only supported config fields]
  A6 --> A7{Associate Cycle?}
  A7 -- existing --> A8[Pick eligible Cycle of this Task]
  A7 -- new --> A9[Create Cycle with purpose label]
  A7 -- no --> A10[Run outside Cycle - explicit option<br/>assignable later]
  A8 --> A11[Start Run - confirmation with summary]
  A9 --> A11
  A10 --> A11
  A11 --> A12[Run Workspace: monitor<br/>Queued/Running/Waiting for Human]
  A12 --> A13[Handle pending Human action<br/>Manual Activity OR Approval - labeled kind]
  A13 --> A12
  A12 --> A14[Inspect Executions, Attempts,<br/>Evidence, Failures]
  A14 --> A15{Product Failure confirmed?}
  A15 -- yes --> A16[Create/link Defect - explicit action only]
  A15 -- no --> A17
  A16 --> A17[Agent recommends QA Decision<br/>recommendation - not final]
  A17 --> A18[Human with qa.decide confirms Decision<br/>reason mandatory if superseding]
  A18 --> A19[Decision recorded independently.<br/>Task status transition is a SEPARATE<br/>authorized operation task.manage]
```

**v1.1 corrections applied (Product §3/Journey A):**
- Task creation is independent from Run creation (A3 → A4 has no forced Run step; a Task with zero Runs is a complete, valid state).
- QA Decision confirmation **never** transitions Task operational status. A19 is explicitly two separate operations: the Decision is recorded independently; any Task status change (e.g., In QA → QA Complete) is a separate, separately-authorized action with its own actor and audit entry.
- No wording anywhere implies "decision passes/fails the Task".
- **One logical Test Execution per Test Case Version per Run (v1.2 §2):** suite membership in multiple Test Suites within the same Run produces exactly one Test Execution per Test Case Version; Suite views reference — not duplicate — that Execution; counts never inflate.

Error exits: E1 workflow version unpublished → Start disabled with reason; E2 environment unavailable → warning + alternative suggestion, no silent fallback; E3 run start fails → error state with retry, Run not created. **No automatic Run-level retry exists in v1** (Product §2.6) — a failed start is surfaced to the user, who may explicitly start again.

## Journey B — Create and publish a Workflow (Workflow Builder)

```mermaid
flowchart TD
  B1[New Workflow - blank/template] --> B2[Configure draft:<br/>steps, branching, Agent Team config,<br/> Manual Activities, tools, authority]
  B2 --> B3[Autosave persists draft<br/>+ pending-save state]
  B3 --> B4[Validate]
  B4 --> B5{Severity?}
  B5 -- Error --> B6[Publish blocked - fix required]
  B5 -- Warning --> B7[Publish requires explicit<br/>per-warning acknowledgment]
  B5 -- Info --> B8[Advisory only]
  B6 --> B2
  B7 --> B9[Publish confirmation: revision,<br/>acknowledged warnings, pinned Agent Team<br/>composition snapshot]
  B8 --> B9
  B9 --> B10[Immutable Workflow Version created.<br/>Agent Team membership + authority pinned.<br/>Existing Runs keep their versions]
  B2 -.conflict.-> B11[Revision conflict:<br/>compare / keep mine / reload theirs<br/>never silent overwrite]
```

**v1.1 corrections applied (Product §3/Journey B):**
- Severity behavior preserved and stated canonically: **Error blocks Publish · Warning requires explicit per-warning acknowledgment · Info advisory**. Identical wording across validation card, inspector, state strips, and handoff.
- Palette shows only currently supported step types; future categories (Agent/Agent Team as steps where unbacked, Integration) are either absent from the active palette or visibly marked "future capability — not in this release", never presented as implemented (Product §3/Journey B, §4/S4).
- Manual Test Activity / Approval / Automated Test execution / Agent / Agent Team configuration / Integration are clearly separated palette/spec categories. **Agent Team is presented as a Workflow configuration element** (pinned into the published Version and Run execution context), not as necessarily a standalone Step Type.
- Agent Team membership and authority are **snapshotted at publish** into the Workflow Version / Run execution context (Product §4/S4).
- Run-side waiting states distinguish `Waiting for Human: Manual Activity` from `Waiting for Human: Approval` (Product §2.10).
- Conflict handling is an explicit recovery path (B11), not an error dead-end.

## Journey C — Build reusable Test Assets (QA Practitioner / Reviewer)

```mermaid
flowchart TD
  C1[Create manually OR Agent/Workflow proposes] --> C2[New Draft version<br/>review state is VERSION-SPECIFIC<br/>versions are IMMUTABLE once submitted]
  C2 --> C3{Reviewer reviews this specific version}
  C3 -- Approve --> C4[Version-specific APPROVAL record<br/>this version = Approved]
  C3 -- Reject / Request changes --> C5[Version-specific REJECTION record<br/>mandatory reason<br/>version stays in history UNMODIFIED]
  C3 -- Archive --> C6[Archive - separate operation<br/>not the same as reject]
  C4 --> C7[Approved version remains approved<br/>and usable for execution forever]
  C5 --> C8[Further editing creates a NEW Draft version<br/>rejected version never modified or<br/>silently returned to Draft]
  C8 --> C3
  C4 --> C10[Suite members: pinned version OR latest_approved<br/>latest_approved = LATEST APPROVED version<br/>never the latest edited version<br/>resolved at Run start - snapshot in Run plan]
  C6 --> C9[Archived - reversible per policy]
```

**v1.1 corrections applied (Product §3/Journey C):**
- Approve acts on a **specific immutable version**; previously approved versions stay approved and usable after new versions are created.
- Reject / Request Changes **records the reason on the submitted version** — it is not Archive. Archive is a separate operation.
- Suite membership uses pinned versions or `latest_approved`, resolved into a concrete-version snapshot at Run start and persisted in the Run plan (ADR-007, final).

**v1.2 corrections applied (Final Product Corrections §1 — immutable review lifecycle):**
- Versions are immutable once submitted. **A rejected version is never modified and never silently returned to Draft.** Reject/Request Changes creates a **rejection review record with a mandatory reason** on that version; the rejected version remains available in history.
- Approve creates a **version-specific approval record**. Editing after approval (or rejection) always creates a **new Draft version** — there is no in-place revision of any submitted version.
- Previously approved versions remain approved and available for historical execution.
- `latest_approved` refers to the **latest approved version, not the latest edited version**.
- The UI distinguishes four things explicitly: **version content state** (Draft/Submitted/…) · **review state/history per version** (approval and rejection records with reasons) · **current editable Draft version** · **latest approved version**. A single parent-level "Approved" badge must never represent the review state of all versions.
- **Duplicate execution (Final Product Corrections §2):** a Test Case Version can have only **one logical Test Execution within a single Run**. Membership in multiple Test Suites does not create duplicate Test Executions: Suite views may reference the same Execution without counting it more than once. A retry creates a new Test Attempt under the same Test Execution; executing the same Test Case in **another Run** creates a new Test Execution. (Also reflected in Journey A, S5/S6/S7/S10, H-3/H-4.)

## Journey D — Retest and Cycle management (QA Practitioner)

```mermaid
flowchart TD
  D1[Task gets Cycle for an iteration] --> D2[Runs associated with Cycle - 0..n]
  D2 --> D3[Failed Execution → new Attempt<br/>same Execution + Run - history preserved]
  D3 --> D4[Explicit new Run for follow-up<br/>may join same Cycle]
  D4 --> D5[Completed/failed Run may be assigned<br/>to an eligible Cycle AFTER completion]
  D5 --> D6[New testing round → new Cycle]
  D6 --> D7{Complete Cycle?}
  D7 --> D8{All member Runs terminal?}
  D8 -- no --> D9[Completion blocked:<br/>non-terminal member Run]
  D8 -- yes --> D10{Unresolved Failures?}
  D10 -- yes --> D11[Completion summary reviewed +<br/>acknowledged by user before completing]
  D10 -- no --> D12[Complete Cycle: explicit summary<br/>scope, outcomes, unresolved failures, disposition]
  D11 --> D12
  D12 --> D13[Membership read-only after completion.<br/>Historical membership changes inspectable]
```

**v1.1 corrections applied (Product §3/Journey D):**
- A completed or failed Run can be assigned to an eligible Cycle after completion (in addition to at-start association).
- A Run belongs to zero or one Cycle at any time; reassignment is explicit and audited.
- A completed/cancelled Cycle does not accept membership changes (read-only membership).
- A Cycle cannot complete while any member Run is non-terminal.
- A Cycle may complete with unresolved Failures only after the user reviews and acknowledges the completion summary.
- Historical membership changes remain inspectable (membership-history section in S3).

## Journey E — Failure → Defect and Waiver (QA Reviewer)

```mermaid
flowchart TD
  E1[Attempt outcome] --> E2{Which outcome?}
  E2 -- Failed --> E3[Failure record may be<br/>auto-produced]
  E2 -- Error - diagnosable infra/tooling --> E4[Corresponding Failure<br/>may be auto-produced]
  E2 -- Inconclusive / Blocked --> E5[NO automatic Failure.<br/>May be explicitly recorded when a specific<br/>problem + rationale exist]
  E2 -- Skipped --> E6[Skip reason displayed.<br/>Never a Failure Classification]
  E3 --> E7[Failure Classification belongs to the<br/>FAILURE RECORD - not to bare outcomes]
  E4 --> E7
  E5 --> E7
  E7 --> E8[Analyzer proposes classification<br/>rationale + evidence ref]
  E8 --> E9[Human with failure.classify confirms/changes<br/>append-only history, reason required]
  E9 --> E10{Product Failure confirmed?}
  E10 -- yes --> E11[Create/link Defect - explicit action<br/>NEVER automatic]
  E10 -- no --> E12
  E11 --> E12{Risk accepted?}
  E12 -- yes --> E13[Waiver: scope, rationale, risk, approver,<br/>validity, conditions - separate entity]
  E12 -- no --> E14
  E13 --> E14[QA Decision references evidence,<br/>Defects, Waivers]
  E14 --> E15[If a referenced Failure is later reclassified:<br/>visible historical notification on the Decision<br/>Decision itself never mutated]
```

**v1.1 corrections applied (Product §3/Journey E):**
- Automatic Failure creation only for Failed attempts and diagnosable infrastructure/tooling Errors; Inconclusive and Blocked alone never auto-create a Failure; explicit recording requires a specific problem and rationale.
- Failure Classification belongs to a Failure record, not automatically to every Outcome.
- Skipped displays skip reason, never classification.
- Defect creation/linking is always an explicit separate action — no automatic Defect creation.
- Reclassification after a Decision: append-only classification history; the confirmed Decision shows a visible historical notification and is never mutated or silently revised (Product §2.8).

## Journey F — Reporting (QA Lead)

```mermaid
flowchart TD
  F1[Select scope: Project/Task/Cycle/date range/Runs] --> F2[Select type + sections]
  F2 --> F3[Metrics computed: numerator, denominator,<br/>scope, exclusions, window; N/A when insufficient]
  F3 --> F4[Preview]
  F4 --> F5[Immutable snapshot report<br/>generation time + scope banner - P0]
  F5 -.P1.-> F6[Export PDF/HTML/MD; CSV for tables<br/>permission-gated]
```

**v1.1 corrections applied (Product §4/S10, §2.3, §2.5):**
- Scope, preview and immutable snapshot remain **P0**; file exports (PDF/HTML/MD/CSV) are **P1** in screen scope and acceptance criteria.
- **Requirement Coverage is N/A when a complete, reliable Requirement inventory is unavailable for the scope** — Test Case links alone do not prove the denominator (Product §2.3).
- **Evidence Completeness reflects completeness at result-finalization time**; later binary expiry never retroactively downgrades it. Current Evidence availability/expiry is displayed separately (Product §2.5).
- Defect Yield counts **unique confirmed Defects** only; `Error` stays separate from product Fail in every series.
