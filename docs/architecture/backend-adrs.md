# Architecture Decision Records — Backend Domain Architecture
**Status:** v1.1, 2026-12-29 — revised per Product review; pending second Product review

## ADR-001: Keep the existing Go/PostgreSQL/Temporal stack
**Decision:** Extend the existing control plane (Go 1.25, pgx, Temporal, HTTP/SSE, mTLS runner gateway) with new tables and endpoints. No rewrite, no new stack component.
**Rationale (Brief §1, §10):** Every documented requirement is satisfiable with the current stack: durable history via PostgreSQL with immutability triggers (`versions`, `runs`, `audit` prove the pattern in `migrations/002/003`), orchestration via Temporal with an existing reconcile loop (`internal/control/reconcile.go`), idempotency via request keys + UNIQUE constraints, authN/authZ via `principals`/`members`. No repository evidence indicates a capability gap requiring replacement.
**Status:** Unchanged from v1.0. **Consequences:** New entities inherit existing conventions; migrations remain forward-only.

## ADR-002: Product records live in PostgreSQL; Temporal is orchestration-only
**Decision:** Test Executions, Attempts, Failures, Classifications, Decisions, Waivers, Evidence references are persisted in control-plane PostgreSQL tables, written transactionally with the facts they record. Temporal history is never the system of record for a product entity.
**Rationale:** Brief §5/§10; restart-queryability (§7) and duplicate-delivery safety require relational constraints.
**Status:** Unchanged. **Consequences:** Intentional duplication between Temporal events and product tables; reconcile loop already reconciles projection vs Temporal.

## ADR-003: Run–Cycle membership is an append-only assignment-event model; `runs` stays immutable
**Decision:** No `runs.test_cycle` column (v1.0's design was contradictory — Review §4.1). Membership lives in `run_cycle_assignments` with exactly two event kinds (`assigned`, `revoked`), fully append-only — **no mutable `revoked` flag** (Review PD-RC-8). Current cycle = the `test_cycle` of the highest-`seq` event iff it is `assigned`. Assignment at creation is an event in the run-start transaction; reassignment is `revoked`+`assigned` in one transaction with history preserved; terminal Runs are assignable; completed/cancelled Cycles are not (PD-RC-1…8).
**Rationale:** Domain Model 4.5 requires post-creation assignment; loosening the `runs` trigger would weaken the strongest immutability guarantee in the codebase. A mutable flag on an append-only record is self-contradictory.
**Status:** Revised (v1.0 had a `revoked` flag; corrected).
**Consequences:** Current-cycle is a derived view; assignment history is auditable for free.

## ADR-004: Evidence bytes reuse the bounded artifact store in v1, with policy-or-infinity retention
**Decision:** v1 Evidence stores bytes through the existing `artifacts`/`artifact_objects` pipeline (512 KiB parts, digest dedup, expiry-with-metadata-retention) but **never inherits the generic 7-day TTL**: the evidence insert sets the backing artifact's expiry from the configured Workspace/Project evidence-retention policy, or `'infinity'` when no policy exists (PD-EV-2/3). Metadata and audit remain queryable after binary expiry (PD-EV-4). Upload uses a digest-verified, chunk-resumable protocol (PD-EV-5) with v1 limits: 64 MiB max, defined media whitelist (PD-EV-6). Scope set includes `manual_activity` (PD-EV-7); precision enforced by a Go resolver, not SQL CHECKs (PD-EV-8).
**Rationale:** The artifact store already provides the byte-level mechanics; retention policy defaults are an open Product decision only for *default values*, which is why unconfigured means "no expiry" rather than silent loss.
**Status:** Revised (v1.0 let evidence inherit the 7-day TTL). **Consequences:** v1 size caps; migration path to a dedicated object store is additive.

## ADR-005: Capability grants replace the three-role equivalence
**Decision:** Product capabilities are evaluated from a `member_grants` table with a fixed capability set and a default capability matrix per product role (Workspace Owner, Workspace Admin, Workflow Builder, QA Operator, QA Reviewer, Stakeholder/Viewer). The existing `members.role` (owner/editor/viewer/removed) remains as a storage/compatibility layer but does not silently collapse distinct product capabilities. Every capability has one consistent default and one administration rule: only Workspace Owner/Admin may grant/revoke. No generic policy engine.
**Rationale:** Review §F found the v1.0 three-role equivalence collapsed distinct product roles and contained contradictory defaults (`defect.manage` owner-only in one document, editor+ in another). Defaults now: `defect.manage` = QA Operator+/Workflow Builder+; `defect.confirm` = QA Reviewer+; consistent everywhere.
**Status:** Revised (replaces v1.0's flag list on roles).
**Consequences:** Migration seeds grants from existing roles (owner→all; editor→Builder+Operator bundles; viewer→none); approval-type grants never seeded from editor.

## ADR-006: Agent QA Decision recommendations are structurally separate immutable drafts
**Decision:** Agent recommendations create immutable `qa_decision_drafts` rows (agent-attributed). Final `qa_decisions` are fully immutable, human-confirmed only (`decided_by` mandatory), carry **no** `recommended_by` field — attribution is reachable via `qa_decisions.draft` (PD-QD-1…4). No `policy_snapshot` and no Product Policy entity (PD-QD-5).
**Rationale:** Domain Model 5.11/6.8 — no agent may record a final QA Decision. Structural separation makes the invariant unrepresentable-in-error.
**Status:** Revised (v1.0 had `recommended_by` on the decision row).
**Consequences:** Two tables; accepting a recommendation links the draft; both retained forever.

## ADR-007: Test Suite versioning = immutable suite versions + run-start membership resolution snapshot — **ratified product decision**
**Decision:** Suites publish immutable versions whose members are pinned to a case version or carry `latest_approved`; at Run start every member resolves to a concrete version (deterministic `latest_approved` = latest **approved** version, not latest number) and the resolved snapshot is persisted in the Run plan. Later edits never change historical Run contents. Approval belongs to a specific immutable version for both cases and suites; editing an approved version creates a new draft version while the approved one remains approved and usable.
**Status:** **Ratified by Product (Review §2 "Test Case and Test Suite versioning", PD-TV-1…6)** — no longer an open proposal. **Consequences:** Version resolution and snapshot reproducibility get dedicated tests (implementation plan Phase 2).

## ADR-008: Shared server-side transition validators
**Decision:** All state machines (Task with exact matrix incl. explicit reopen and on-hold resume, Cycle, Case/Suite versions, Attempt lifecycle, Defect, Waiver) are enforced by one table-driven Go validator package, unit-tested; no ad-hoc status writes in handlers. No undefined `previous` transition — On Hold stores `resumed_status` (PD-TL-4/5).
**Status:** Revised (Task matrix now exact; v1.0's `previous` placeholder removed).
**Consequences:** One new internal package; endpoints map validator rejections to 422.

## ADR-009: Attempt lifecycle separated from outcome; deterministic final-outcome projection
**Decision:** Attempts carry `status` (queued/running/completed/cancelled) independent of `outcome`; outcome is required exactly when completed (DB CHECK). Terminal attempts are trigger-frozen; in-progress attempts allow only a whitelisted column set. Test Execution `final_outcome` is the deterministic `latest_completed_attempt_wins` projection, always exposed with its derivation and with `latest_active_attempt` shown separately.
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
