# States and interactions

Behavior source: canonical `76:6`, `76:12`, `76:18`, `76:24` (interaction state strips), `76:26` (journey branches), `76:30` (state matrix), `76:33` (acceptance checks), plus wireframe `62:298` (execution state taxonomy). This file is the implementation contract until real visual state designs exist.

## State matrix (`76:30`)

Every surface must support these states. "Empty", "failed" and "unknown" are distinct and must never share the same label.

| Surface | Loading | Empty | Error / exception | Ready |
|---|---|---|---|---|
| **Projects** | Loading project cards | No projects. Offer Create project. | Could not load projects. Retry the request. | Project cards and recent runs. |
| **Components** | Loading QA components | No components available. | Could not load components. Retry; explain unavailable items. | Component cards with configuration actions. |
| **Flow builder** | Loading the draft canvas | No nodes. Offer Add first node. | Invalid draft: list actionable issues. Load failure: retry without losing edits. | Draft canvas with validation and version status. |
| **Results** | Loading result rows | No results yet. Show run status. | Could not load results. Retry without starting a new run. | Test outcomes and available evidence. |
| **Approval** | Submitting decision | No decision required. | Could not submit. Keep the reason, reconcile uncertain writes and allow safe retry. | Decision recorded with reason and actor. |
| **Run detail** | Loading current run status | No events yet. | Outcome unknown: show available detail, refresh status and do not auto-replay. | Current run state and event timeline. |

**Matrix defaults (verbatim):**

- "Use text labels with color. Keep focus visible and retain input after recoverable errors."
- "Announce loading and completion. Empty, failed and unknown are distinct states."

## Interaction state strips — exact copy

Each of the four canonical flows has a 5-column strip (`76:6`, `76:12`, `76:18`, `76:24`) marked "INTERACTION STATES / SPECIFICATION · outside viewport". Implement these behaviors; the strips show copy only, not visual components.

### 1. Create project (`76:6`)

| State | Heading (15/700) | Guidance (13/400) |
|---|---|---|
| 01 · VALIDATION | `Project name is required.` | `Enter a project name.` |
| 02 · LOADING | `Creating project…` | `Disable Create; announce progress.` |
| 03 · SUCCESS | `Project created` | `Show Checkout regression in Projects.` |
| 04 · ERROR | `Could not create project` | `Retain name and description; retry.` |
| 05 · CANCEL / CLOSE | `Cancel` | `Dismiss and restore focus to New project.` |

Required behavior:
- Validate project name before submit; show message tied to the field and focus it.
- Disable `Create` while pending; do not allow duplicate submits; announce progress.
- On success close dialog and show the created project in the Projects list; announce/confirm.
- On failure keep name and description intact; show error with retry; map backend `{error, request_id}`; surface request ID for support without leaking sensitive content.
- Cancel/close/Escape dismisses without creating and restores focus to the `New project` trigger. If fields are dirty, decide whether to confirm discard (design does not specify; default: dismiss as stated in strip unless product wants confirmation).

### 2. Create workflow (`76:12`)

| State | Heading | Guidance |
|---|---|---|
| 01 · VALIDATION | `Workflow name and project are required.` | `Enter a workflow name or choose a project.` |
| 02 · LOADING | `Creating workflow…` | `Disable Create; prevent a second draft.` |
| 03 · SUCCESS | `Draft created` | `Open Release gate in the flow builder.` |
| 04 · ERROR | `Could not create workflow` | `Retain the name and selected project; retry.` |
| 05 · CANCEL / CLOSE | `Cancel` | `Dismiss without creating a draft.` |

Required behavior:
- Validate both name and project selection before submit; show both issues and focus first invalid field.
- While pending disable Create and prevent duplicate draft creation (double-click/Enter race must not create two drafts; backend has no idempotency key for draft creation, so guard client-side and handle any duplicate on refresh).
- On success open the created workflow in the flow builder (`/workflows/:id` intent) and announce.
- On failure retain name + selected project; allow retry.
- Cancel closes without creating a draft; restore focus to `New workflow`.

### 3. Node settings (`76:18`)

| State | Heading | Guidance |
|---|---|---|
| 01 · VALIDATION | `Node name, suite, environment and timeout are required.` | `Select a suite before publishing; timeout must be a positive integer.` |
| 02 · LOADING | `Applying settings…` | `Keep edits visible; prevent duplicate Apply.` |
| 03 · SUCCESS | `Settings applied` | `Update the draft node; revalidate before publish.` |
| 04 · ERROR | `Could not apply settings` | `Keep local edits and expose Retry.` |
| 05 · CANCEL / CLOSE | `Discard` | `Restore saved settings; confirm if dirty.` |

