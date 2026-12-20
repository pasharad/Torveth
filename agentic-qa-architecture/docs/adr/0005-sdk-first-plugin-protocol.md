# ADR-005: SDK-first Plugin ecosystem and Runtime Protocol

**Status:** Accepted | **Date:** 2026-12-20  
**Related:** [ADR-004](0004-polyglot-agent-runtime.md), [runtime protocol](../specifications/agent-runtime-protocol.md)

## Context

An ecosystem needs consistent third-party component definitions, portable schemas, runtime lifecycle and developer tooling. Users should not depend on internal Temporal, Eino or LangGraph APIs to compose reusable components.

## Decision

Publish official Go and Python SDKs in v1. Use versioned gRPC with Protocol Buffers for the runtime boundary and JSON Schema for domain-value contracts. SDKs wrap transport, lifecycle, context, artifacts, cancellation, tooling, manifest validation, local testing and normalized events. The protocol is independently versioned and language-neutral; Rust can implement it, but a first-class Rust SDK is deferred.

A component package carries a manifest, immutable version, digest, typed input/output schemas, required runtime and SDK capability range, dependencies, entrypoint, requested privileges and resource requirements. Platform admission validates these against workspace policy. Import/export does not automatically execute packages. Package publisher identity, provenance and approval are distinct from component metadata; public registry and untrusted execution are deferred.

MCP is an optional tool/knowledge adapter surface, not the Agent Runtime Protocol, nor a substitute for workflow state or policy.

## Alternatives

- In-process dynamic plugins: lower latency, but runtime coupling and unsafe trust model.
- REST/JSON only: accessible, but gRPC is preferred for typed cross-language contracts and streaming.
- Container-only contract: useful packaging/isolation, but insufficient semantic contract for SDKs, schemas, resume and error behavior.
- Public all-language SDKs in v1: unnecessary maintenance burden before adoption.

## Consequences

- Requires stable protocol evolution, version negotiation, cross-language tests and well-defined event/resume semantics.
- Independently deployed workers can use the same public component model.
- SDK ergonomics and plugin trust require continuous investment; neither gRPC nor SDKs provide a sandbox.
- Secrets are injected through scoped references, never in packages or graph exports.

## Verification

Both SDKs register an Agent and a Tool, validate a manifest, run a canonical execution, reattach to an event stream, and return a structured result. Reject incompatible major versions, malformed schemas, unsupported capabilities, forged identity and unauthorized permissions. Import/export pins versions and digests and does not auto-run.

## References

[gRPC documentation](https://grpc.io/docs/) · [Protocol Buffers](https://protobuf.dev/) · [JSON Schema](https://json-schema.org/)
