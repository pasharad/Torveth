# Agentic QA Platform — architecture documentation

**Revision:** 0.1.0 · **Date:** 2026-12-20 · **Scope:** private-alpha architecture baseline

This documentation-only package is intended to be copied into the root of a repository. The product is deliberately unnamed. The five ADRs record the accepted direction; detailed interface, persistence and operational choices are proposed initial specifications, subject to proof-of-concept and review.

## Reading order

1. [Architecture overview](docs/architecture/overview.md) — system boundaries, workflow semantics, deployment and delivery gates.
2. [ADR index](docs/adr/README.md) — decisions and consequences.
3. [Runtime protocol v0.1](docs/specifications/agent-runtime-protocol.md) — implementable interface semantics without application code.
4. [Core data model v0.1](docs/specifications/core-data-model.md) — entities, invariants, lifecycle and storage ownership.

## Accepted baseline

| Area | Decision |
|---|---|
| Product | Extensible visual agentic QA ecosystem; individual QA engineers first |
| Control Plane | Go; modular monolith initially |
| Workflow orchestration | Temporal, with platform-owned versioned DAG interpreter |
| Agent runtimes | Polyglot: Go/Eino, Python/LangGraph; Rust wire compatibility |
| Plugin ecosystem | SDK-first; official Go and Python SDKs in v1 |
| Transport | Versioned gRPC / Protocol Buffers; JSON Schema for domain values |
| Execution | Hybrid: local runner and isolated cloud worker |
| Persistence | PostgreSQL, separate Temporal persistence, artifact/object storage |
| Knowledge & evaluation | Provider adapters, traceable retrieval, evidence-backed evaluation |

No implementation, dependency installation, infrastructure provisioning, repository commit or public publication is included.

## Decision procedure

ADRs are immutable records of accepted decisions. Amend via a new ADR that supersedes the older one, rather than silently rewriting history. Specifications can evolve with explicit compatibility and version notes. Acceptance of an architectural direction does not certify third-party framework compatibility, sandboxing or production readiness; the overview lists the necessary validation gates.
