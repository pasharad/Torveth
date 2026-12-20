# Architecture overview

**Status:** accepted architectural direction; proposed implementation design  
**Revision:** 0.1.0 | **Date:** 2026-12-20

## 1. Purpose and scope

The platform lets individual QA engineers create, run, observe and share reusable knowledge-aware testing workflows using visual composition. It is an open ecosystem by architecture, not a commitment to a specific source-code license. It must support self-hosted use and both local and cloud execution. Initial scope is authorized functional QA of systems under test, not a general CI replacement or unlimited arbitrary-code hosting service.

Use real test tooling for deterministic assertions; use Agents for tasks that benefit from language reasoning, such as requirements analysis, test planning and failure triage. Neither an LLM's assertion nor a generated report is proof of a successful test. Preserve the underlying results and evidence.

### Quality attributes

- Extensibility: versioned contracts independent of frameworks, with two official SDKs initially.
- Durability: a completed workflow step is not rerun merely because orchestration restarts.
- Traceability: every run identifies its graph, component versions, input provenance, execution target and evidence.
- Control: permission checks, bounded execution, explicit approvals for sensitive actions, cancellation.
- Portability: equivalent functional workflow semantics locally and in the cloud, subject to capabilities and permitted data movement.
- Operability: explicit retry/reconciliation semantics, structured events and a minimum number of deployable services.

## 2. Logical architecture

```mermaid
flowchart TD
  UI["Studio · React / TypeScript"] --> API["Go Control Plane"]
  API --> PG[("Application PostgreSQL")]
  API --> T["Temporal service"]
  T --> ORCH["Go graph interpreter worker"]
  ORCH --> ACT["Activity workers"]
  ACT --> RT["Runtime Gateway"]
  RT --> GO["Go runtime · Eino"]
  RT --> PY["Python runtime · LangGraph"]
  RT -. future .-> RS["Rust-compatible runtime"]
  ACT --> EX["Execution Gateway"]
  GO --> EX
  PY --> EX
  EX --> LOCAL["Local runner · outbound authenticated link"]
  EX --> CLOUD["Isolated cloud runner"]
  GO --> MG["Model / Tool / Knowledge gateways"]
  PY --> MG
  MG --> K["Knowledge providers"]
  MG --> M["Allowed model providers"]
  MG --> EX
  LOCAL --> ART[("Artifact store · policy scoped")]
  CLOUD --> ART
  RT --> ART
  T --> TP[("Temporal persistence")]
  ACT --> EV["Events / projections / traces"]
  EV --> PG
  API --> EV
```

The diagram is logical rather than a required microservice topology. A gateway can begin as a Go module. A separately executing worker/runtime does not own platform-wide workflow state.

| Boundary | Owns | Excludes |
|---|---|---|
| Studio | Visual graph editor, agent and knowledge configuration, run inspection | Direct job execution or Temporal code generation |
| Go Control Plane | Identity, workspace, registry, validation, compilation, run API, policy, projection queries | Arbitrary plugin execution |
| Temporal + interpreter | Durable graph lifecycle, dependencies, branch decisions, approvals, retries and cancellation | Direct network/LLM calls inside Workflow code |
| Runtime Gateway | Dispatch, authentication, execution identity, capability negotiation, event normalization | Reasoning loops or graph scheduling |
| Agent Runtime | Internal model/tool loop, structured response, local checkpoint | Global graph or approvals authorization |
| Execution Gateway and runners | Job admission, environment binding, test execution, artifact collection | LLM reasoning or global orchestration |
| Knowledge / model / tool gateways | Authorized retrieval, provider policy, usage budgets, tool execution mediation | Unrestricted credentials or cross-workspace access |
| Evaluation | Versioned evaluation criteria, scoring and evidence links | Replacing deterministic test results with LLM opinion |

The existing QA Knowledge Graph, agentic-QA-team and agent-eval are candidates for provider/adapter integration, subject to source review, ownership and permission. The core must not require them or any proprietary internal data.

## 3. Workflow definition and execution

A graph is platform-owned, versioned data: nodes, typed ports, directed edges, mappings, conditions, control nodes and immutable component version references. A draft can be edited; publishing validates and freezes an immutable WorkflowVersion. Starting a run resolves execution profiles and component versions to an immutable execution plan. There is one generic graph interpreter rather than a new compiled Temporal Workflow function for each user graph.

### Semantics (v1 proposals)

