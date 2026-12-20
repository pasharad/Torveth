# Torveth architecture review — G0

**Recommendation:** keep the Go modular control plane and Temporal interpreter. The [ownership model](../agentic-qa-architecture/docs/specifications/core-data-model.md#6-ownership-and-consistency) gives each type of state one authority. Preserve that split when introducing storage: an absent PostgreSQL projection is never permission to repeat an external action.

## Decisions needed before execution

1. **Approval scope (high impact).** The [MVP](../agentic-qa-architecture/docs/architecture/overview.md#7-mvp-boundary-and-gates) generates requests after plan approval. A plan digest cannot identify the eventual requests. Bind approval to an environment revision and allowed operations. Have the execution gateway check generated requests against that scope and require a new decision for sensitive writes outside it. Test by changing the target after approval. The compiler's `ApprovedPlan` port checks wiring only.
2. **Lost acknowledgments (high impact).** The [protocol](../agentic-qa-architecture/docs/specifications/agent-runtime-protocol.md#5-execution-identity-and-request) requires stable fingerprints but leaves JSON normalization and refreshed policy references open. Specify common Go/Python vectors for reordered keys, number representation, deadlines and policy revisions. Distinguish credential refresh from a change of authority. Test a crash after durable admission and before acknowledgment: retry must return the same execution; changed semantics must conflict. Block replay of uncertain effects.
3. **Replay compatibility (high impact).** Pin interpreter revision, resolved component digests, schemas, target and policy in the execution snapshot. The current digest identifies graph content only. Require a replay test against saved history before changing scheduling rules. Keep large outputs and token events out of history.
4. **Conditional inputs (medium impact).** Decide how a required input behaves when its only writer is inactive. Until then the compiler rejects conditional fields. Add fixtures for skipped branches and blocked merges before accepting expressions.

## Implementation decision and exit criteria

Start with local files and a closed fixture catalog so graph validation needs no infrastructure. The compiler holds one bounded document in memory, sorts nodes and edges, then visits each dependency once. No workload measurements yet. Move catalog resolution to the workspace registry when component admission exists. Preserve exact type matching until a tested JSON Schema compatibility subset is agreed.

G0 is **partial**. The graph example and draft wire messages validate structurally. Before freezing the contract, add domain schemas and semantic validators (required fields, negotiated features, state/outcome consistency and limits), reject ambiguous duplicate JSON keys, and review field numbers and ownership with SDK implementers.

## G1 proof of concept

The [restart test](../internal/fixture/restart_test.go) replaces the worker while waiting for approval, disables sticky caching and checks that duplicate approval delivery schedules a single activity. It also replays a completed graph history. A 503 reaches the report as a failed assertion. SDK tests cover rejection, success and exhausted infrastructure retries.

`RunDAGV1` records the graph and scenario as workflow input and uses a bounded, deterministic scan in topological order on each wake-up. The 128-node fixture cap bounds that scan and the number of outstanding activities. Preserve the v1 compiler, catalog and scheduling semantics for replay when adding new workflow versions. External operations still need durable admission and reconciliation before they can be retried safely.
