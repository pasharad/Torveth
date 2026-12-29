# Backend v1.2.2 — Open Product Decisions
**Status:** v1.2.2 deliverable D — every unresolved Product decision, explicitly unresolved. **v1.2.3 confirms: no decision changed status** (PD-FC-1 remains open; all nine metrics remain Draft/Pending Product Sign-off; evidence retention configured policy values, QA Decision refinements, personal profiles, configurable Task transitions and multiple same-provider integrations remain open/deferred).
**Date:** 2026-12-29
**Rule:** none of these decisions is marked resolved. Only Product can resolve them. The rest of the design is complete around each open item.

## 1. PD-FC-1 — All-cancelled Test Executions (OPEN)

**Exact question:** When every Attempt of a Test Execution was Cancelled and none completed (no observed test result), what is the Execution's final state?

**Options**

| | A. Finalize with `inconclusive` | B. Finalize with no outcome + dedicated reason/status | C. Keep Execution open until a non-cancelled Attempt occurs |
|---|---|---|---|
| Domain semantics | Execution is finalized with result "no determination" (uses the existing outcome vocabulary) | Execution is finalized without an observed result; finalization reason distinguishes it | Execution remains `in_progress` with no active attempt until a new attempt is created |
| Required DDL | `CHECK(lifecycle='finalized' → final_outcome IS NOT NULL)` | `finalization_reason text` (`completed_attempt` \| `all_cancelled`); `CHECK((final_outcome IS NOT NULL) = (finalization_reason='completed_attempt'))`; `final_outcome` nullable when `all_cancelled` | None beyond v1.2.2 schema; Run/Cycle completion gates must treat all-cancelled executions as terminal |
| API | `lifecycle:"finalized", final_outcome:"inconclusive"` | `lifecycle:"finalized", final_outcome:null, finalization_reason:"all_cancelled", finalized_without_result:true` | `lifecycle:"in_progress", final_outcome:null, latest_active_attempt:null` indefinitely |
| UX (S5) | Renders a finalized "Inconclusive" outcome | Needs a third finalized shape ("Finalized — no result") | Needs an "awaiting a non-cancelled attempt" state; Run may appear stuck |
| Retry | Allowed; re-opens the execution | Allowed; re-opens the execution | Allowed; normal |
| Metrics | Excluded from M5/M7/M8 (no completed attempt); M6 denominator = completed attempts — unaffected | Same — unaffected | Same — unaffected; M2/M4/M9 "valid execution" already requires ≥1 completed attempt |
| Risks / trade-offs | Presents an unobserved execution with an outcome value | Cleanest epistemically; adds a third API shape every consumer must handle | Blocks Run completion unless completion semantics are changed; stuck states; users likely retry manually |

**Recommendation:** Option **A** — **Proposed — Not Ratified by Product**. (A uses the existing vocabulary, lets executions leave `in_progress`, and does not affect any metric; B is epistemically cleaner but adds a response shape; C creates stuck states.)

**Consequences if left open:** only the items listed under "Phases blocked" stay pending; everything else proceeds.

**Phase(s) blocked (only these):**
1. Phase 2 — the all-cancelled branch of the finality function.
2. Phase 2 — the `final_outcome`-when-finalized CHECK (and for option B the `finalization_reason` column).
3. Phase 2 — the all-cancelled API response shape.
4. Phase 2 — the all-cancelled test cases.
5. Phase 2 — for option C only: the Run-completion / Cycle-completion gate change for all-cancelled executions.

**What can proceed without the decision:** Phase 1 entirely; Phase 2 everything else (versions, review events, execution identity, attempt lifecycle, retry, finalization for executions with ≥1 completed attempt); Phases 3–6 entirely.

## 2. Metric formula sign-off (OPEN — Draft / Pending Product Sign-off)

**Exact question:** Do the nine metric formulas in `backend-final-report.md` §5 and Domain Design §13.2 (M1–M9: units, numerators, denominators, exclusions, time windows, finality requirements, N/A rules) become final?

**Options:** (a) approve as written; (b) approve with amendments (Product specifies which formulas/definitions change); (c) defer sign-off.

**Recommendation:** (a) with particular attention to M1/M2 (inventory-based), M5 (finalized Test Execution unit), M7 (final outcome decides recovery), M8 (finalized-only flakiness), M9 (effective confirmation at snapshot time).

