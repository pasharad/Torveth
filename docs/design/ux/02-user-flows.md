# 02 — Persona-Based Core User Flows

Maps PRD §5 Journeys A–F to interaction flows. Each flow lists: actor, trigger, steps, decision points, error exits. Mid-fidelity flow diagrams (Mermaid) are the source for Figma prototype wiring (audit F-22: 0 reactions today — these flows define the required connections).

## Journey A — Intake and run QA for a Task (QA Practitioner)

```mermaid
flowchart TD
  A1[Open Project] --> A2{Task exists?}
  A2 -- no --> A3[Create/Import Task<br/>type, context, AC, links] --> A4
  A2 -- yes --> A4[Open Task detail]
  A4 --> A5[Select published Workflow Version]
  A5 --> A6[Choose Environment / Execution target<br/>optional Runner Group, defaults shown]
  A6 --> A7{Associate Cycle?}
  A7 -- existing --> A8[Pick Cycle belonging to this Task]
  A7 -- new --> A9[Create Cycle with purpose label]
  A7 -- no --> A10[Run outside Cycle<br/>assignable later]
  A8 --> A11[Start Run - confirmation with summary]
  A9 --> A11
  A10 --> A11
  A11 --> A12[Run Workspace: monitor<br/>Queued/Running/Waiting for Human]
  A12 --> A13[Handle Human Activity if assigned<br/>steps, expected/actual, evidence]
  A13 --> A12
  A12 --> A14[Inspect Executions, Attempts, Evidence, Failures]
  A14 --> A15{Product Failure confirmed?}
  A15 -- yes --> A16[Create/link Defect]
  A15 -- no --> A17
  A16 --> A17[Agent recommends QA Decision]
  A17 --> A18[Authorized human confirms/edits Decision<br/>references evidence, defects, waivers]
  A18 --> A19[Task QA state updated; history preserved]
```

Error exits: E1 workflow version unpublished → Start disabled with reason (13.1S-04 pattern); E2 environment unavailable → warning + alternative suggestion, no silent fallback; E3 run start fails → error state with retry, Run not created.

## Journey B — Create and publish a Workflow (Workflow Builder)

```mermaid
flowchart TD
  B1[New Workflow - blank/template] --> B2[Configure draft:<br/>steps, branching, Agent Team, Manual Activities, tools, authority]
  B2 --> B3[Autosave persists draft]
  B3 --> B4[Validate]
  B4 --> B5{Severity?}
  B5 -- Error --> B6[Publish blocked - fix required]
  B5 -- Warning --> B7[Publish requires explicit acknowledgment]
  B5 -- Info --> B8[Advisory only]
  B6 --> B2
  B7 --> B9[Publish confirmation:<br/>summary, revision, acknowledged warnings]
  B8 --> B9
  B9 --> B10[Immutable Workflow Version created<br/>existing Runs keep their versions]
  B2 -.conflict.-> B11[Concurrent edit detected<br/>compare/merge - never silent overwrite]
```

Interaction rules: Publish and Discard are destructive → confirmation with consequence summary + dirty guard (fixes F-06). Warning semantics: **Warning never blocks by itself; publish proceeds only after per-warning acknowledgment** (fixes F-12; single canonical rule across validation card, inspector, and state strips).

## Journey C — Build reusable Test Assets (QA Practitioner / Reviewer)

```mermaid
flowchart TD
  C1[Create manually OR Agent/Workflow proposes] --> C2[Draft/In Review - never auto-Approved]
  C2 --> C3[Authorized reviewer edits/approves/rejects]
  C3 -- approve --> C4[Approved - reusable Project asset]
  C3 -- reject --> C5[Archive with reason]
  C4 --> C6[Suite membership - versioned/snapshotted per execution]
  C6 --> C7[Executions reference exact Test Case version]
```

## Journey D — Retest and Cycle management (QA Practitioner)

```mermaid
flowchart TD
  D1[Task gets Cycle for an iteration] --> D2[Runs associated with Cycle - 0..n]
  D2 --> D3[Failed Execution → new Attempt in same Run<br/>history preserved]
  D3 --> D4[Follow-up Runs may join same Cycle]
  D4 --> D5[New testing round → new Cycle]
  D5 --> D6[Complete Cycle: explicit summary<br/>scope, outcomes, unresolved failures, QA disposition]
  D6 --> D7[Historical Runs and decisions remain]
```

Rule: a Run outside all Cycles can be assigned to a Cycle later via Run context "Add to Cycle" (only Cycles of the same Task are eligible; a Run already in a Cycle offers "Move" with confirmation and audit).

## Journey E — Failure → Defect and Waiver (QA Reviewer)

```mermaid
flowchart TD
  E1[Attempt/step fails / errors / inconclusive] --> E2[Failure recorded at precise scope]
  E2 --> E3[Analyzer proposes classification<br/>rationale + evidence ref]
  E3 --> E4[Authorized human confirms or changes<br/>reclassifications keep full history]
  E4 --> E5{Product Failure confirmed?}
  E5 -- yes --> E6[Create/link Defect - explicit action]
  E5 -- no --> E7
  E6 --> E7{Risk accepted?}
  E7 -- yes --> E8[Waiver: scope, rationale, risk, approver,<br/>validity/expiry, conditions - separate entity]
  E7 -- no --> E9
  E8 --> E9[QA Decision references evidence,<br/>Defects, Waivers]
  E9 --> E10[Audit: agent vs human actions distinguishable]
```

Display rule: a Waiver is always shown *alongside* the Failure/Defect (e.g., "Waived · expires 2027-01-15" chip on the failure row) — never as a replacement of the Failed outcome (Brief §6: waiver does not hide failure). Expired/revoked waivers switch the chip to "Waiver expired" neutral style.

## Journey F — Reporting (QA Lead)

```mermaid
flowchart TD
  F1[Select scope: Project/Task/Cycle/date range/Runs] --> F2[Select type + sections]
  F2 --> F3[Metrics computed: numerator, denominator,<br/>scope, exclusions, window; N/A when insufficient]
  F3 --> F4[Preview]
  F4 --> F5[Snapshot report with generation time + scope]
  F5 --> F6[Export PDF/HTML/MD; CSV for tables]
```

Every metric chip exposes an inspect affordance (hover-independent: a permanent "i" affordance with popover panel) showing numerator/denominator/scope/exclusions/N/A-ness (fixes F-05: no conflation of processed vs executed, no N/A-as-zero).
