# Backend v1.2.3 — Findings Matrix
**Status:** v1.2.3 deliverable C — disposition of R1–R8, Section 4 corrections, the v1.2.2 P0/P1 findings, and defects discovered during the v1.2.3 review.
**Date:** 2026-12-29
**Status vocabulary:** **Resolved** (corrected and statically verified in the documents) · **Resolved by design** (design correction complete; runtime behavior requires implementation tests — Not Verified at runtime) · **Open — Product Decision** · **Deferred** · **Blocked — Technical** · **Not Verified** (claim exists but no execution performed).

Verification labels: **Document-level review** · **Static DDL/schema inspection** · **Automated static check executed** (`docs/architecture/backend-v1.2.3-verify.py`) · **Repository behavior verified** (`origin/main` @ `e7f7846`) · **Not executed** (PostgreSQL migration/DDL, application runtime tests, OpenAPI validation).

## 1. v1.2.3 remediation items (R1–R8)

| ID | Priority | Status | Documents / sections | Schema / API / test references | Evidence supporting resolution | Verification method | Remaining limitations |
|---|---|---|---|---|---|---|---|
| R1 | P0 | **Resolved by design** | Domain Design §2.2, §3.2 (order table, per-operation table, pseudocode, deadlock argument, 12-scenario matrix), §16; Execution Design §1–§2; API §3; ADR-017; Plan Phase 1 | Task `FOR SHARE` → run advisory → cycle `FOR UPDATE` ascending id; `enforce_open_cycle` trigger `FOR SHARE`; 12 concurrency tests | Single order table; no contradicting order remains (static check) | Document-level review + Automated static check executed | PostgreSQL READ COMMITTED lock re-evaluation and trigger blocking are reasoned, not executed — Phase 1 tests |
| R2 | P1 | **Resolved by design** | Domain Design §7 (state machine, chunk protocol, abort, recovery, commit atomicity); API §7; UX Impact §4 row 16 / U-11; Plan Phase 3 | `evidence_uploads(status open/committed/aborted/expired, closed_at, close_reason)`; `?replace=true`; 409 `evidence.chunk_conflict`; `POST .../abort`; 422 `evidence.digest_mismatch`; 409 `evidence.chunks_missing` | Complete recovery path after digest mismatch; limits unchanged (512 KiB, 1–128, 64 MiB) | Document-level review + Automated static check executed | No PostgreSQL execution; Phase 3 tests |
| R3 | P1 | **Resolved by design** | Domain Design §9 (14-row per-edge matrix with history-append column), §12.1; API §9; UX Impact U-10 / §4 row 15 | Edge capabilities: `defect.manage` edges 5, 8, 9, 10, 11; `defect.confirm` edges 2, 3, 4, 6, 7, 12, 13, 14; `expected_status`; 409 `defect.conflict` | Static check: `in_progress | deferred | defect.manage`; old broad wording absent | Automated static check executed | Phase 4 tests |
| R4 | P1 | **Resolved** | API §8; Domain Design §12.1; Plan Phase 4 | Canonical `POST P/failures/{failure}/classifications` | Static check: plural present, singular absent; registry/API/plan agree | Automated static check executed | None |
| R5 | P1 | **Resolved by design** | Domain Design §10, §12.1, §12.2; API §10; ADR-006; Plan Phase 4; UX Impact §4 row 17 | New Agent-only capability `decision.propose` (registry + matrix); four-operation separation; 403 human token; 422 client attribution | Static check: `decision.propose` in registry, matrix, API, plan | Automated static check executed | Phase 4 authorization tests |
| R6 | P1 | **Resolved by design** | Domain Design §7 (resolver table + 7-step algorithm); API §7; UX Impact §4 row 18 | `authorizeEvidenceScope`; 7 scope kinds ↔ required capabilities; 404 `evidence.scope_not_found`; 422 `evidence.scope_too_broad`; 403 `evidence.upload_owner`; 403 on revoked capability at complete | Static check: resolver scope-kind set equals DDL CHECK set (7 = 7) | Automated static check executed | Phase 3 authorization tests |
| R7 | P1 | **Resolved by design** | Domain Design §13.1 (DDL + triggers + canonicalization + supersession/invalidation); ADR-018; API §13; Domain Mapping §2; Plan Phase 5 | `scope_key`, `superseded_by`, `state_reason/changed_*`; `requirement_inventories_one_active`; `guard_requirement_inventory_update`; `requirement_inventory_no_delete`; `guard_requirement_item_insert`; `immutable_rii`; 409 `requirement.inventory_conflict` / `requirement.inventory_closed`; 422 `requirement.digest_forbidden` | Static check: all five DDL tokens present; DDL balance | Automated static check executed | No PostgreSQL execution; Phase 5 migration tests |
| R8 | P1 | **Resolved by design** | Integration Design §5.1; API §17; Plan Phase 6 | `POST W/integrations/{integration}/refresh`: integration row `FOR UPDATE`; 200 `{job_id,state,reused:true}` / 202 `{job_id,state:"pending",reused:false}`; Idempotency-Key replay; cursor + scan atomic tx | Static check: `reused`, `FOR UPDATE`, response shapes present | Automated static check executed | P1 phase; Phase 6 concurrency tests |

