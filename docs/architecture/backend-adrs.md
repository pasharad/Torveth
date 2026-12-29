# Architecture Decision Records — Backend Domain Architecture
**Status:** **v1.2.2**, 2026-12-29 — Remediation & Cross-Document Consistency applied; awaiting Product implementation-readiness approval (**not approved for implementation**)

## ADR-001: Keep the existing Go/PostgreSQL/Temporal stack
**Decision:** Extend the existing control plane (Go 1.25, pgx, Temporal, HTTP/SSE, mTLS runner gateway) with new tables and endpoints. No rewrite, no new stack component.
**Rationale (Brief §1, §10):** Every documented requirement is satisfiable with the current stack: durable history via PostgreSQL with immutability triggers (`versions`, `runs`, `audit` **[Verified]** in `migrations/002/003`), orchestration via Temporal with an existing reconcile loop, idempotency via request keys + UNIQUE constraints, authN/authZ via `principals`/`members`.
**Status:** Unchanged from v1.0. **Consequences:** New entities inherit existing conventions; migrations remain forward-only.

## ADR-002: Product records live in PostgreSQL; Temporal is orchestration-only
**Decision:** Test Executions, Attempts, Failures, Classifications, Decisions, Waivers, Evidence references are persisted in control-plane PostgreSQL tables, written transactionally with the facts they record. Temporal history is never the system of record for a product entity; Temporal start/callback failures are reconciled from committed rows (API Contracts §0, Domain Design §5.2).
**Status:** Unchanged. **Consequences:** Intentional duplication between Temporal events and product tables; reconcile loop aligns projections.

## ADR-003: Run–Cycle membership is an append-only assignment-event model; `runs` stays immutable
**Decision:** No `runs.test_cycle` column. Membership lives in `run_cycle_assignments` with exactly two event kinds (`assigned`, `revoked`), fully append-only. Every `revoked` event references the exact `assigned` event it revokes (`revoked_assignment`, composite self-FK including `test_cycle`). Current cycle = the unique unrevoked `assigned` event (view `run_current_cycle`). Terminal Runs are assignable; completed/cancelled Cycles neither receive nor lose membership (both legs of a reassignment require open cycles) (PD-RC-1…8).
**v1.2.2 correction:** the per-Run advisory lock is **not** the protection for Cycle completion — the protocol is specified in ADR-017 (cycle row locks + database trigger).
**Status:** Revised (v1.0 had a `revoked` flag; v1.2.1 relied on per-Run locking; corrected in v1.2.2). **Consequences:** Current-cycle is a derived view; assignment history is auditable for free.

## ADR-004: Canonical Evidence storage is `evidence` + `evidence_parts`; legacy Artifacts are a separate subsystem
**Decision:** New Evidence metadata is stored in the dedicated `evidence` table; binary content is stored in `evidence_parts` (512 KiB parts, 1–128 parts, 64 MiB cap) following the proven `step_output_parts` pattern (`migrations/014_step_outputs.sql` **[Verified]**). **Legacy `artifacts`/`artifact_objects` (`008_evidence.sql`, job-scoped, `UNIQUE(job,kind)`, 512 KiB, 7-day TTL, immutable trigger) are never used by the new Evidence system and are not migrated**; they remain a separate legacy subsystem with their own TTL (coexistence only; an adapter is out of scope). Evidence never inherits the 7-day TTL: binary expiry/deletion happens only through the explicit retention actions (`evidence.expire`/`evidence.delete` capability) and preserves metadata and audit. Upload is a digest-verified, chunk-resumable protocol with chunks fixed at 512 KiB (ADR-016). Scope set includes `manual_activity`; precision is enforced by a Go resolver.
**Rationale:** The legacy Artifact model is job-scoped, single-blob and immutable with a 7-day default — it cannot represent project-scoped, multi-part, non-expiring evidence; pretending otherwise contradicted the product rule.
**Status:** Revised (v1.1 inherited the 7-day TTL; v1.2.1 still allowed wrapping an existing artifact; corrected in v1.2.2 — the `evidence.artifact` column is removed). **Consequences:** One canonical representation; legacy endpoints unchanged.

