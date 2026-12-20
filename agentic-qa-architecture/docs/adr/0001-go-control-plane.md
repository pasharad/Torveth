# ADR-001: Go as the primary Control Plane language

**Status:** Accepted | **Date:** 2026-12-20  
**Related:** [ADR-004](0004-polyglot-agent-runtime.md), [ADR-003](0003-temporal-workflow-orchestration.md)

## Context

The core coordinates network-heavy work: API requests, graph validation, durable orchestration, runtime communication, policy decisions and runner management. We need clear types and a manageable deployment for a small engineering team. Existing Python QA tools and Agents remain valuable.

## Decision

Use Go for the platform Control Plane, public API, registry, graph validation/compiler, runtime and execution gateways, and the Temporal graph interpreter worker. Begin as a modular monolith with independently running workers. Define cross-language contracts before binding them to framework or storage types. Python and Rust-compatible implementations remain available at runtime boundaries.

Do not rewrite existing QA assets merely to standardize language. Rust is not the core language in v1.

## Alternatives

- Python core: excellent AI/testing ecosystem and rapid prototyping; not selected because Go is preferred for the coordination layer and Go-native Temporal/Eino integration. Python remains first-class for Agents and test tooling.
- Rust core: strong safety and predictable resource control; not selected because its added development burden is not justified for the expected coordination workload. Reassess targeted components if profiling shows a benefit.
- Microservices immediately: stronger independent deployment, but unnecessary operational overhead before usage validates the boundaries.

## Consequences

- Consistent typed platform code, concurrency and worker lifecycle.
- Go's garbage collection and concurrency require testing under realistic workload; the choice is not a promise of performance.
- SDKs and transport require cross-language compatibility testing. Framework-specific types must not appear in public graph or SDK contracts.
- Independent runtime rollout and isolation are still required.

## Verification

A versioned graph can be validated, started and monitored through the Go API; a Go worker schedules both Go and Python Agents without importing either runtime's internal types. Load-test bounded concurrent runs, cancellation and graceful worker restart. Measure resource use before tuning.

## Revisit if

Operational complexity or measured latency makes the chosen deployment inadequate, or a specific module benefits from a different language. Supersede via a new ADR.
