# 03 — Screen Inventory & Specifications

Per-screen format (Brief §5): primary user & job-to-be-done · entry/exit · content hierarchy · actions & permissions · required states · data dependencies · acceptance criteria.

State codes referenced below are defined in `04-states-and-interactions.md` (§ State Matrix). All counts/metrics follow Brief §7 (numerator/denominator inspectable; N/A ≠ 0).

---

## S1 · Project Workbench (exists: Figma 13.1 `113:737`, with corrections)

- **Primary user / JTBD:** QA Practitioner — "Understand the QA state of this project's Tasks and act on them."
- **Entry:** workspace nav → Project default. **Exit:** Task detail, Runs Monitor, Builder, intake submit.
- **Hierarchy:** Task journey stepper (guidance, not progress of a single object) → Tasks table → Recent activity → Task intake panel (380 px right).
- **Content & actions:**
  - Task list columns: key, title, type (Feature/Bug Fix/Regression/Release/extensible), **operational status**, **QA Decision badge (separate column — never merged into status)**, priority, assignee/owner, run/cycle counts. Filters: status, type, owner, QA decision, has-cycle; search. Pagination with consistent totals (fixes F-18: header must say "Recent 5 · 24 total" or list all with virtual scroll — single source of truth per surface).
  - Task intake (numbered 1 TASK / 2 CONTEXT / 3 WORKFLOW & EXECUTION): all controls at 44 px height (fixes F-08), select/dropdown pattern per `components.md` (fixes F-26), full type taxonomy (fixes F-24). Execution config shows only backed fields; Retry/Timeout/Runner-group appear as "policy defaults (read-only)" until API supports overrides (fixes F-17). Workflow Version selector lists only published versions with `Published · immutable` affix; Start disabled with reason if none selected.
  - Cycle association: Cycle picker limited to this Task's Cycles; "Create Cycle" inline; "Run outside Cycle" is an explicit choice, not a default to be silently skipped.
- **Permissions:** create/edit Task = QA Operator+; Start Run = QA Operator+; Viewer = read-only (list visible, actions hidden with permission tooltips).
- **States:** empty, loading, error, permission-denied, intake form validation, submit-in-progress, start-disabled-with-reason, autosaved-draft (with explicit "Save draft" affordance — fixes F-16: label "Draft saved HH:MM · explicit save" instead of bare "Autosaved").
- **Data dependencies:** Tasks (project), Task→Runs/Cycles counts, published Workflows, Environments, member permissions.
- **Acceptance criteria:** Task exists and is fully usable with zero Runs; QA Decision column visible and distinct; totals consistent; every control ≥44 px; intake submit creates Task and (optionally) Run with correct Task+Version+optional Cycle bindings.

## S2 · Task Detail (new screen)

- **Primary user / JTBD:** QA Practitioner — "See everything about this Task's QA work in one auditable place."
- **Hierarchy:** header (key, title, type, **operational status stepper**, links) → tabs: **Overview** (context, acceptance criteria, reference links, attachments) · **Cycles** · **Runs** · **Test Cases** (traceability) · **Defects** · **QA Decision** · **Activity/History**.
- **Key rules:** Status stepper (Draft→Open→In Progress→Ready for QA→In QA→QA Complete; Cancelled/On Hold) is visually and semantically separate from QA Decision panel. QA Decision tab shows: current decision (Pass/Conditional Pass/Fail/Blocked/Not Assessed), scope (this Task or one of its Cycles), rationale, decision-maker (human, with permission), timestamp, referenced evidence/defects/waivers, and **append-only decision history** (new supersedes, never erases). Agent recommendations render as a clearly-labeled "Recommendation — not final" card beside the human decision record.
- **Actions:** edit Task (Operator+), create Cycle (Operator+), start Run (links to S1 intake step 3), confirm/edit QA Decision (explicit `qa-decision` permission), create Waiver from decision flow (permission-controlled), reopen Task with reason.
- **States:** all standard (§04); "no cycles yet" empty with CTA; "no runs yet — Task is still valid" explicit copy (Brief §6 rule 1).
- **Acceptance:** a user can answer "what is this Task's current QA disposition and on what evidence?" in ≤2 clicks; Task/Run/Cycle/Execution never conflated; every decision traceable.

## S3 · Test Cycle Detail (new screen — fixes audit F-03)

