# ADR-004: Polyglot Agent Runtime

**Status:** Accepted | **Date:** 2026-12-20  
**Related:** [ADR-002](0002-eino-native-agent-runtime.md), [ADR-005](0005-sdk-first-plugin-protocol.md)

## Context

An extensible system must support existing Python Agents and QA tooling as well as native Go Agents. Language and framework restrictions undermine portability. Direct coupling between a framework and Temporal would also undermine the ecosystem.

## Decision

Define a language-independent Agent Runtime Protocol. Go/Eino and Python/LangGraph are first-class runtime implementations in v1. Rust is supported at the protocol compatibility level; Rig is a candidate future adapter, not an implementation commitment. Runtime selection is explicit in component/runner capabilities. Do not silently substitute another framework or execution target.

An Agent runtime owns model interaction, bounded internal loops, tool requests, structured results, event normalization, and capability-negotiated checkpoints. Global orchestration stays in Temporal; actual test execution is delegated to the execution gateway/runner. Use a central logical model/tool/knowledge gateway, policy context and scoped authorization. Treat framework checkpoint contents as opaque, versioned and runtime-local.

## Alternatives

- Go-only: easier to operate, but loses existing Python integration and reduces ecosystem openness.
- Python-only: easier access to many AI libraries, but contradicts first-class native Go Agents.
- Three full SDK/runtime implementations in initial alpha: unnecessary release risk; validate wire compatibility for Rust without requiring a production Rust adapter.
- Framework-specific endpoints: initially easy, but would fracture graph compatibility.

## Consequences

- Multiple languages and framework versions must be tested together.
- Stable canonical envelope types, lifecycle and event semantics are mandatory.
- Feature capabilities can differ (e.g. checkpoint resume); graph validation/admission must reject unsupported requirements.
- Security isolation, budgets and tool authorization cannot be delegated to a prompt or SDK alone.

## Verification

A mixed Go/Python graph runs without changes to the interpreter. Both runtimes conform to canonical input/output, error and event fixtures; cancellation and stream reconnection are verified. Test that an independent protobuf client can negotiate the protocol without Go/Python-specific objects. Rust remains wire-compatible; full framework parity is not required in v1.

## References

[Eino ADK](https://www.cloudwego.io/docs/eino/core_modules/eino_adk/) · [LangGraph persistence](https://docs.langchain.com/oss/python/langgraph/persistence)
