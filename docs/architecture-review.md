# Torveth architecture review — G0

**Recommendation:** keep the Go modular control plane and Temporal interpreter. The [ownership model](../agentic-qa-architecture/docs/specifications/core-data-model.md#6-ownership-and-consistency) gives each type of state one authority. Preserve that split when introducing storage: an absent PostgreSQL projection is never permission to repeat an external action.

## Decisions and status (updated 2026-12-22)

Closeout after PRs #18 (execution gateway), #19 (hybrid evidence) and #20 (agent intelligence) merged. Evidence: code inspection plus a live smoke on merged `main` (disposable PostgreSQL 14 cluster, Temporal dev server, fresh `control` build — migrate, provision, `/health`, `/ready`, workspace/project creation and the Phase 6 list endpoints all pass; Go vet/unit tests and frontend test/build green).

1. **Approval scope — resolved.** Approval binds the whole plan hash (`internal/control/plan.go`): graph, component and schema digests, configuration, the execution pin (environment, target alias, mode, adapter), policy (`qa-get/v1` for external targets, `demo-policy/rev1` for fixtures) and the intelligence pin. Dispatchers revalidate the hash and `validTarget()` before creating jobs or charging intelligence (`worker.go`, `jobs.go`, `intelligence.go`), and the gateway checks the generated request against the approved target, path and expected status. Changing the target after approval changes the hash and is rejected; the compiler's `ApprovedPlan` port still checks wiring only.
2. **Lost acknowledgments — resolved for admission and receipts; normalization vectors open.** Run start is workspace-scoped idempotency-key admission with conflict detection when semantics change (`internal/control/start.go`). Runner jobs are claimed once and never reassigned; repeated identical completion receipts are safe and uncertain outcomes surface as `OUTCOME_UNKNOWN` (see [execution](execution.md)). Identity rests on stable UUIDs plus Go `encoding/json` hashes of typed structs. Still open: shared Go/Python fingerprint normalization vectors (key order, number formatting) — to be specified if a Python-side admission fingerprint is ever introduced; today Python workers receive validated inputs over the gRPC descriptors (see [SDK](sdk.md)).
3. **Replay compatibility — resolved.** The plan snapshot pins the interpreter (`RunDAGV3` for control-plane plans), version, graph digest, component and schema digests, target, policy, configuration, execution and intelligence references; the hash covers every field. [TestRestartAtApproval](../internal/fixture/restart_test.go) replaces the worker at the approval gate, disables sticky caching, dedupes approval delivery and replays completed history.
4. **Conditional inputs — resolved.** A conditional producer keeps only the selected output on each dependency (`internal/fixture/dag.go`); `TestVerdictMerge` with `examples/conditional.json` covers pass/fail branches, skipped branches and blocked merges (`internal/fixture/branch_test.go`).

## Implementation decision and exit criteria

Start with local files and a closed fixture catalog so graph validation needs no infrastructure. The compiler holds one bounded document in memory, sorts nodes and edges, then visits each dependency once. Catalog resolution has since moved to the workspace component registry (see [control](control.md)). Preserve exact type matching until a tested JSON Schema compatibility subset is agreed. No workload measurements yet.

G0 exit criteria are met for the local control plane: domain validation lives in the graph compiler and workspace registry, conflicting submissions are rejected by stored digests and idempotency keys, and wire ownership is as implemented in `contracts/` and `internal/`. The remaining open item is the cross-language fingerprint normalization from decision 2.

## G1 proof of concept

The [restart test](../internal/fixture/restart_test.go) replaces the worker while waiting for approval, disables sticky caching and checks that duplicate approval delivery schedules a single activity. It also replays a completed graph history. A 503 reaches the report as a failed assertion. SDK tests cover rejection, success and exhausted infrastructure retries.

`RunDAGV1` records the graph and scenario as workflow input and uses a bounded, deterministic scan in topological order on each wake-up. The 128-node fixture cap bounds that scan and the number of outstanding activities. Preserve the v1 compiler, catalog and scheduling semantics for replay when adding new workflow versions. External operations still need durable admission and reconciliation before they can be retried safely.