- **Primary user / JTBD:** QA Practitioner/Lead — "See which Runs belong to this iteration and what the Cycle concluded."
- **Hierarchy:** header (Cycle label + purpose, parent Task link, lifecycle: Planned/Active/Completed/Cancelled) → member Runs list (state, version, started-by, outcome summary, cycle-position) → Cycle completion summary (scope, outcomes, unresolved failures, QA disposition) → Cycle QA Decision (if scoped to Cycle).
- **Actions:** assign existing unassigned Runs of the same Task to this Cycle; move a Run between Cycles (confirmation + audit); complete Cycle (explicit summary step, warns about unresolved failures); cancel Cycle.
- **States:** standard; empty ("no runs in this cycle yet — runs may be added at start or later"); completed (read + "new cycle" CTA — history never locked away, per Domain §5.4).
- **Data dependencies:** Cycle→Runs (0..n), Run outcomes, Cycle decision, failure roll-up.
- **Acceptance:** Cycle→Runs relationship (Domain rule 4/F-03) is fully visible; completing a Cycle never hides prior Runs.

## S4 · Workflow Builder (exists: 13.2 `113:961`, with corrections)

- **Primary user / JTBD:** Workflow Builder — "Compose, validate, and publish a reusable QA process."
- **Corrections carried into design:**
  - **Severity semantics (F-12):** one canonical rule shown identically in validation card, inspector, and strips: *Error blocks Publish. Warning requires explicit acknowledgment before Publish. Info advisory.* Warning acknowledgment is a checkbox per warning with the publish summary listing acknowledged warnings.
  - **Palette→step catalog mapping (F-15):** palette groups map to backend catalog (`spec/retrieve/filter/planner/approval/generate/http/condition/triage/merge/report`). New UX categories (AI Agent, Agent Team, Human, Automated Test, Integration) are labeled "requires component mapping — see handoff" in spec notes; canvas nodes render category eyebrow from the mapped component.
  - **Agent Team (F-13):** per Domain §5.13, Agent Team may contain Human and AI members — resolved with Product (open question OQ-3); inspector labels members by type ("Human member" / "AI Agent member") with distinct icons-as-text chips, and states explicitly that membership does not grant approval authority.
  - **Manual Test Activity vs Approval (Brief §6):** two separate palette entries and two separate inspector schemas. Manual Activity inspector: assignee/role, steps, expected/actual, result, notes, wait-for-completion toggle. Approval inspector: approver authority, decision semantics, fallback path (warning if missing).
  - **Autosave/conflict (F-16, Brief §4.2):** header shows "Draft · autosaved HH:MM · revision N" plus explicit "Save checkpoint" (named revision). Concurrent-edit conflict → modal with diff compare / "keep mine" / "reload theirs" — never silent overwrite (Domain §5.2).
  - **Publish confirmation (F-06):** Publish opens a summary modal (revision, validation result, acknowledged warnings, "this creates an immutable version" statement); Discard confirms if dirty.
- **States:** empty (blank canvas), validation, saving, unsaved-changes (guard), **revision-conflict**, load-error, permission-restricted (Viewer), published-read-only with "Duplicate as new draft" (13.2S-05 kept).
- **Acceptance:** Error-blocks/Warning-acknowledge/Info behavior identical in UI and backend contract; draft edits never touch published versions; conflict resolution path exists; both destructive actions guarded.

## S5 · Run Workspace (exists: 13.3 `113:1204`, with corrections)

- **Primary user / JTBD:** QA Practitioner — "Understand what this Run did, attempt by attempt, with evidence, and act on failures."
- **Corrections carried into design:**
  - **Outcome vocabulary (F-02):** pills Passed/Failed/Blocked/Skipped/Inconclusive/Error map to the new Test Execution outcome contract (handoff doc); `Error` visually and semantically separated from product failures everywhere (separate pill style + "tooling" label; excluded from pass-rate numerators per Domain §5.6/§7).
  - **Progress metric (F-05):** bar labeled **"Processed 12 of 12 · Executed 11 of 12 (1 skipped)"** with inspectable numerator/denominator; a 0-attempt case never counts as executed.
  - **Classification scoping (F-19):** failure classification applies only to Failed/Blocked/Inconclusive/Error attempts; a Skipped case shows a *skip reason* field, never a classification. Classification card header shows the exact attempt scope ("Applies to attempt 2").
  - **Cancel/lifecycle (F-06/F-07):** while Queued/Running/Waiting-for-Human, header shows Cancel Run with confirmation (reason optional, recorded with actor/timestamp); cancelled/failed run states designed.
  - **Cycle context (F-03):** pinned Run-context Cycle row becomes a link to S3 Cycle detail; run header shows "Cycle: CY-118 · 3rd of 5 runs".
  - **Evidence policy (Brief §6):** attempt rows show evidence policy (Required/Recommended/Not Required); missing Required evidence renders the outcome pill with an "Evidence incomplete" badge — result recorded, never blocked; override is a permission-gated action requiring reason.
  - **Attempts:** list is always expandable full history ("Preserved for audit" label kept); retry creates a new attempt row with reason; final-attempt marker with tooltip explaining the final-outcome policy.
