# Architecture Decision Records — Backend Domain Architecture
**Status:** v1.2.1, 2026-12-29 — Final Product Corrections applied; awaiting Product implementation-readiness approval

## ADR-001: Keep the existing Go/PostgreSQL/Temporal stack
**Decision:** Extend the existing control plane (Go 1.25, pgx, Temporal, HTTP/SSE, mTLS runner gateway) with new tables and endpoints. No rewrite, no new stack component.
**Rationale (Brief §1, §10):** Every documented requirement is satisfiable with the current stack: durable history via PostgreSQL with immutability triggers (`versions`, `runs`, `audit` prove the pattern in `migrations/002/003`), orchestration via Temporal with an existing reconcile loop (`internal/control/reconcile.go`), idempotency via request keys + UNIQUE constraints, authN/authZ via `principals`/`members`. No repository evidence indicates a capability gap requiring replacement.
**Status:** Unchanged from v1.0. **Consequences:** New entities inherit existing conventions; migrations remain forward-only.

## ADR-002: Product records live in PostgreSQL; Temporal is orchestration-only
**Decision:** Test Executions, Attempts, Failures, Classifications, Decisions, Waivers, Evidence references are persisted in control-plane PostgreSQL tables, written transactionally with the facts they record. Temporal history is never the system of record for a product entity.
**Rationale:** Brief §5/§10; restart-queryability (§7) and duplicate-delivery safety require relational constraints.
**Status:** Unchanged. **Consequences:** Intentional duplication between Temporal events and product tables; reconcile loop already reconciles projection vs Temporal.