Required behavior:
- Validate required Node name, Test suite, Environment and Timeout; timeout must be a positive integer. Error state appears even though the prototype shows only a success `Ready to validate` pill.
- Applying settings disables Apply and keeps edits visible; prevent duplicate writes. Success updates the draft node and marks validation stale/revalidate before publish (publish must stay blocked until valid).
- Failure retains local edits and exposes Retry. If the write outcome is uncertain (network/lost response), re-read the draft (`revision`) before retrying; do not blindly overwrite.
- Discard restores last saved settings; if the form is dirty, require confirmation before discarding. Closing/restoring focus returns to the originating node.
- Backend `PUT /workflows/{draft}` needs full `{name, graph, revision}`; if the draft changed elsewhere (revision conflict), retain edits and explain conflict; do not clobber silently.

### 4. Test evidence (`76:24`)

| State | Heading | Guidance |
|---|---|---|
| 01 · VALIDATION | `Evidence source is required for Open evidence.` | `If missing or restricted, show the reason and disable Open evidence.` |
| 02 · LOADING | `Loading evidence…` | `Keep assertion context visible; mark drawer busy.` |
| 03 · SUCCESS | `Evidence loaded` | `Show expected, actual, timestamp and source.` |
| 04 · ERROR | `Could not load evidence` | `Retry evidence only; do not start a new run.` |
| 05 · CANCEL / CLOSE | `Close` | `Restore focus to the originating result row.` |

Required behavior:
- If evidence source is missing or access restricted, explain why and disable `Open evidence`; never show an empty broken viewer or pretend data loaded.
- While evidence is loading, keep assertion context visible and mark the drawer busy (`aria-busy`), with status announcement.
- On success show expected, actual, timestamp and source reference; use one consistent comparison copy pattern across desktop and mobile (desktop/mobile frames currently differ; normalize before coding).
- Error retries evidence only; **must not start a new run**. Preserve test name/status; expose Retry/close.
- Close restores focus to the result row that opened the drawer. Drawer/sheet must be keyboard-contained and dismissible while keeping context.

## Journey branches and required rules (`76:26`)

### Invalid draft
`Validate → highlight issues → edit affected node → validate again. Publish stays blocked.`

- Validation issues must list actionable items and focus/highlight the affected node on activation. Publish disabled/blocked until draft is valid and requirements are met.
- Revalidation after node edits clears resolved issues; keep user context/scroll position.

### Waiting approval
`Pause for a designated approver. Reason required. Approve continues; Reject stops. Record either decision before review.`

- UI must **require a reason** even though the backend decision body currently lacks it — contract conflict to resolve.
- Approve continues the run; Reject stops it. Record decision before showing review/results.
- Only designated approvers see decision controls; everyone else sees waiting status. Backend permission model (`editor`/`owner` may decide; `viewer` read-only) must be confirmed vs "approver" concept.

### Failure
`Retry a failed read without starting a run. Distinguish a failed assertion from a runner or environment error.`

- A results/evidence read failure offers Retry for the read only. It must **never** create/start a run.
- Use distinct labels/copy for failed assertion vs environment/runner error vs skipped vs unknown; see wireframe `62:298`.

### Unknown outcome
`Inspect run details and available evidence. Never treat unknown as failed or replay automatically.`

- Unknown is its own state label; show available detail/evidence and refresh status; no automatic replay and no auto-start of a new run.

## Execution state taxonomy (wireframe `62:298`)

Run status and test outcome are **separate fields**. Render the matching label + explanation; text labels always accompany color.

| Label | Meaning (wireframe) | Required action / note |
|---|---|---|
| Passed | All assertions met | No action |
| Test failed | Expected value did not match | Show expected/actual/evidence; allow review |
| Environment error | Runner could not complete execution | Offer retry when permitted (not by starting a new run from a read error; know backend rules) |
| Unknown | Outcome could not be determined | Show outcome unknown + available evidence; no automatic replay |
| Waiting approval | A decision is required | Link to decision/approval surface when permitted |
| Skipped | Test intentionally omitted | Show reason/explanation; not the same as passed/failed |
| Running / Succeeded (legacy run labels) | Run lifecycle states (`6:1419` Running, `6:2701` Succeeded) | Run status distinct from test outcome |