- Graph must be acyclic; reject cycles, unknown components, invalid ports, missing required arguments, incompatible schemas, ambiguous multiple writers and unreachable nodes. Conditions are pure bounded expressions over recorded inputs, never arbitrary code.
- A node is ready after required active predecessors have completed and inputs validate. Exclusive condition edges mark inactive successors SKIPPED where no other active predecessor can supply required inputs. A merge consumes active inputs only with explicit named ports; missing required active input blocks or fails validation. No implicit last-writer-wins merging.
- Parallel scheduling uses stable node/edge ordering to produce deterministic Temporal commands. The interpreter expresses dependency, readiness and cancellation through Temporal-safe primitives; external effects occur only in Activities.
- Human Approval is a durable gate, not a blocking RPC or a worker held for hours. An authorized approval decision is delivered with a unique request ID; reject duplicates and stale decisions. Rejection follows a configured safe branch or ends the run.
- Outer DAG remains acyclic. Bounded Loop and sub-workflow nodes are extension points, not required for initial alpha. Internal Agent loops remain within the runtime with explicit budgets.
- A failing assertion is a valid QA verdict, not an infrastructure exception. A node may complete with TestResult.FAIL and route to triage. Invalid schema, denied access, timeouts and unavailable runners are execution errors.
- Start, pause at explicit gates, resume and cancel are explicit state transitions. General arbitrary mid-operation pause is out of scope. Rerunning a workflow creates a new run; a retry uses the same logical operation identity.

```mermaid
sequenceDiagram
  participant U as Studio
  participant A as Control Plane
  participant T as Temporal interpreter
  participant R as Runtime Gateway
  participant E as Runner
  participant S as Artifact Store
  U->>A: Start published graph
  A->>T: Start immutable execution plan
  T->>R: Agent Activity / Execute
  R-->>T: TestPlan artifact reference
  T-->>U: Approval pending (via projection)
  U->>A: Approve unique request
  A->>T: Authorized Update
  T->>E: Test Activity / dispatch
  E->>S: Save test result and evidence
  E-->>T: Result summary + artifact reference
  T->>R: Triage Activity
  R-->>T: Report reference
  T-->>A: Final run state via projection
```

### Durable execution and retries

Temporal is authoritative for the global orchestration lifecycle. Application PostgreSQL holds domain configuration and a query-oriented run projection. Record run intent before start; use a stable Temporal Workflow ID and reconcile pending starts to avoid duplicated runs. Activities update projections through idempotent writes; UI may briefly lag. Rebuild or reconcile projections from authoritative records.

Temporal replay requires deterministic Workflow code; move database queries, network, model calls, wall-clock operations and external effects into Activities. Use supported Workflow-safe time, concurrency and versioning APIs. Store graph/plan version and interpreter version and retain compatible workers or use supported versioning mechanisms when deploying changes. Keep large payloads, logs and checkpoints out of Temporal history; pass scoped artifact references and small results. Bound history and evaluate Continue-as-New only at safe boundaries if required later.

At-least-once delivery is assumed. The stable execution key for a logical operation is distinct from attempt identity; retry only transient errors and reconcile uncertain external effects before rerunning. For long-running work, an Activity dispatches once and heartbeats while polling the durable execution record; worker recovery uses the same logical identifier. Durable approval/suspension returns from an Activity and waits in the Workflow.

## 4. Runtime and runner architecture

Go/Eino and Python/LangGraph implement the same contract; Rust is protocol-compatible without an official v1 SDK. Agent-specific framework objects never cross the boundary. Runtime workers implement start, status, event stream, cancel and capability-negotiated resume. Framework checkpoints are opaque, scoped and versioned; only compatible workers can resume them. Agent-specific tools and model access go through authorized gateways. A runtime may wrap an existing framework rather than expose it publicly.

An Execution Runner is different: it actually runs HTTP test requests, pytest, Playwright or other approved operations. It receives a scoped job from the Execution Gateway with an environment binding, resource limits, deadline and allowed tool capabilities. It returns structured test verdicts and artifact references. Local runners connect outbound, authenticate with revocable scoped identity, negotiate capabilities, and receive only authorized jobs; no inbound public port is required. Private local artifacts may remain local, represented by authorized references rather than uploaded bytes.

Cloud execution initially uses an isolated controlled worker, with quotas, restricted credentials, dedicated scratch storage and controlled network access. Arbitrary third-party workloads are disabled until an adequate isolation and security review. Docker packaging is useful but alone is not a sufficient trust boundary for hostile multi-tenant code.