## ADR-003: Run–Cycle membership is an append-only assignment-event model; `runs` stays immutable
**Decision:** No `runs.test_cycle` column (v1.0's design was contradictory — Review §4.1). Membership lives in `run_cycle_assignments` with exactly two event kinds (`assigned`, `revoked`), fully append-only — **no mutable `revoked` flag** (Review PD-RC-8). **Every `revoked` event references the exact `assigned` event it revokes** (`revoked_assignment` self-FK, Review v1.2 §4). Current cycle = the `test_cycle` of the run's latest `assigned` event not referenced by any revocation — deterministic and queryable via view. Per-run advisory locking serializes concurrent membership operations; reassignment is one atomic `revoked`+`assigned` transaction. Assignment at creation is an event in the run-start transaction; terminal Runs are assignable; completed/cancelled Cycles neither receive nor lose membership (both legs of reassignment require open cycles) (PD-RC-1…8, Review v1.2 §4).
**Rationale:** Domain Model 4.5 requires post-creation assignment; loosening the `runs` trigger would weaken the strongest immutability guarantee in the codebase. A mutable flag on an append-only record is self-contradictory.
**Status:** Revised (v1.0 had a `revoked` flag; corrected).
**Consequences:** Current-cycle is a derived view; assignment history is auditable for free.

## ADR-004: Evidence bytes reuse the proven 512 KiB part pattern in v1, with policy-or-infinity retention
**Decision:** Evidence bytes are stored in a dedicated `evidence_parts` table (512 KiB parts) following the proven `step_output_parts` pattern (`migrations/014_step_outputs.sql`); single-blob evidence ≤512 KiB may alternatively wrap an existing artifact. Evidence **never inherits the generic 7-day TTL**: binary expiry comes from the configured Workspace/Project evidence-retention policy, or `'infinity'` when no policy exists (PD-EV-2/3). Metadata and audit remain queryable after binary expiry (PD-EV-4). Upload is a digest-verified, chunk-resumable protocol (PD-EV-5) with chunks fixed at 512 KiB and a 64 MiB cap (PD-EV-6, ADR-016). Scope set includes `manual_activity` (PD-EV-7); precision enforced by a Go resolver, not SQL CHECKs (PD-EV-8). **Unconfigured retention behavior is settled (no automatic 7-day expiry); the remaining Product decision concerns configured policy values, administrative controls and legal-deletion requirements only (Review v1.2 §5).**
**Rationale:** The repository proves exactly one byte pattern (512 KiB parts, provenance survives expiry); unconfigured means "no expiry" rather than silent loss.
**Status:** Revised (v1.1 inherited the 7-day TTL and claimed unsupported chunk sizes; corrected). **Consequences:** v1 size caps; migration path to a dedicated object store is additive.

## ADR-005: Capability grants replace the three-role equivalence
**Decision:** Product capabilities are evaluated from a `member_grants` table with a fixed capability set and a default capability matrix per product role (Workspace Owner, Workspace Admin, Workflow Builder, QA Operator, QA Reviewer, Stakeholder/Viewer). The existing `members.role` (owner/editor/viewer/removed) remains as a storage/compatibility layer but does not silently collapse distinct product capabilities. Every capability has one consistent default and one administration rule: only Workspace Owner/Admin may grant/revoke. No generic policy engine. **The capability IDs are the canonical registry in `backend-domain-design.md` §12 (Product correction P0-4): `qa.decide` (QA Decision confirmation — absorbs the v1.2 `decision.confirm` id), `failure.classify` (human confirm/reclassify — `failure.propose` remains a separate agent-only capability), `evidence.override` (no longer an ad-hoc `case.approve` reuse); the same IDs are the API enforcement identifiers and the UX identifiers.**
**Rationale:** Review §F found the v1.0 three-role equivalence collapsed distinct product roles and contained contradictory defaults (`defect.manage` owner-only in one document, editor+ in another). Defaults now: `defect.manage` = QA Operator+/Workflow Builder+; `defect.confirm` = QA Reviewer+; consistent everywhere — and backend/UX identifier drift (`qa.decide` vs `decision.confirm`, `failure.classify` vs `failure.confirm`) is reconciled through the single registry, without merging semantically distinct actions.
**Status:** Revised (replaces v1.0's flag list on roles; registry added in the Final Product Corrections round).
**Consequences:** Migration seeds grants from existing roles (owner→all; editor→Builder+Operator bundles; viewer→none); approval-type grants never seeded from editor.

## ADR-006: Agent QA Decision recommendations are structurally separate immutable drafts
**Decision:** Agent recommendations create immutable `qa_decision_drafts` rows (agent-attributed). Final `qa_decisions` are fully immutable, human-confirmed only (`decided_by` mandatory), carry **no** `recommended_by` field — attribution is reachable via `qa_decisions.draft` (PD-QD-1…4). No `policy_snapshot` and no Product Policy entity (PD-QD-5).
**Rationale:** Domain Model 5.11/6.8 — no agent may record a final QA Decision. Structural separation makes the invariant unrepresentable-in-error.
**Status:** Revised (v1.0 had `recommended_by` on the decision row).
**Consequences:** Two tables; accepting a recommendation links the draft; both retained forever.

## ADR-007: Test Suite versioning = immutable suite versions + run-start membership resolution snapshot — **ratified product decision**
**Decision:** Suites publish immutable versions whose members are pinned to a case version or carry `latest_approved`; at Run start every member resolves to a concrete version (deterministic `latest_approved` = latest **approved** version, not latest number) and the resolved snapshot is persisted in the Run plan. Later edits never change historical Run contents.
**Status:** **Ratified by Product (Review §2 "Test Case and Test Suite versioning", PD-TV-1…6)** — no longer an open proposal. **Consequences:** Version resolution and snapshot reproducibility get dedicated tests (implementation plan Phase 2).

## ADR-013: Version content is immutable; review state is an append-only event stream (Review v1.2 §1)
**Decision:** `test_case_versions`/`test_suite_versions` store identity + content only, trigger-frozen from creation. Review actions (`submit_review`, `approve`, `reject`, `deprecate`, `archive`) are separate append-only events (`case_review_events`/`suite_review_events`) referencing a concrete `(asset, version)`. Effective status is derived (action of the highest-seq event; default `draft`); `latest_approved` = `max(version)` whose effective status is `approved`. Rejection appends an event — content and prior approval history are never rewritten. Further editing creates a new draft `version+1`; earlier approved versions remain approved and usable.
**Rationale (Review v1.2 §1):** the v1.1 model stored mutable `status`/reviewer columns on an "immutable" version row — self-contradictory. Event-sourced review preserves both immutability and independently auditable review actions with a deterministic derivation.
**Consequences:** One derivation function shared by API/resolution/metrics; review transactions lock the version row and validate transitions (ADR-008 matrix); racing review actions get 409.

## ADR-008: Shared server-side transition validators
**Decision:** All state machines (Task with exact matrix incl. explicit reopen and on-hold resume, Cycle, Case/Suite versions, Attempt lifecycle, Defect, Waiver) are enforced by one table-driven Go validator package, unit-tested; no ad-hoc status writes in handlers. No undefined `previous` transition — On Hold stores `resumed_status` (PD-TL-4/5).
**Status:** Revised (Task matrix now exact; v1.0's `previous` placeholder removed).
**Consequences:** One new internal package; endpoints map validator rejections to 422.

## ADR-009: Attempt lifecycle separated from outcome; deterministic final-outcome projection
**Decision:** Attempts carry `status` (queued/running/completed/cancelled) independent of `outcome`; outcome is required exactly when completed (DB CHECK). Terminal attempts are trigger-frozen; in-progress attempts allow only a whitelisted column set. Test Execution finality follows the explicit model of ADR-015 (superseding this ADR's original `latest_completed_attempt_wins` phrasing): `lifecycle` plus `final_outcome` set only when no attempt remains active, with `latest_completed_attempt/outcome` and `latest_active_attempt` exposed separately.
**Rationale:** Review §B — v1.0 conflated an immutable attempt with the absence of an in-progress lifecycle.
**Status:** New in v1.1. **Consequences:** Attempt-completion transaction recomputes the projection; table-driven tests.

## ADR-010: QA Decision supersession is an append-only event, not a column mutation
**Decision:** Supersession is recorded in `qa_decision_supersessions(superseding, superseded)`; decision rows are frozen from creation by the `reject_change` trigger. The current decision per scope is derived (latest `decided_at` not present in `superseded`).
**Rationale:** Review §4.3 — v1.0's `superseded_by` update violated its own immutability claim.
**Status:** New in v1.1. **Consequences:** History queries join one event table; no decision row ever changes.

## ADR-011: Agent Teams are a Workspace-scoped registry with immutable versioned compositions pinned at publish
**Decision:** `agent_teams`/`agent_team_versions` are workspace-scoped (matching the evidenced registry convention of `agents` — `migrations/013_agents.sql`, `components` — `002_registry.sql`, and `workflow_templates` — `015_workflow_templates.sql`). Editing membership creates an immutable `version+1` snapshot. Publishing a workflow pins resolved team versions into `versions.team_pins` (the `agent_pins` pattern). A published workflow never silently acquires a different composition (PD-AT-3/4). Effective authority = intersection of team snapshot authority, workflow configuration, and workspace grants (PD-AT-5).
**Status:** New in v1.1 (resolves Review §4.8 schema/path inconsistency; endpoints are `W/agent-teams/...`).
**Consequences:** Team APIs are workspace-level; run plans surface pinned team snapshots.

## ADR-012: No automatic Run-level retry in v1
**Decision:** The proposed automatic child-Run retry behavior and `runs.retry_policy` column are removed (PD-RS-3/4). Temporal activity retries remain technical and are never reported as Test Attempts (PD-RS-5). A full Workflow rerun is a separate Run via the normal start endpoint (PD-RS-2). Run-level timeout remains, with documented precedence: Run override > workflow default > system default (PD-RS-6).
**Status:** New in v1.1 (removes v1.0 behavior that was never approved).
**Consequences:** Simpler run table; reruns are explicit and audited like any run start.

## ADR-014: Failed outcome never assumes Product Failure (Review v1.2 §3)
**Decision:** A completed `failed` attempt may auto-create a Failure, but its initial classification is **`inconclusive`** with `confirmed=false` — never `product_failure`. Classification (the interpretation of an observation) is resolved only by agent proposal + authorized human confirmation, using the existing six-value vocabulary; **no new classification value is introduced** (the metric and product implications of any addition would need explicit documentation). Outcome and Classification remain separate types; outcome-based metrics (Pass Rate, Retry Recovery, Flakiness) count outcomes, so the initial unclassified state affects no metric numerator/denominator.
**Rationale:** A Failed outcome does not prove a Product Failure — it could equally be test definition, data, environment or tooling. v1.1's auto-`product_failure` candidate pre-judged the classification.
**Consequences:** Failure analysis flows start unclassified; `failures.classification` mirrors the latest confirmed entry only.

## ADR-015: Explicit Test Execution finality replaces the plain latest-completed projection (Review v1.2 §2)
**Decision:** Executions carry `lifecycle` (`in_progress` | `finalized`) plus `final_outcome`/`final_attempt`/`finalized_at`, set exactly when no attempt remains `queued`/`running`: `final_outcome` = outcome of the highest-`attempt_no` **completed** attempt; **cancelled attempts are skipped**. While any attempt is queued/running, `final_outcome` is NULL and the prior completed outcome is exposed only as `latest_completed_attempt`/`latest_completed_outcome`; `latest_active_attempt` is exposed separately. A new retry re-opens a finalized execution to `in_progress` (prior finalization preserved in attempt history + audit). API responses always carry `lifecycle`, `final_outcome`, latest-completed and latest-active fields explicitly — Frontend never infers finality from attempt ordering.
**All-cancelled executions are an OPEN Product decision (PD-FC-1, Product correction P0-3), not part of this ADR's ratified content:** whether an execution whose every attempt was cancelled (none completed) finalizes as `'inconclusive'` (backend recommendation), finalizes without an outcome, or stays `in_progress` is **not ratified**. The working assumption in the finality rule is marked as such; **no schema CHECK and no test freezes this branch** until Product decides (decision note with alternatives: domain design §5 PD-FC-1).
**Rationale:** The v1.1 `latest_completed_attempt_wins` projection could let a previous outcome appear final while a retry was running. Cancellation is not an observed test result and must not be silently treated as one.
**Consequences:** Attempt-transition transactions re-derive finality atomically; table-driven tests cover in-progress, finalized and cancelled-later-attempt cases; the all-cancelled case is tested only after PD-FC-1 is ratified.

## ADR-016: Evidence chunks fixed at the existing 512 KiB part limit (Review v1.2 §5)
**Decision:** Client-facing upload chunks are exactly 512 KiB (524288 bytes) — the existing artifact pipeline's hard part limit (`internal/control/artifacts.go:19` rejects larger; `migrations/008_evidence.sql` `CHECK(octet_length(content) BETWEEN 1 AND 524288)`, single-blob artifacts only — verified @ `e7f7846`). Larger evidence uses a dedicated `evidence_parts` table following the proven `step_output_parts` pattern (`migrations/014_step_outputs.sql`, `internal/control/stepoutputs.go:23`). The 64 MiB total cap is enforced server-side at initialization (`size_bytes` check → 413) and structurally (≤128 parts). No gateway subdivision adapter is claimed. **Unconfigured retention is settled: no automatic 7-day expiry**; the remaining decision concerns configured policy values, administrative controls and legal-deletion requirements only.
**Rationale:** v1.1 claimed 256 KiB–4 MiB chunks with no evidence the pipeline supports them; the repository proves only 512 KiB parts, with multi-part precedent in step outputs.
**Consequences:** Simple, honest protocol; parts reuse a proven pattern; per-part byte checks mirror existing CHECKs.