## 2. Section 4 corrections

| ID | Status | Documents | Evidence / verification |
|---|---|---|---|
| 4.A `actor.forbidden_field` status | **Resolved** | API §0, §8 | 422 only; static check confirms 403 no longer mentions it |
| 4.B Actor request handling | **Resolved** | API §0; Domain Design §14 | Rejected 422, never ignored; static check |
| 4.C HTTP success semantics | **Resolved** | API header, §0 | 200/201/202 convention documented; document review |
| 4.D Timeout source | **Resolved** | API §3; Execution Design §6 | `source: "override"|"workflow"|"none"`, `timeout_seconds: null`; static check |
| 4.E Permissions endpoint scope | **Resolved** | API §14; Plan Phase 1; v1.2.2 findings matrix; UX Impact | `GET P/me/permissions`; static check (no canonical `W/me/permissions`) |
| 4.F Waiver expiry | **Resolved** | Domain Design §10; API §11, §16 | Lazy `effective_status` + system sweep; no client endpoint; document review |
| 4.G Findings Matrix verification wording | **Resolved** | v1.2.2 findings matrix §3; this document §5; v1.2.3 final report §15 | Corrected to executed vs not executed; document review |

## 3. Defects discovered during v1.2.3

| ID | Severity | Status | Defect | Correction | Docs |
|---|---|---|---|---|---|
| D-1 | Medium | **Resolved** | `evidence_uploads.status` CHECK lacked `expired` although GC described expiry | added `expired`, `closed_at`, `close_reason`, CHECKs | Domain Design §7 |
| D-2 | Medium | **Resolved** | Evidence upload session not bound to initiating actor; capability re-check at completion unspecified | resolver step 6 (initiating actor, 403 `evidence.upload_owner`, 403 on revocation) | Domain Design §7; API §7 |
| D-3 | Medium | **Resolved** | `requirement_inventories` had no unique-active rule (concurrent active inventories possible) | `scope_key` + partial unique index `requirement_inventories_one_active` | Domain Design §13.1; API §13 |
| D-4 | Low | **Resolved** | Capability Registry used `{f}` path parameter while API used `{failure}` | unified to `{failure}` | Domain Design §12.1 |
| D-5 | Low | **Resolved** | API §10 pointed at `failure.propose` for QA Decision recommendations | `decision.propose` (R5) | API §10; Domain Design §12.1 |

## 4. v1.2.2 P0/P1 findings — carried status

