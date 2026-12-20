# ADR-003: Temporal as durable Workflow orchestrator

**Status:** Accepted | **Date:** 2026-12-20  
**Related:** [Overview](../architecture/overview.md), [ADR-001](0001-go-control-plane.md)

## Context

User-created graphs may branch, execute concurrently, wait for approval and outlive a worker or server restart. Recreating durable scheduling, state, timer, replay and retry mechanisms would be high-risk.

## Decision

Use Temporal with its Go SDK for a generic platform-defined graph interpreter. Publish immutable, validated DAG versions and normalized execution plans. The interpreter schedules activities using deterministic logic. External model calls, test execution, retrieval and database side effects are Activities, not Workflow code. Temporal owns orchestration history; the platform owns graph semantics, schema, policy, run presentation and domain state.

Use Activities for dispatch and reconciliation; stable logical-operation idempotency keys distinguish retries from new operations. Heartbeat during long polling/processing. Return suspension to the Workflow and await an authenticated approval via a validated Temporal Update (or explicitly designed asynchronous Signal flow). Do not keep a runtime RPC or worker occupied while awaiting a human. Test failure is a structured result and not an execution exception. Cleanup/cancellation is cooperative and reconciled; uncertain effects are explicitly recorded.

Store only bounded metadata, compact outputs and artifact references in Temporal history. Use supported Workflow/Worker versioning and replay tests to preserve compatible interpreter behavior for active runs.

## Alternatives

- Custom durable DAG engine: full control, but high lifecycle/recovery burden. Retain ownership of graph validation/interpretation, not durability infrastructure.
- Eino or LangGraph as global engine: useful inside runtime, but incompatible with a framework-independent global control plane.
- Queue and database scheduler alone: simpler early prototype, but human waits and recoverability require substantial custom machinery.

## Consequences

- Durable orchestration primitives and recovery.
- Temporal service, persistence, history growth and worker-version compatibility add operational complexity.
- At-least-once Activity execution requires idempotent or reconcilable effects; do not claim exactly-once external side effects.
- Graph-only changes need not alter interpreter code; interpreter changes require version-aware rollout.

## Verification

Execute a finite DAG with fan-out/fan-in, failed assertion, approval, cancellation and retries. Restart the interpreter and crash an Activity worker after an external result is recorded. Confirm no duplicate authorized effect, correct branch states, durable approval, preserved evidence and replay compatibility. Demonstrate that UI projection lag does not cause re-execution.

## References

[Workflow definition](https://docs.temporal.io/workflow-definition) · [Activities](https://docs.temporal.io/activities) · [Go versioning](https://docs.temporal.io/develop/go/workflows/versioning) · [Go message passing](https://docs.temporal.io/develop/go/workflows/message-passing)