## 5. Data and security boundaries

See [core data model](../specifications/core-data-model.md) and [runtime protocol](../specifications/agent-runtime-protocol.md).

- PostgreSQL application store: workspace-scoped definitions, versions, policies, job metadata, approvals, durable execution records and run projections.
- Temporal persistence: independent service-owned history and internal workflow state. Do not query or modify its tables directly.
- Object storage or approved local storage: evidence, artifacts, checkpoints and sizable structured results. Enforce scoped references, integrity metadata, retention and deletion.
- Secret store: values separate from metadata; inject only narrowly scoped credentials into authorized contexts. No values in manifests, UI events, workflow history or exports.
- Knowledge: source ACLs checked at retrieval, document/version citations returned. Treat source content and model/tool output as untrusted data; do not allow it to override policies.
- Policy: authorization enforced by server/gateway/runner, not by an Agent prompt. Validate host/network targets, enforce budgets and require approval for sensitive writes. Protect test targets and avoid accidental production access.
- Data residency: local execution does not imply local model inference. Explicit data egress policy governs retrieval, model calls, evidence transfer and cloud fallback. Never silently reroute a private job to cloud.
- Observability: correlated run/node/execution IDs, structured redacted events, OpenTelemetry-compatible traces; token/cost and duration accounting. Event delivery is not authoritative state.

## 6. Deployment baseline

Start with a modular Go API/control plane, separate Go Temporal worker, Go runtime worker, Python runtime worker, Execution Gateway/local runner and one isolated cloud worker configuration. Use React/TypeScript/Vite and a graph editor library in Studio; keep graph format independent of UI library. PostgreSQL and Temporal persistence are separate logical databases/roles. Use Docker Compose for a development/self-hosted evaluation stack; production identity, network isolation, tenancy, backup/restore and availability need separate validation. Redis is optional, not a required baseline dependency.

## 7. MVP boundary and gates

Initial workflow: specification + knowledge retrieval → planner → QA approval → generate API tests → deterministic execution → failure analysis → evidence report. Both Go and Python components must participate; test the same graph with a permitted local target and cloud target. Rust protocol compatibility means a non-Go/Python client can implement the transport; a complete Rig integration and official Rust SDK are deferred.

In scope: graph editor, immutable versions, typed ports, finite DAG, execution monitor, approval, cancellation, retry, Go/Eino and Python/LangGraph adapters, SDKs, import/export with manifest, document/provider retrieval, HTTP/API runner plus one approved test-script integration. Deferred: public marketplace, billing, advanced collaboration/RBAC, unrestricted plugin hosting, full mobile/cloud browser farm, complex loops, full evaluation lab.

| Gate | Evidence before passing |
|---|---|
| G0 Contracts | Graph and runtime examples validate; acceptance and ownership reviewed |
| G1 Durable core | Restart/replay, worker loss, retry deduplication, failed assertion vs infrastructure error |
| G2 Polyglot | Go and Python same canonical fixtures, structured result, cancellation and event recovery |
| G3 Hybrid | No inbound local exposure; explicit targets; local disconnect and no unauthorized fallback; cloud isolation reviewed |
| G4 QA evidence | Known seeded test scenarios with expected verdicts, provenance, redaction and artifact access |
| G5 Private alpha | A second QA engineer imports a component, creates/runs a workflow and shares it without developer intervention |

## 8. Open decisions

Pin versions after a compatibility spike, select identity provider/secret store, set sandbox technology and data retention, finalize expression language and schema compatibility algorithm, define local runner enrollment, approve checkpoint store and deployment topology. Establish quantitative performance and user-value targets against real workflows. Those are implementation decisions, not accepted third-party guarantees.

## 9. References

- [Temporal Workflow definition](https://docs.temporal.io/workflow-definition), [Go workflow versioning](https://docs.temporal.io/develop/go/workflows/versioning), [Activity semantics](https://docs.temporal.io/activities), [Go message passing](https://docs.temporal.io/develop/go/workflows/message-passing).
- [Eino ADK](https://www.cloudwego.io/docs/eino/core_modules/eino_adk/), [Eino Runner and checkpoints](https://www.cloudwego.io/docs/eino/core_modules/eino_adk/agent_extension/).
- [LangGraph persistence](https://docs.langchain.com/oss/python/langgraph/persistence).
- [ADR index](../adr/README.md).
