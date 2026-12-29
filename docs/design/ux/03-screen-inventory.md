# 03 — Screen Inventory & Specifications (v1.1)

Per-screen: primary user & job-to-be-done · entry/exit · content hierarchy · actions & capabilities · required states · data dependencies · acceptance criteria.

State codes: see `04-states-and-interactions.md` (§ State Matrix, Specified/Designed/Verified). Capabilities are illustrative labels per Product Review §5, bound to the approved Backend permission matrix at implementation.

---

## S1 · Project Workbench (Figma 13.1 `113:737` exists; corrections below are **Specified only** until frames are redrawn)

- **Primary user / JTBD:** QA Practitioner — "Understand the QA state of this project's Tasks and act on them."
- **Entry:** workspace nav → Project default. **Exit:** Task detail, Runs Monitor, Builder, intake submit.
- **Hierarchy:** Task journey stepper (guidance, not object progress) → Tasks table → Recent activity → Task intake panel.
- **Content & actions (v1.1):**
  - Task list columns: key (API-rendered prefix — **no hard-coded `TASK-` prefix**), title, type (Feature/Bug Fix/Regression/Release/extensible), **operational status**, **QA Decision badge (separate column — never merged)**, priority, run/cycle counts. **No Assignee/Owner column** (removed — no authoritative API field; restore only when the Backend exposes it). Filters: status, type, QA decision, has-cycle; search. Single source of truth for totals per surface (fixes F-18).
  - Task intake (1 TASK / 2 CONTEXT / 3 WORKFLOW & EXECUTION): 44 px controls (F-08), select/dropdown pattern (F-26), full type taxonomy (F-24). **Execution config displays only supported fields**: Workflow Version (published only, `Published · immutable` affix), Environment/Execution target. **Run retry-policy controls and defaults removed** (Product §2.6); effective timeout may be displayed as a read-only policy value where supported; **Runner Group surfaced only where backed by actual data and permissions** (Product §4/S1, §2.6). Start disabled with reason if no published version selected.
  - **Run outside Cycle is an explicit option** in intake (not a silent default): Cycle picker (eligible Cycles of this Task) / Create Cycle / Run outside Cycle — three explicit choices.
  - Task creation is fully independent from Run creation (Product §3/Journey A).
- **Capabilities:** create/edit Task = `task.manage`; Start Run = `run.start`; Viewer = read-only per API effective permissions.
- **States (per 04 §1 matrix):** empty, loading, error, permission-denied, intake validation, submit-in-progress, start-disabled-with-reason, draft-saved. **Designed today:** empty/loading/error (13.1S); others Specified only.
- **Data dependencies:** Tasks (project), Task→Runs/Cycles counts, published Workflows, Environments, effective permissions.
- **Acceptance criteria:** Task fully usable with zero Runs; QA Decision column distinct from status; no unbacked config fields; totals consistent; controls ≥44 px; "Run outside Cycle" is an explicit user choice.

## S2 · Task Detail (no Figma frame yet — Specified)

- **Primary user / JTBD:** QA Practitioner — "See everything about this Task's QA work in one auditable place."
- **Hierarchy:** header (key, title, type, operational status stepper, links) → tabs: Overview · Cycles · Runs · Test Cases · Defects · QA Decision · Activity/History.
- **Key rules (v1.1):**
  - Operational status stepper (Draft→QA Complete; Cancelled/On Hold) is visually and semantically separate from the QA Decision panel. **Task-scope QA Decisions and Cycle-scope QA Decisions are shown as two separated groups** (Product §4/S2); each decision row states its scope explicitly (this Task / this Cycle) — a Decision never ambiguously targets both (Domain §5.11).
  - **Decision supersession history** is always visible: decisions are immutable; superseding is an explicit action requiring `qa.decide` and a **mandatory reason**; previous decisions remain listed with their original rationale, actor, timestamp. No edit/delete affordances on confirmed decisions (Product §2.1). Supersession does not reopen a completed Cycle or mutate its lifecycle.
  - Decision confirmation **never implies a Task status transition**; the Task status stepper changes only via a separate authorized operation (`task.manage`) with its own audit entry (Product §3/Journey A).
  - **Failure reclassification after a Decision:** a visible historical notification on the decision record ("Referenced Failure reclassified on <date> — see history"), without rewriting the decision (Product §2.8, §4/S2).
  - Agent recommendations render as a labeled "Recommendation — not final" card; the human decision record is separate.