## ADR-005: Capability grants replace the three-role equivalence; canonical Capability Registry
**Decision:** Product capabilities are evaluated from `member_grants` with the single Canonical Capability Registry (Domain Design §12.1) and a default six-role matrix (§12.2). `members.role` (`admin|owner|editor|viewer|removed` **[Verified]**) remains a storage/default-seed layer only; **authorization is capability-first** — no role check may grant access a capability check would deny. Explicit grants/revocations (Owner/Admin only, audited) override defaults; Owner/Admin always hold all capabilities. The registry is the same identifier set for API enforcement, ADRs, and UX (`qa.decide`, `failure.classify`, `failure.propose` agent-only, `evidence.override`, `workspace.principals`, `report.generate`, `evidence.retention`, `requirement.manage`, `workspace.audit`, `report.export`). No generic policy engine.
**Rationale:** v1.2.1's registry omitted `workspace.principals` and lacked defaults for `report.generate`, and API text mixed role and capability checks.
**Status:** Revised (registry completed and capability-first rule made normative in v1.2.2). **Consequences:** `member_grants` is created in migration `017` (Phase 1) because Phase 1 endpoints are capability-checked.

## ADR-006: Agent QA Decision recommendations are structurally separate immutable drafts
**Decision:** Agent recommendations create immutable `qa_decision_drafts` rows (agent-attributed). Final `qa_decisions` are fully immutable, human-confirmed only (`decided_by` mandatory), carry no `recommended_by` field — attribution is reachable via `qa_decisions.draft` (PD-QD-1…4). No `policy_snapshot` and no Product Policy entity (PD-QD-5).
**Status:** Unchanged. **Consequences:** Two tables; accepting a recommendation links the draft.

## ADR-007: Test Suite versioning = immutable suite versions + run-start membership resolution snapshot — **ratified product decision**
**Decision:** Suites publish immutable versions whose members are pinned to a case version or carry `latest_approved`; at Run start every member resolves to a concrete version and the resolved snapshot is persisted in the Run plan. Later edits never change historical Run contents.
**Status:** **Ratified by Product (PD-TV-1…6)**. **Consequences:** Resolution and snapshot reproducibility get dedicated tests (Phase 2).

## ADR-008: Shared server-side transition validators
**Decision:** All state machines (Task with exact matrix incl. explicit reopen and on-hold resume, Cycle, Case/Suite versions, Attempt lifecycle, Defect with its full transition matrix, Waiver) are enforced by one table-driven Go validator package, unit-tested; no ad-hoc status writes in handlers.
**Status:** Revised (Defect matrix completed in v1.2.2). **Consequences:** One internal package; endpoints map rejections to 422/409 as specified.

## ADR-009: Attempt lifecycle separated from outcome; deterministic finality
**Decision:** Attempts carry `status` (queued/running/completed/cancelled) independent of `outcome`; outcome is required exactly when completed (DB CHECK); terminal attempts are frozen by a guard trigger; in-progress attempts allow only a whitelisted column set. At most one active attempt per execution (partial unique index). Test Execution finality follows ADR-015.
**Status:** Unchanged (v1.2.2 adds the active-attempt index and retry transaction — ADR-021). **Consequences:** Attempt-completion transaction recomputes finality; table-driven tests.

## ADR-010: QA Decision supersession is an append-only, sequenced event with same-target integrity
**Decision:** Supersession is recorded in `qa_decision_supersessions`, which carries `(workspace, project, target_kind, target_id, supersession_seq)`; composite FKs to `qa_decisions(workspace, project, id, target_kind, target_id)` guarantee both decisions belong to the same workspace, project and exact target (Task or Cycle). `qa_decisions.decision_seq` and `supersession_seq` are per-target monotonic sequences allocated under a `FOR UPDATE` lock on the target row — ordering never relies on `decided_at`. `UNIQUE(superseded)` + `PRIMARY KEY(superseding)` + the `guard_supersession` trigger (`superseding.decision_seq = superseded.decision_seq + 1`) make chains linear and acyclic; `CHECK(superseding <> superseded)` forbids self-supersession; append-only trigger. Current decision = view `qa_current_decisions`.
**Rationale:** v1.2.1's DDL referenced `workspace`/`project` columns that were not defined and had no same-target or cycle protection, and ordered by timestamp.
**Status:** Revised (v1.2.2). **Consequences:** Concurrent decisions serialize on the target row; the loser gets 409 `decision.supersession_conflict`.

