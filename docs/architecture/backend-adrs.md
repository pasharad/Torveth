# Architecture Decision Records — Backend Domain Architecture
**Status:** v1.0, 2026-12-29 — pending Product review

## ADR-001: Keep the existing Go/PostgreSQL/Temporal stack

**Decision:** Extend the existing control plane (Go 1.25, pgx, Temporal, HTTP/SSE, mTLS runner gateway) with new tables and endpoints. No rewrite, no new stack component.
**Rationale (Brief §1, §10):** Every documented requirement is satisfiable with the current stack: durable history via PostgreSQL with immutability triggers (`versions`, `runs`, `audit` already prove the pattern), orchestration via Temporal with an existing reconcile loop, idempotency via request keys + UNIQUE constraints, authN/authZ via `principals`/`members`. No repository evidence indicates a capability gap requiring replacement.
**Consequences:** All new entities inherit existing conventions; no data movement; migrations remain forward-only.

## ADR-002: Product records live in PostgreSQL; Temporal is orchestration-only

**Decision:** Test Executions, Attempts, Failures, Classifications, Decisions, Waivers, Evidence references are persisted in control-plane PostgreSQL tables written transactionally with the facts they record. Temporal history is not the system of record for any product entity.
**Rationale:** Brief §5 and §10 explicitly forbid orchestration-engine-only persistence; restart-queryability (§7) and duplicate-delivery safety require relational constraints.
**Consequences:** Some duplication between Temporal events and product tables; acceptable and intended — reconcile loop already reconciles projection vs Temporal.

## ADR-003: Run–Cycle assignment is event-sourced to preserve run immutability

**Decision:** `runs` stays immutable (existing trigger). Cycle membership after creation is recorded in an append-only `run_cycle_assignments` table; current cycle is the latest non-revoked assignment.
**Rationale:** Domain Model 4.5 requires assignment after creation; loosening the runs trigger would weaken the strongest immutability guarantee in the codebase. Append-only assignment preserves both auditability and the trigger.
**Consequences:** Slightly more complex reads (latest assignment join); assignment history is a bonus for audit.

## ADR-004: Evidence bytes reuse the bounded artifact store in v1; larger media deferred

**Decision:** v1 Evidence stores bytes through the existing `artifacts`/`artifact_objects` pipeline (512 KiB per part, multi-part for larger files, TTL + metadata retention already implemented). A dedicated object store (S3-compatible) is deferred to a Product/data-governance decision (retention defaults are an open decision, PRD §9.7).
**Rationale:** The artifact store already provides digest dedup, expiry with metadata retention, and immutable read audits — matching Evidence requirements for video/screenshots at pilot scale. Object storage changes operational surface and should not precede retention policy decisions.
**Consequences:** Upload size caps in v1; migration path to object store is additive (evidence rows reference `artifact`).

## ADR-005: Granular permissions as workspace member flags, not a new RBAC subsystem

**Decision:** v1 adds permission flags (`qa_decide`, `qa_waiver_approve`, `case_approve`, `defect_manage`, `integration_manage`) on top of the existing owner/editor/viewer roles, owner-only-editable. No generic policy engine.
**Rationale:** Domain Model §8 requires explicit permissions for Decision/Waiver approval; existing role hierarchy already covers read-only and operational roles. A policy engine is speculative weight for v1.
**Consequences:** New permission types require small migrations; acceptable. UI changes needed (frontend concern, flagged in handoff).

## ADR-006: QA Decision recommendation modeled as draft rows, never as decision records

**Decision:** Agent recommendations create `qa_decision_drafts` (agent-attributed); only human confirmation inserts into the immutable `qa_decisions` table with mandatory `decided_by` principal.
**Rationale:** Domain Model 5.11/6.8 — no agent may record a final QA Decision. If drafts were rows in the decision table, query surfaces could treat agent recommendations as decisions, violating the invariant. Structural separation makes the invariant unrepresentable-in-error.
**Consequences:** Two tables; recommendation acceptance links draft→decision (both retained).

## ADR-007: Test Suite versioning = immutable suite versions + execution-time membership snapshot

**Decision:** Suites publish immutable versions whose members may be pinned to a case version or carry `latest_approved` policy; at run start, the plan snapshot resolves every member to a concrete version.
**Rationale:** Resolves PRD §9.2: immutable versioning alone fails "must not silently change historical contents" when policies drift; snapshot alone fails reusability. Both together guarantee historical reproducibility.
**Status:** Proposed for Product confirmation (deferred decision).

## ADR-008: Shared server-side transition validators

**Decision:** All state machines (Task, Cycle, Case, Suite, Defect, Decision supersession, Waiver) are enforced by a single Go validator package with table-driven tests; no state change is implemented as an ad-hoc status write in a handler.
**Rationale:** Brief §7 requires server-side validation of state transitions; existing publish/CAS code shows conflict handling but transitions are currently scattered.
**Consequences:** One new internal package; endpoints call it and map rejections to 422.