- **Actions:** edit Task (`task.manage`), create Cycle (`task.manage`), start Run (`run.start`, links to S1 intake step 3), confirm/supersede QA Decision (`qa.decide` + reason), create Waiver from decision flow (`waiver.approve` for approval), reopen Task with reason (`task.manage`).
- **States:** standard set; "no cycles yet" empty with CTA; "no runs yet — Task is still valid" explicit copy.
- **Data dependencies:** Task, Cycles+Runs rollups, Decisions (history + supersession chain), Defects, Activity, effective permissions.
- **Acceptance:** user can answer "this Task's current QA disposition, per scope, on what evidence, superseded when and why" in ≤2 clicks; Task/Run/Cycle/Execution never conflated; decision immutability visible.

## S3 · Test Cycle Detail (no Figma frame yet — Specified; fixes audit F-03)

- **Primary user / JTBD:** QA Practitioner/Lead — "See which Runs belong to this iteration, what changed, and what the Cycle concluded."
- **Hierarchy (v1.1):** header (Cycle label + purpose, parent Task link, lifecycle: Planned/Active/Completed/Cancelled) → **current Run membership** list → **membership history** (separate section: added/moved/removed with actor, timestamp, audit) → completion summary (scope, outcomes, **unresolved Failures listed**, QA disposition) → Cycle-scope QA Decision.
- **Actions & rules (Product §3/Journey D, §4/S3):**
  - Assign eligible Runs (of the same Task, currently outside a Cycle) — including **completed/failed Runs after completion** — to this Cycle; move a Run between Cycles; both explicit and audited.
  - **Completed/cancelled Cycles have read-only membership** — no assign/move affordances, with explanation.
  - **Complete Cycle requires all member Runs to be terminal**; if any member Run is non-terminal, completion is blocked with the blocking Run listed.
  - **Completion with unresolved Failures is allowed only after the user reviews and acknowledges the completion summary** (explicit acknowledge step listing the unresolved Failures).
- **States:** standard; empty ("no runs in this cycle yet — runs may be added at start or later"); completed (read-only membership + "new cycle" CTA; history never hidden).
- **Data dependencies:** Cycle→Runs current + history, Run terminal states, Cycle decision, failure roll-up.
- **Acceptance:** Cycle→Runs relationship and its history fully visible and auditable; membership changes impossible after completion; completion gate enforced; completing never hides prior Runs.

## S4 · Workflow Builder (Figma 13.2 `113:961` exists; corrections **Specified** until redrawn)

- **Primary user / JTBD:** Workflow Builder — "Compose, validate, and publish a reusable QA process."
- **v1.1 corrections carried into the spec:**
  - **Severity semantics (canonical, unchanged):** Error blocks Publish · Warning requires explicit per-warning acknowledgment at publish · Info advisory. Identical wording across all surfaces (resolves F-12).
  - **Palette accuracy (Product §3/Journey B, §4/S4):** the active palette shows only supported step types; unsupported/future categories (Integration; Agent/Agent Team *as step types* where unbacked) are removed from the active palette or visibly identified as "future capability — not in this release". Separated categories: Manual Test Activity · Approval · Automated Test execution · Agent · Agent Team configuration · Integration (P1/deferred).
  - **Agent Team = Workflow configuration element** (not necessarily a standalone Step Type). **Agent Team version / immutable composition and authority are pinned/snapshotted into the published Workflow Version / Run execution context** (Product §4/S4).
  - **Pending-save state:** explicit "Saving… / Save pending" state plus saved-indicator ("Draft · autosaved HH:MM · revision N") and explicit "Save checkpoint" (named revision). **Revision-conflict recovery** modal: diff compare / keep mine / reload theirs — never silent overwrite (H-13).
  - **Publish confirmation (F-06):** summary modal (revision, validation result, acknowledged warnings, immutability statement, pinned Team snapshot); Discard confirms if dirty.
  - **Keyboard authoring (Product §4/S4):** the Builder is not declared Production-ready until keyboard accessibility covers **actual authoring**: create, connect, configure and remove nodes. v1 design spec commits to full keyboard authoring via canvas + outline/tree view; a read-only outline is explicitly *insufficient* for Production readiness. (Feasibility flag retained in 06.)
  - Manual Test Activity vs Approval: separate palette entries and inspector schemas (assignee/steps/result/wait vs approver authority/decision semantics/fallback path warning).