## ADR-011: Agent Teams are a Workspace-scoped registry with immutable versioned compositions pinned at publish
**Decision:** `agent_teams`/`agent_team_versions` are workspace-scoped (matching `agents`, `components`, `workflow_templates` **[Verified]**). Editing membership creates an immutable `version+1` snapshot. Publishing pins resolved team versions into `versions.team_pins`. Effective authority = intersection of team snapshot authority, workflow configuration and effective capability grants (PD-AT-5).
**Status:** Unchanged. **Consequences:** Team APIs are workspace-level.

## ADR-012: No automatic Run-level retry in v1
**Decision:** No automatic child-Run retry, no `runs.retry_policy`. Temporal activity retries remain technical and are never reported as Test Attempts (PD-RS-5). A full Workflow rerun is a separate Run (PD-RS-2). Run-level timeout remains with precedence Run override > workflow default > system default (PD-RS-6).
**Status:** Unchanged. **Consequences:** Reruns are explicit and audited.

## ADR-013: Version content is immutable; review state is an append-only, serialized event stream
**Decision:** `test_case_versions`/`test_suite_versions` store identity + content only, trigger-frozen from creation. Review actions (`submit_review`, `approve`, `reject`, `deprecate`, `archive`) are separate append-only events referencing a concrete `(asset, version)`. Effective status is derived (highest-`seq` event; default `draft`); `latest_approved` = `max(version)` whose effective status is `approved`. A rejected version is never modified or re-submitted; editing creates a new Draft version. **v1.2.2:** every review action takes an exclusive `FOR UPDATE` row lock on the exact version row, allocates `seq` under that lock, requires `expected_status` (optimistic concurrency → 409 `case.review_conflict`), and validates against the explicit transition matrix (Domain Design §4). `reviewer`/`approved_at`/`effective_status` are **derived response fields**, never columns.
**Status:** Revised (v1.2.1 used `FOR SHARE` and did not define concurrent-reviewer behavior). **Consequences:** One derivation function shared by API/resolution/metrics; concurrent reviewers serialize.

## ADR-014: Failed outcome never assumes Product Failure
**Decision:** A completed `failed` attempt may auto-create a Failure with initial classification `inconclusive`, `confirmed=false` — never `product_failure`. Classification is resolved only by agent proposal + authorized human confirmation using the six-value vocabulary. Outcome and Classification remain separate types.
**Status:** Unchanged. **Consequences:** Failure analysis flows start unclassified.

## ADR-015: Explicit Test Execution finality replaces the plain latest-completed projection
**Decision:** Executions carry `lifecycle` (`in_progress` | `finalized`) plus `final_outcome`/`final_attempt`/`finalized_at`, set exactly when no attempt remains active: `final_outcome` = outcome of the highest-`attempt_no` completed attempt; cancelled attempts are skipped. While any attempt is active, `final_outcome` is NULL and the prior completed outcome is exposed only as `latest_completed_attempt`/`latest_completed_outcome`; `latest_active_attempt` is exposed separately. A new retry re-opens a finalized execution to `in_progress`. API responses always carry these fields explicitly.
**PD-FC-1 (all-cancelled executions) remains an OPEN Product decision** — not ratified; the schema in v1.2.2 constrains only what all options share (`in_progress ⇒ final_outcome IS NULL`; `finalized ⇔ finalized_at IS NOT NULL`); no CHECK, branch or test freezes an option (Domain Design §5.5; `backend-v1.2.2-open-product-decisions.md` §1).
**Status:** Revised (schema made option-neutral in v1.2.2). **Consequences:** Attempt-transition transactions re-derive finality atomically; the all-cancelled branch is tested only after PD-FC-1 is ratified.

## ADR-016: Evidence chunks fixed at 512 KiB; one canonical part representation
**Decision:** Client-facing upload chunks are exactly 512 KiB (524288 bytes); part `n` = chunk `n`; final chunk is the remainder (1..524288). 64 MiB total, ≤128 parts enforced by CHECKs and at initialization. The **direct small-file path is limited to 512 KiB** (one part) — >512 KiB must use the upload session; there is no 1 MiB direct-upload claim and no gateway subdivision adapter. **Unconfigured retention = no automatic expiry**; expiry/deletion only via `evidence.retention`.
**Status:** Revised (v1.2.1 had a 1 MiB direct path contradicting 512 KiB chunks; resolved in v1.2.2). **Consequences:** Simple, honest protocol.

