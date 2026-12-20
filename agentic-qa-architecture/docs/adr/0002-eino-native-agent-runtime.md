# ADR-002: Eino ADK for native Go Agents

**Status:** Accepted | **Date:** 2026-12-20  
**Related:** [ADR-004](0004-polyglot-agent-runtime.md), [runtime protocol](../specifications/agent-runtime-protocol.md)

## Context

The Go runtime needs a framework for model interaction, tool calling, internal reasoning, event streaming and optional interrupt/resume. These concerns differ from global graph execution.

## Decision

Use Eino ADK as the default Go-native Agent implementation behind the platform Agent Runtime Protocol. An adapter translates platform inputs/configuration, tool access, model profiles, runtime events and outputs. No Eino objects become part of SDK public manifests or graph format.

Use Eino's runner for Agent lifecycle and internal composition. Global dependencies, scheduling, approvals and run durability remain owned by the platform and Temporal. An Eino interruption may return a scoped checkpoint and an approval request; the authorized decision is made at the platform boundary. Resume is advertised only when a compatible persistent checkpoint implementation has been validated.

## Alternatives

- Direct provider APIs/custom loop: fewer framework dependencies, but requires building tool loops, lifecycle and abstractions. Keep the adapter boundary so simple custom components are possible later.
- LangGraph for every Agent: strong Python ecosystem, but would make Python mandatory for native Agents.
- Eino as platform-wide graph engine: rejected; would couple public workflow semantics and durability to a particular Agent framework.

## Consequences

- Standard Go Agent framework with reusable building blocks.
- Eino API and checkpoint serialization/version compatibility must be managed; no assumption that checkpoints are portable across releases or runtimes.
- Tool enforcement, permission checks, budgets and artifact validation remain platform obligations.
- Eino's internal event stream is normalized; raw framework internals and secrets are not exposed.

## Verification

Run the same Agent with two configured model profiles; invoke an allowed mock tool; reject a disallowed tool; validate a structured response. Confirm event normalization, timeout and cancellation. For resume capability, persist an interrupt checkpoint, restart the worker and resume only with the approved decision and compatible artifact version. Replay/retry must not repeat a completed external side effect.

## References

[Eino ADK](https://www.cloudwego.io/docs/eino/core_modules/eino_adk/) · [Runner and checkpoint behavior](https://www.cloudwego.io/docs/eino/core_modules/eino_adk/agent_extension/)