- **States:** empty, validation, saving, **pending-save**, unsaved-changes guard, revision-conflict, load-error, permission-restricted, published-read-only with "Duplicate as new draft". Designed today: empty/validation/saving/published strips (13.2S); the rest Specified.
- **Acceptance:** Error/Warning/Info behavior identical in UI and backend contract; draft edits never touch published versions; Team composition pinned at publish; conflict recovery works; destructive actions guarded; keyboard authoring demonstrable before Production declaration.

## S5 · Run Workspace (Figma 13.3 `113:1204` exists; corrections **Specified** until redrawn)

- **Primary user / JTBD:** QA Practitioner — "Understand what this Run did, attempt by attempt, with evidence, and act on failures."
- **v1.1 corrections carried into the spec:**
  - **Run context (Product §4/S5):** Task and Workflow Version are **immutable pinned Run context**; **Cycle membership is a mutable, audited association** rendered as a link + assignment control ("Add to Cycle / Move" with confirmation and audit), never as a pinned immutable field.
  - **Attempt vs Execution outcome (Product §4/S5):** the UI distinguishes **active Attempt** (in progress), **latest completed Attempt**, and **finalized Execution outcome**. While a later Attempt is running, the earlier failed Attempt is never labeled "final" — the final marker appears only when the Execution is finalized (per the documented final-outcome policy). Attempt list is always expandable full history ("Preserved for audit"); retry reason recorded.
  - **Outcome/state separation (Product §2.9):** Test Execution outcome pills (`Passed/Failed/Blocked/Skipped/Inconclusive/Error`) are a different component family from Run state pills (`Queued/Running/Waiting for Human/Completed/Failed/Cancelled`); never conflated. `Error` is visually labeled as tooling/infrastructure and excluded from product-fail numerators.
  - **Waiting kind (Product §2.10):** `Waiting for Human` renders with a **pending-action type**: `Waiting for Human: Manual Activity` vs `Waiting for Human: Approval`, each linking to its action surface.
  - **Cancellation (Product §2.10):** cancelled Runs show pending Manual Activities **marked Cancelled** (visible in the activity timeline, with actor, timestamp, reason where available); pending Approvals show as **cancelled/not actionable** — nothing silently disappears.
  - **Failure vs classification (Product §3/Journey E, §4/S5):** Failure Classification appears **only when a Failure record exists or is explicitly created**; outcome and classification are distinct UI concepts (outcome pill vs classification chip on the Failure record). Skipped shows skip reason, never classification. Automatic Failure creation only for Failed attempts and diagnosable infra/tooling Errors; Inconclusive/Blocked never auto-create a Failure.
  - **Evidence (Product §2.5, §4/S5):** attempt rows show evidence policy (Required/Recommended/Not Required). **Evidence Completeness** (computed at result finalization) is displayed **independently from current Evidence binary availability** — an expired binary renders "Evidence unavailable (expired — retained metadata)" while the historical completeness value stands unchanged. Missing Required evidence at finalization = "Evidence incomplete" badge; result recorded, never blocked; override is permission-gated with reason.
  - **Progress metric (F-05):** "Processed X of Y · Executed A of B (S skipped)" with inspectable numerator/denominator; 0-attempt cases never counted as executed.
  - **No automatic Run-level retry (Product §2.6):** Test Attempt retry creates a new Attempt under the same Execution and Run; re-running a Workflow is a separate explicit user action creating a separate Run; Temporal/orchestration retries are never displayed as product Test Attempts. No configurable Run retry policy is exposed.