## ADR-017: Run–Cycle membership vs Cycle completion — Cycle row locks, global order, database trigger (P0-1)
**Decision:** Global lock acquisition order: (1) per-Run advisory lock (membership operations only), (2) Cycle row locks `FOR UPDATE` in ascending `id` order (both source and destination of a reassignment), (3) Task row lock only where needed. Cycle completion takes only step 2 (its own Cycle row `FOR UPDATE`), checks all currently-assigned Runs after acquiring the lock, and updates the Cycle status inside the same transaction. Closed-Cycle membership is enforced **in the database** by the `enforce_open_cycle` BEFORE INSERT trigger, which takes `FOR SHARE` on the Cycle row and rejects `assigned`/`revoked` inserts when the Cycle is not `planned|active`; it also enforces at most one unrevoked `assigned` event per Run. The trigger's `FOR SHARE` blocks behind a completion transaction's `FOR UPDATE` and re-reads the committed status under READ COMMITTED. **A per-Run lock alone is insufficient and is not claimed as the protection.**
**Rationale (P0-1):** completion reads membership across Runs; without a shared lock on the Cycle row, a concurrent assign could commit between the membership check and the status update (phantom membership).
**Status:** New in v1.2.2. **Consequences:** Assign vs Complete, Reassign vs Complete and concurrent Reassigns serialize; losers get 409 `cycle.closed` / `cycle.runs_active`.

## ADR-018: Requirement coverage requires a complete, declared Requirement inventory (P0-10)
**Decision:** M1/M2 are computed only against an active Requirement inventory explicitly declared complete by a human (`requirement.manage`), with source, `source_version`, scope, `item_count` and `digest`; otherwise the metric is `N/A` with a reason. Requirement links alone never form a denominator. Inventory items are deduplicated by normalized `req_key`; report provenance records the inventory id/version/digest.
**Rationale:** v1 does not have a native complete Requirement module; a subset of links is not a complete denominator.
**Status:** New in v1.2.2. **Consequences:** New tables in `021`; `requirement.manage` capability.

## ADR-019: Report scope, read-only preview, immutable reproducible snapshot (P0-11, P1-12)
**Decision:** Report scope is a validated JSON object; preview and generation compute in one `REPEATABLE READ READ ONLY` transaction; generation requires `report.generate` (not broad read); snapshots are immutable `qa_reports` rows carrying scope, sections, metrics, `provenance` (calc/metrics/schema versions, inventory metadata, counts, `snapshot_digest`), `data_as_of`, `generated_at`; large scopes run asynchronously via `report_jobs` (202 + poll). Later changes never affect an existing snapshot.
**Status:** New in v1.2.2. **Consequences:** `qa_reports` and `report_jobs` in `021`; retrieval never recomputes.

## ADR-020: Deterministic event ordering by sequence, never by timestamp (P1-13)
**Decision:** Every event stream whose ordering affects current state carries a monotonic sequence allocated under a row lock on the aggregate: review events `seq` per `(asset, version)`; failure classifications `seq` per failure; defect confirmation history `seq` per defect; run–cycle events `seq` per run (identity + PK); QA decision `decision_seq`/`supersession_seq` per target; manual activity submissions `submission_no` per activity; attempts `attempt_no` per execution; audit uses the existing identity `seq`. Timestamps are informational.
**Status:** New in v1.2.2. **Consequences:** All "latest" derivations use `ORDER BY seq DESC`; ties in timestamps are irrelevant.

## ADR-021: Attempt retry is serialized on the Execution row; one active Attempt; Temporal reconciled from PostgreSQL (P1-1)
**Decision:** Retry takes `SELECT ... FOR UPDATE` on the execution row, rejects with 409 `attempt.active_exists` when an active attempt exists (partial unique index `one_active_attempt`), allocates `attempt_no = max+1`, re-opens a finalized execution in the same transaction, commits the attempt before any Temporal start; Temporal start failures leave the attempt `queued` and are retried by reconcile. Idempotency-Key replays return the stored attempt.
**Status:** New in v1.2.2. **Consequences:** No duplicate attempts, no lost retry on Temporal outage.