**Consequences:**
- **Domain/DDL:** none beyond `metrics_version`/`calc_version` tags; no schema constraint freezes a formula.
- **API:** every metric carries `calc_version = "metrics-draft-N"` and `metrics_version = "metrics-draft-N"` until sign-off; after sign-off a frozen `calc_version` (e.g. `metrics-v1`) is emitted.
- **UX:** S10 displays `calc_version`; formulas are not shown as final before sign-off.
- **Metrics:** infrastructure and draft snapshots proceed; **no formula is final and no `calc_version` freezes before sign-off**.
- **Implementation:** Phase 5 may implement metric infrastructure with draft tags; **the freeze is gated** — Phase 5 exit criteria do not include formula freeze.

**Phase(s) blocked:** Phase 5 formula freeze only. **Proceed without:** all phases; Phase 5 infrastructure, teams, inventories, report snapshots.

## 3. Evidence retention — configured policy values, administrative controls, legal deletion (OPEN; unconfigured behavior settled)

**Exact question:** What retention policy values (per Workspace/Project), administrative controls (who may expire/delete — currently `evidence.retention` = Owner/Admin), and legal-deletion requirements should the product support?

**Options:** (a) retention policy is an optional Workspace/Project setting with a duration; (b) per-kind retention; (c) no policy UI in v1 — retention actions are manual (`evidence.expire`/`evidence.delete`) only.

**Recommendation:** (c) for v1 (manual, audited retention actions; no automatic sweep), with the schema (`retention_state`, `retention_changed_by/at/reason`) already able to support (a)/(b) later.

**Settled (not open):** no automatic 7-day expiry when no policy is configured; metadata/audit survive binary expiry/deletion; historical completeness is not retroactively changed.

**Consequences:**
- **Domain/DDL:** current DDL supports manual expire/delete; an automatic sweep would be added later.
- **API:** `POST P/evidence/{id}/expire`, `POST P/evidence/{id}/delete`; a policy endpoint would be added later.
- **UX:** S5/S10 show availability; a retention settings screen is not in v1.2 scope.
- **Metrics:** unaffected (M6 historical).
- **Implementation:** Phase 3 implements manual retention actions; policy engine deferred.

**Phase(s) blocked:** none. **Proceed without:** Phase 3 retention actions.

## 4. QA Decision reopen / supersession refinements beyond the ratified append-only baseline (OPEN)

**Exact question:** Beyond immutable decisions + append-only supersession with mandatory reason (ratified), does Product want any additional rule (e.g., restricting who may supersede, cooldown, reopen of a Cycle on supersession, supersession across Task/Cycle scopes)?

**Options:** (a) none in v1 — current design; (b) additional restrictions.

**Recommendation:** (a) — no refinement needed; the v1.2.2 design already enforces same-target linear supersession with reason.

**Consequences:** **Domain/DDL/API:** current design. **UX:** S9 unchanged. **Metrics:** unaffected. **Implementation:** none.

**Phase(s) blocked:** none. **Proceed without:** Phase 4.

## 5. Personal vs Workspace Model Profiles (OPEN — deferred, PRD §9.9)

**Exact question:** Precedence between personal and workspace Model Profiles.
**Options:** (a) workspace-only in v1; (b) personal overrides workspace.
**Recommendation:** (a) — out of scope for this Backend package.
**Consequences:** no DDL/API/UX/Metrics/Implementation impact in v1.2.2.
**Phase(s) blocked:** none. **Proceed without:** all phases.

## 6. Configurable Task transition matrices (OPEN — deferred, PRD §9.1)

**Exact question:** Should Task transitions be configurable per Workspace/Project?
**Options:** (a) fixed matrix in v1 (v1.2.2 §2.1); (b) configurable later.
**Recommendation:** (a) — fixed matrix.
**Consequences:** none in v1.2.2; configurability would touch `tasks` transitions validator and API.
**Phase(s) blocked:** none. **Proceed without:** Phase 1.

## 7. Multiple same-provider Integrations per Workspace (OPEN — intentionally unsupported in v1, P1-9)

**Exact question:** Should a Workspace be able to have more than one **active** configuration per `(provider, kind)`?
**Options:** (a) no — one active per tuple, disabled history retained (v1.2.2); (b) yes — requires a configuration name in the dedup key.
**Recommendation:** (a).
**Consequences:** **DDL:** partial unique index `integrations_one_active`; **API:** 409 `integration.active_exists`; **UX:** none (integration is P1/deferred); **Metrics:** none; **Implementation:** Phase 6.
**Phase(s) blocked:** none. **Proceed without:** Phase 6.