- **Sections:** header (Run state pill, pending-action kind, cancel (`run.cancel`) when non-terminal, actions) → outcome pills + progress → Test Executions grouped by Suite → selected Execution detail (attempts: active/completed/final; evidence viewer with completeness + availability; Failure records with classification) → activity timeline (actor attribution: Human/Agent/System; cancellation events) → Run context (pinned Task/Version/Environment; Cycle membership association).
- **States:** running, waiting-for-human (two kinds), retrying (new attempt in progress), completed, failed, cancelled (with pending-action cancellations), evidence-error, evidence-expired, empty-cycle, no-cases, runner/agent-unavailable, load-error, permission-restricted.
- **Acceptance:** attempt history never collapsed; no early "final" label while an Attempt is running; Completed Run never renders as Pass without a QA Decision; Failure/classification/Defect distinguishable in ≤1 click; Evidence Completeness ≠ Evidence Availability; cancelled pending actions visible.

## S6 · Test Case Library (no Figma frame yet — Specified)

- **JTBD:** Practitioner — "Maintain reusable, versioned test cases with a version-specific review lifecycle."
- **v1.1 rules (Product §4/S6/S7, §2.3):**
  - **Review state is version-specific.** List views may show a *derived* current-version status (clearly derivable), but **version history exposes each version's actual review state** (e.g., v1 Approved, v2 In Review, v3 Draft).
  - **Editing a previously approved Test Case creates a new Draft version** — the approved version stays approved and usable until the new version is itself approved.
  - `latest_approved` resolves to the **latest approved version, not the latest edited version** (Suite member resolution).
  - **Reject / Request Changes returns the submitted version to a revision/draft workflow with the reason recorded** — it is not Archive; Archive is a separate operation (Product §3/Journey C).
  - Agent-proposed cases arrive in Draft with "Proposed by <agent>" attribution; never silently approved. Approve acts on a specific immutable version (`case.approve`).
  - Case detail: objective, preconditions, data refs, steps, expected result, **Requirement Reference links (external/imported in v1)**, tags, evidence policy; version history with per-version review state and execution-count-per-version. **Requirement Coverage context note:** Test Case links alone do not prove a complete Requirement denominator — coverage is N/A unless a complete, reliable Requirement inventory exists for the scope (Product §2.3). This is explained inline where coverage is surfaced from case views.
- **States:** standard; review-pending queue; "generated cases awaiting review" badge; version-conflict on concurrent case edits.
- **Acceptance:** generated case cannot reach Approved without human action; every execution references an exact version; per-version review states visible; reject ≠ archive.

## S7 · Test Suite Library (no Figma frame yet — Specified)

- **v1.1 rules (ADR-007 final, Product §2.2, §4/S6/S7):**
  - **Immutable Test Suite versions.** Each member pins an explicit Test Case version or `latest_approved`.
  - **At Run start, all members resolve into concrete versions; the resolved membership snapshot is persisted in the Run plan.** Historical Runs continue to display their original snapshot even after the Suite changes (no snapshot-only alternative is proposed — OQ-2 resolved).
  - **Duplicate execution semantics:** if a Test Case is shared by multiple Suites executed within the same Run, the UI must not count or display it as multiple logical executions without explicit product semantics — the Run Workspace shows deduplicated logical executions with an inspectable note listing the Suite occurrences (flagged as an explicit product semantic in the resolution doc; see R-06).
- **States:** standard; version history with immutable versions; "resolved at Run start" preview (dry-run resolution showing concrete versions before Run start, in S1 intake confirmation).
- **Acceptance:** suite snapshots reproducible; historical Runs show their original snapshot; `latest_approved` never resolves to a non-approved edit.

## S8 · Defect Detail (no Figma frame yet — Specified)