| ID | Status | Note |
|---|---|---|
| P0-1 | Resolved (design) | Lock protocol refined by R1; runtime Not Verified |
| P0-2 | Resolved (design) | Eligibility matrix unchanged |
| P0-3 | Resolved (design) | Registry now 30 capabilities (`decision.propose` added by R5) |
| P0-4 | Resolved (design) | Unchanged |
| P0-5 | **Open — Product Decision** | PD-FC-1; option-neutral schema preserved; recommendation A Proposed — Not Ratified |
| P0-6 | Resolved (design) | Unchanged |
| P0-7 | Resolved (design) | Unchanged |
| P0-8 | Resolved (design) | Refined by R2 (recovery) and R6 (scope authorization) |
| P0-9 | Resolved (design) | Unchanged |
| P0-10 | Resolved (design) | Refined by R7 (immutability) |
| P0-11 | Resolved (design) | Unchanged |
| P1-1 | Resolved (design) | Unchanged |
| P1-2 | Resolved by design | Metric formula still Draft/Pending Product Sign-off |
| P1-3 | Resolved by design | Draft/Pending Product Sign-off |
| P1-4 | Resolved by design | Draft/Pending Product Sign-off |
| P1-5 | Resolved by design | Draft/Pending Product Sign-off |
| P1-6 | Resolved by design | Refined by R8 (manual refresh transaction) |
| P1-7 | Resolved | Unchanged |
| P1-8 | Resolved by design | Refined by R3 (per-edge capability) |
| P1-9 | Resolved | Unchanged |
| P1-10 | Resolved | Unchanged |
| P1-11 | Resolved | Refined by 4.A/4.B/4.E/R5/R6 |
| P1-12 | Resolved | Unchanged |
| P1-13 | Resolved | Unchanged |

## 5. Verification status (accurate)

| Check | Status | How |
|---|---|---|
| Capability registry ↔ matrix ↔ API AuthZ ↔ plan | Executed (static) | `backend-v1.2.3-verify.py` |
| Canonical endpoint paths (classification plural, P/me/permissions, abort/replace) | Executed (static) | same |
| Defect per-edge capability | Executed (static) | same |
| Evidence scope resolver ↔ DDL scope kinds | Executed (static) | same |
| Actor attribution wording (422 only, never ignored) | Executed (static) | same |
| Migration numbers (016 baseline; 017–022 new) | Executed (static) | same |
| Metrics Draft/Pending Product Sign-off + 9 names | Executed (static) | same |
| Lock-order consistency (Domain Design ↔ Execution Design) | Executed (static) | same |
| Requirement inventory immutability tokens | Executed (static) | same |
| Integration refresh deterministic response | Executed (static) | same |
| Static DDL FK/column/key-set/paren balance | Executed (static) | same |
| Version labels v1.2.3 | Executed (static) | same |
| PostgreSQL migration / DDL execution | **Not executed** | no database run (documentation milestone) |
| Application runtime / concurrency tests | **Not executed** | no code |
| OpenAPI validation | **Not executed** | `docs/control.openapi.yaml` not edited |
| Repository behavior of existing code | Verified at `e7f7846` (baseline facts only) | read-only inspection |

## 6. Open / deferred items (explicit)

1. PD-FC-1 — all-cancelled Test Execution (**Open — Product Decision**; recommendation A Proposed — Not Ratified; only the blocked Phase 2 slice remains blocked).
2. Metric formula sign-off — all nine metrics **Draft / Pending Product Sign-off**.
3. Evidence retention configured policy values / administrative controls / legal deletion — **Open — Product Decision** (unconfigured = no automatic expiry, settled).
4. QA Decision reopen/supersession refinements — **Open — Product Decision** (append-only baseline preserved).
5. Personal vs Workspace Model Profiles — **Deferred**.
6. Configurable Task transition matrices — **Deferred**.
7. Multiple active same-provider integrations — **Deferred / unsupported in v1**.
8. Runtime verification of R1–R8 concurrency semantics — **Not Verified** (requires implementation + PostgreSQL; Phase 1–6 tests defined).