**Contract gap:** OpenAPI does not define run status or test outcome enums or response schemas. Confirm actual status strings before coding; do not hardcode design labels as API values. See `api-reconciliation.md`.

## Async interaction rules (from `76:33`)

- Every async action has loading, success and failure feedback.
- Preserve user input after recoverable errors.
- Prevent duplicate submits while pending.
- Verify keyboard focus and announcements.
- Reconcile uncertain writes: after a timeout/lost response, inspect the resource state before retrying. For run start, use idempotency keys; for approvals, inspect the gate state; for draft updates, compare `revision`.
- Suggested telemetry context: entity IDs, version, request ID only; **never** send evidence payloads (test contents, response bodies/screenshots) as telemetry.
- Deduplicate by request/intent; show `request_id` from error payloads/headers for support.

## Focus, keyboard and accessibility behavior

| Moment | Required focus / announcement |
|---|---|
| Open dialog/sheet/drawer | Move focus into it (first meaningful title/field or close control); trap Tab inside modal surface; `aria-modal`/dialog semantics |
| Validate create form | Focus first invalid field; error text associated (`aria-describedby`), summary announced |
| Start async action | Disable busy action, set `aria-busy`, announce progress message via live region |
| Action success | Announce confirmation; for dialog success close and restore focus to trigger or move to created item as appropriate |
| Action error | Announce error (alert), keep inputs/edits, place focus on error summary/first error or next to field |
| Cancel/close dialog | Restore focus to `New project` / `New workflow` trigger (per state strips) |
| Close evidence drawer | Restore focus to originating result row (per state strip) |
| Discard inspector | Restore saved settings; confirm if dirty; return focus to originating node/panel trigger |
| Invalid draft validation | Move focus to first affected node/issue; list actionable issues; publish stays blocked |
| Loading/status changes | Announce loading and completion; do not steal focus merely because data refreshed |
| Evidence restricted | Disable `Open evidence`, explain reason in text, ensure reason is accessible (not tooltip-only) |

- Visible focus ring is **not drawn in Figma**; add it (see `DESIGN.md` Accessibility / tokens `focus-ring`). Use 2px `#254337` on light, 2px `#a8c9a3` on dark surfaces, 2px offset.
- Ensure touch targets ≥44×44px; measured mobile buttons are 41px high — increase hit area without changing visual size if needed.
- Do not rely on color alone; status pills always include text. Announce async state changes with appropriate live-region politeness.
- Keyboard completeness: all cards/result rows selectable via keyboard; menus/dropdowns operable; Escape closes dialogs/sheets where cancellation is allowed; results can be filtered/read without pointer (no such controls designed yet).
- Reduced motion: honor `prefers-reduced-motion: reduce` with the static equivalents in `DESIGN.md` "Motion" (approved M5); the legacy `Reduce motion` toggle (`6:1419`) is only a legacy idea.
- Avoid 11–12px essential text; overline labels are visual metadata, keep accessible names/helper text at ≥13–14px.

## Client-side state model recommendations

- Track `loading | empty | error | ready` explicitly per async surface; plus `submitting` and `uncertain` flags for write actions. Do not infer error from empty list length.
- Keep form state local; on failure preserve; on success reset only after close/navigate.
- For create project/workflow: optimistic UI only after server success or clearly marked pending state; do not fabricate server IDs. Handle API error `{error, request_id}`.
- For run detail: poll/refresh latest projection and events sequence order (transport TBD); keep last known data visible during refresh; unknown is a distinct terminal/held state.
- For evidence drawer: track `sourceMissing/restricted`, `loading`, `loaded`, `error` distinctly; disable Open evidence until a valid source exists; Retry targets evidence fetch only.
- Approval: store reason text independently; disable buttons while submitting; on uncertain result re-fetch run/gate to reconcile before allowing retry; never duplicate decision (server uses stable update ID per docs, but UI must still guard and reconcile).

## Acceptance checks (from `76:33`)

- Invalid issues focus their node; a valid draft can publish; runs pin the published version. Approve continues; reject stops.
- Every async action has loading, success and failure feedback. Preserve input, prevent duplicate submits, verify keyboard focus and announcements.
- Verify 1440, 768 and 390px layouts. Results retry does not start a run. Report matches the current run/version; unknown stays distinct.
- Add tests for: double-submit prevention on create/apply/approval; input retention on failure; focus restoration on dialog/drawer close; results read retry leaves run count unchanged; unknown ≠ failed rendering; evidence restricted disables Open evidence with reason; no evidence payloads in telemetry.