- **v1.1 rules (Product §2.4, §4/S8):**
  - **Local Torveth Defect is the system of record.** Local title and description are locally authoritative.
  - **External tracker status and assignee are synchronized as read-only external metadata**, rendered in a visually distinct "External tracker" section — **never presented as the local Defect lifecycle status**; the two use separate status components.
  - **No two-way text synchronization UI.** No external text write-back interactions exist in v1 (removed).
  - Conflicts are visible and auditable (conflict list with human resolution on the local-authoritative fields).
  - Defect detail: title/description (local), local status, severity, linked Failures (many), Test Cases, Tasks, Attempts, Evidence; external mapping (external ID, URL, sync state, last sync) read-only; linked Waivers with validity/expiry.
- **Capabilities:** `defect.manage` for create/edit/link; `integration.manage` for integration configuration.
- **States:** standard; sync-conflict state; expired-waiver state; permission-denied.
- **Acceptance:** Failure ≠ Defect structurally; local vs external status never conflated; no write-back UI; conflicts auditable.

## S9 · Quality Decision Center (no Figma frame yet — Specified)

- **v1.1 rules (Product §2.1, §2.8, §4/S8/S9):**
  - Decision flow from Task/Cycle: **scope selector (exactly one Task or one Cycle)**, value (Pass/Conditional Pass/Fail/Blocked/Not Assessed), rationale (required), references. Agent recommendation is input only, labeled "Recommendation — not final".
  - **Confirm requires `qa.decide`.** Confirmed decisions are **immutable** — no edit/delete affordances.
  - **Supersession is an explicit action** requiring `qa.decide` and a **mandatory reason**; previous decisions remain visible in history; supersession does not reopen a completed Cycle or mutate its lifecycle.
  - **Reclassification-after-decision:** if a referenced Failure is reclassified after confirmation, the decision record shows a visible historical notification; the decision itself is never mutated or silently revised (append-only classification history with reason).
  - Waiver flow (from decision or defect/failure): scope, rationale, risk, linked Failure/Defect, requester, approver (`waiver.approve`, human), validity/expiry, conditions — a separate auditable entity. **Waiver chips render beside the Failure/Defect, never replacing them.** Expired waiver = neutral "expired" chip + decision-flow warning ("waiver no longer justifies exception").
- **States:** standard; expired-waiver; supersession-history view; permission-denied.
- **Acceptance:** every decision traceable with actor, timestamp, reason and supersession chain; immutability enforced in UI; reclassification events visible as notifications, not mutations.

## S10 · Reporting (no Figma frame yet — Specified)

- **JTBD:** QA Lead — "Produce a trustworthy, scoped, transparent quality report."
- **v1.1 rules (Product §4/S10):**
  - **P0 in screen scope and acceptance:** scope picker, type/sections picker, preview, **immutable snapshot with generation time + scope banner**.
  - **P1 (moved):** PDF/HTML/MD export and CSV for tables — removed from P0 acceptance criteria.
  - Types: Executive Summary, Detailed QA, Coverage & Traceability, Defect & Failure, Run & Cycle Comparison.
  - **Requirement Coverage (Product §2.3):** computed **only if a complete and reliable Requirement inventory exists for the selected scope** (external/imported references); otherwise **N/A** with explicit inline explanation ("Requirement inventory incomplete for this scope — coverage cannot be calculated from Test Case links alone").
  - **Evidence Completeness (Product §2.5):** reflects completeness **at the time the result was finalized**; later binary expiry never retroactively downgrades it; current Evidence availability/expiry is a separate display element.
  - **Defect Yield counts unique confirmed Defects only**; `Error` separated from product Fail in every series; N/A ≠ zero everywhere.
  - Every metric block: value + inspect panel (numerator, denominator, scope, window, exclusions, N/A flag).
- **States:** standard; insufficient-data (N/A) section state; permission-denied. Export states are P1.
- **Acceptance:** any number traceable to formula + scope in ≤1 click; snapshot timestamp visible; no N/A-as-zero; Requirement Coverage N/A rules explicit; Evidence Completeness vs Availability separated.

## Run & Cycle comparison view (part of S10)

Side-by-side metrics for selected Cycles/Runs with same-metric inspect; flaky-test flag rendered from its defined formula with definition popover — no raw confidence numbers.