- **Sections:** header (state, cancel/export/actions) → outcome pills + progress → Test Executions grouped by Suite → selected Execution detail (attempts, evidence viewer, failure record) → activity timeline (actor attribution: agent vs human vs system, per Domain §5.13) → Run context (pinned Task/Version/Cycle/Environment).
- **States:** running, waiting-for-human, retrying, completed, failed, cancelled, evidence-error, empty-cycle, no-cases, runner/agent-unavailable, load-error, permission-restricted.
- **Acceptance:** attempt history never collapsed; Completed run never renders as a Pass without a QA Decision; product vs environment vs tooling failures distinguishable in ≤1 click; every metric inspectable.

## S6 · Test Case Library (new) and S7 · Test Suite Library (new)

- **JTBD:** Practitioner — "Maintain reusable, versioned test assets with a review lifecycle."
- **Test Case list:** columns key/title, version, method (Manual/Automated — metadata chip, not a separate entity), status (Draft/In Review/Approved/Deprecated/Archived), requirement links, evidence policy, last activity. Filters: status, method, suite, requirement, tag.
- **Case detail:** objective, preconditions, data refs, steps, expected result, requirement links, tags, evidence policy; **version history** (each execution binds to an exact version — list shows "executed N times against this version"); review actions: Approve/Reject/Request changes (permission: QA Reviewer+). Agent-proposed cases arrive in Draft with "Proposed by <agent>" attribution and are never silently approved.
- **Suite detail:** member Test Cases with version-selection policy; membership changes are versioned/snapshotted so past execution scope is reproducible (historical runs show the snapshot, with "membership changed since" notice if applicable — open decision OQ-2).
- **States:** standard set; review-pending queue state; "generated cases awaiting review" badge.
- **Acceptance:** generated case cannot reach Approved without human action; execution always references an exact version; suite history reproducible.

## S8 · Defect Detail (new) and S9 · Quality Decision Center (new)

- **Defect detail:** title/description, status (defect status ≠ failure status), severity, linked Failures (many), Test Cases, Tasks, Attempts, Evidence; optional external tracker mapping (external ID, URL, sync state, last sync) with **visible sync conflicts** — external updates never silently overwrite local audit history; linked Waivers with validity/expiry.
- **QA Decision flow (from Task/Cycle):** decision scope selector (this Task, or one Cycle — exactly one), value, rationale (required), evidence/defect/waiver references, agent recommendation shown as input only. Confirm requires `qa-decision` permission; record is append-only; superseded decisions remain in history with timeline.
- **Waiver flow:** separate entity created from decision flow or defect/failure; fields: scope, rationale, risk, linked Failure/Defect, requester, approver (human, permission-controlled), validity/expiry, conditions. **Waiver chip renders beside the failure/defect, never replacing it.** Expired waiver = neutral "expired" chip + warning in decision flow ("waiver no longer justifies exception").
- **States:** standard; expired-waiver state; sync-conflict state; insufficient-permission.
- **Acceptance:** Failure ≠ Defect visually and structurally; waiver never hides failure; every decision/waiver auditable with actor type.

## S10 · Reporting (new)

- **JTBD:** QA Lead — "Produce a trustworthy, scoped, transparent quality report."
- **Types (FR-14):** Executive Summary, Detailed QA, Coverage & Traceability, Defect & Failure, Run & Cycle Comparison.
- **Flow:** scope picker → type/sections picker → preview → snapshot (generation time + scope banner) → export (PDF/HTML/MD; CSV for tables; permission-gated).
- **Metric presentation:** every metric block shows value + inspect panel (numerator, denominator, scope, window, exclusions, N/A flag). Product failures and environment/tool errors shown as **separate series everywhere**; infrastructure Errors excluded from pass-rate; unique Defects counted once. N/A rendered as "N/A — insufficient data", never 0 (Brief §7).
- **States:** standard; insufficient-data section state (N/A); export-in-progress; permission-denied export.
- **Acceptance:** any number in the report can be traced to its formula and source scope in ≤1 click; snapshot timestamp always visible; no N/A-as-zero.

## Run & Cycle comparison view (part of S10)

Side-by-side metrics for selected Cycles/Runs with same-metric inspect; flaky-test flag (from metric definition) rendered as a label with the definition popover, not as a raw confidence number.
