# Agent Runtime Protocol — initial specification

**Version:** 0.1.0 (draft for review) · **Date:** 2026-12-20  
**Decision basis:** [ADR-004](../adr/0004-polyglot-agent-runtime.md), [ADR-005](../adr/0005-sdk-first-plugin-protocol.md)

This specification defines a proposed language-neutral contract, not production protobuf source or an implemented service. Normative words MUST, SHOULD and MAY describe intended behavior. The Go and Python SDKs are official in v1; Rust is protocol-compatible. Framework-specific serialized state and internal tool/assistant messages are not common protocol objects.

## 1. Participants and direction

Runtime Gateway (trusted platform client) calls a Runtime Worker service over authenticated gRPC. Workers may expose several registered components; they advertise features and supported artifact/checkpoint formats. Gateway mediates platform identity, access policy, dispatch, idempotency, events and cancellation. The worker MUST NOT call Temporal directly. The separate Execution Gateway dispatches actual QA jobs and local outbound connections; this protocol is not a local-runner enrollment or transport specification.

Programmatic Agents and Tools use the same component envelope. Go/Eino and Python/LangGraph adapters translate the SDK into their native lifecycle. Other frameworks are compatible if they conform to the wire contract and declared capabilities.

## 2. Versioning and transport

- Use protobuf service package `platform.runtime.v1` for the first stable major; this document is a prerelease design of it. Service API, manifest schema, component version, SDK version and worker build are distinct version axes.
- Negotiate protocol major/minor and required capabilities before execution. Incompatible major or missing mandatory feature MUST be rejected. Additive optional fields may be ignored; unknown required capabilities cannot.
- Protobuf field numbers MUST NOT be reused; reserve removed identifiers. Avoid incompatible changes in existing fields. Version event payloads and JSON Schemas.
- JSON Schema Draft 2020-12 is the proposed domain contract dialect; support an explicitly tested subset in the graph editor. Carry domain data as UTF-8 JSON bytes or an artifact reference in a protobuf envelope, not loss-prone framework objects. Validate content before use.
- Disable secret-bearing raw payload logging. Require authenticated encrypted transport and scoped worker identity in non-local development deployments. Each deadline is bounded by the platform run budget.

## 3. Logical RPC surface

| RPC | Exchange | Contract |
|---|---|---|
| Health | Unary | Serving readiness; no component secrets |
| Capabilities | Unary | Supported protocol versions, languages, component types, limits, resume and event features |
| GetManifest | Unary | Immutable component version + digest and descriptor |
| ValidateConfig | Unary | Schema/policy-independent config checks and field-level errors; platform still authorizes |
| Execute | Unary | Idempotently accept/start an execution segment; return execution handle/current status |
| GetExecution | Unary | Durable latest status, terminal result or suspension reference, last sequence |
| StreamEvents | Server stream | Replay retained events after sequence and follow live events; disconnect does not cancel execution |
| Cancel | Unary | Idempotent request; returns acknowledged/current state, not proof execution stopped |
| Resume | Unary | Resume a suspended execution after authorized decision; capability negotiated, idempotent segment dispatch |

The gateway MUST persist dispatch intent before a start; the worker MUST durably record admission before acknowledging acceptance, or use a platform-backed durable store with equivalent guarantees. Long execution is not coupled to a single streaming connection. Health/readiness is distinct from transport liveness.

## 4. Component manifest (illustrative YAML)

```yaml
apiVersion: platform.example/v1alpha1
kind: Agent
metadata:
  id: qa.test-planner
  version: 1.0.0
  name: Test Planner
  digest: "sha256:<package-digest>"
spec:
  runtime:
    language: go
    framework: eino
    sdkCompatibility: ">=1.0.0 <2.0.0"
    requiredCapabilities: [structured-output, cancellation]
    entrypoint: test-planner
  schemas:
    input: schemas/requirement.json
    output: schemas/test-plan.json
    config: schemas/config.json
  modelProfile: qa-reasoning
  knowledgeProviders: [product-docs]
  tools: [knowledge.query]
  permissions:
    network: restricted
    credentialRefs: []
  limits:
    timeoutSeconds: 120
    maxModelCalls: 6
    maxToolCalls: 10
    maxOutputBytes: 65536
```

Manifest is descriptive and cannot grant privileges. The platform resolves the digest by canonical package bytes excluding the digest/signature field itself (exact archive canonicalization to be standardized); validates semantic version, schemas, required features, dependency locks and entrypoint; records trust/approval separately. Use the same envelope for Tool and Evaluator with appropriate capability and model fields. No inline credentials.

## 5. Execution identity and request

| Field | Type / required | Semantics |
|---|---|---|
| protocol_version | major/minor / yes | Negotiated version |
| workspace_id, project_id | string / yes | Scoped identity established by authenticated gateway |
| run_id, node_run_id | string / yes | Platform domain identifiers |
| execution_id | string / yes | Stable ID for one logical execution segment |
| attempt_id | string / yes | Unique dispatch attempt, changes on transport/work retry |
| idempotency_key | string / yes | Stable for retry of same segment; scoped to workspace |
| component_ref | id, version, digest / yes | Exact registered artifact |
| input | JSON bytes or ArtifactRef / yes | Schema-validated value |
| config | JSON bytes or ArtifactRef / yes | Immutable resolved non-secret settings |
| model_profile_ref | immutable reference / conditional | For model-using components |
| target_ref | immutable environment/runner pool reference / yes | No implicit local/cloud substitution |
| policy_context_ref | opaque scoped authorization reference / yes | Revalidated at effects; not an authority asserted by plugin |
| credential_refs | repeated opaque references / optional | Only authorized, resolved via broker |
| limits | deadline, max calls, output size, resource budget / yes | Intersection of requested and policy limits |
| trace_context | validated propagation metadata / optional | Correlation; not authentication |

The server compares a canonical semantic request fingerprint for the same idempotency key (exclude attempt ID, trace metadata and refreshed transport credentials). A repeat with identical semantics MUST return existing state or result without starting the effect again. A conflicting request MUST return a conflict. Persist unique admission and use lease/fencing semantics for worker ownership. If an effect may have happened but cannot be reconciled, return OUTCOME_UNKNOWN and block automatic replay of that effect. At-least-once delivery is assumed, never exactly-once side effects.

## 6. Status and outcome

Execution segment states:

```mermaid
stateDiagram-v2
  [*] --> ACCEPTED
  ACCEPTED --> RUNNING
  ACCEPTED --> CANCEL_REQUESTED
  RUNNING --> SUCCEEDED
  RUNNING --> SUSPENDED
  RUNNING --> FAILED
  RUNNING --> OUTCOME_UNKNOWN
  RUNNING --> CANCEL_REQUESTED
  CANCEL_REQUESTED --> CANCELLED
  CANCEL_REQUESTED --> SUCCEEDED: completed before stop
  CANCEL_REQUESTED --> FAILED
  CANCEL_REQUESTED --> OUTCOME_UNKNOWN
  SUSPENDED --> [*]
  SUCCEEDED --> [*]
  FAILED --> [*]
  CANCELLED --> [*]
  OUTCOME_UNKNOWN --> [*]
```

SUSPENDED ends the current segment; the logical NodeRun is waiting. Resume creates a new segment execution_id and idempotency key, referencing the checkpoint, prior segment and unique approval ID. A duplicate resume MUST return the same new segment; it MUST NOT resume two copies of the checkpoint. Suspension is supported only if checkpoint persistence and runtime compatibility are guaranteed and advertised.

A terminal result includes execution_id, final state, normalized output or artifact reference (schema validated for SUCCEEDED), error if applicable, artifact references, usage summary, timestamps and last event sequence. QA verdict is separate from runtime state: a SUCCEEDED runtime can return a FAIL test result. An invalid output is a failure, not a valid test verdict.

Cancellation is cooperative with a bounded grace period. Acknowledgment only means cancellation requested. The runtime SHOULD stop or terminate isolated work where safe, close outstanding resources, and report confirmed terminal state. If side effects are unverifiable, use OUTCOME_UNKNOWN. Do not equate transport disconnect with cancellation.

## 7. Event envelope and recovery

Every event has event_id, execution_id, monotonically increasing sequence starting at 1 per segment, occurrence timestamp, event type, payload schema version and bounded sanitized payload or reference. Supported types:

- STARTED, PROGRESS, TOKEN_DELTA (optional), TOOL_CALL_STARTED, TOOL_CALL_COMPLETED
- ARTIFACT_PRODUCED, APPROVAL_REQUESTED, SUSPENDED
- COMPLETED, FAILED, CANCEL_REQUESTED, CANCELLED, OUTCOME_UNKNOWN

Delivery may duplicate events. Deduplicate by (execution_id, sequence). Persist lifecycle, tool-effect and evidence events before acknowledging; token/progress samples may be coalesced or dropped with explicit gap/replay semantics. StreamEvents(execution_id, after_sequence) replays retained events with greater sequence. If requested history is no longer retained, return an explicit gap with minimum available sequence; client retrieves GetExecution and indicates incomplete stream. Terminal state is authoritative even when event streaming fails. Apply backpressure and size limits; do not write token streams to Temporal history. Never expose raw private model reasoning or secret values.

## 8. Artifacts, checkpoints and approval

ArtifactRef = artifact_id + version/digest + media_type + size + scoped location reference (not a public URL); optional producer and classification. Access is checked on dereference. Sensitive local artifacts remain local unless approved export exists.

CheckpointRef includes artifact reference, runtime family/build, framework version, checkpoint format, component digest and input fingerprint. Persist before returning SUSPENDED, protect as sensitive state and enforce retention. Resume request includes new segment identity, prior execution ID, checkpoint reference, verified approval reference, scoped decision payload and refreshed authorization. A rejected/expired approval cancels or routes per graph policy, not an unrestricted resume. Runtime rechecks side-effect authorization. A checkpoint that cannot be read safely fails without guessing or silently restarting.

## 9. Errors and retry rules

| Normalized category | Default policy |
|---|---|
| INVALID_INPUT / INVALID_CONFIG / OUTPUT_SCHEMA_INVALID | No infrastructure retry; surface validation issue |
| UNSUPPORTED_CAPABILITY / VERSION_MISMATCH | Reject before start |
| PERMISSION_DENIED / BUDGET_EXCEEDED | Stop; no automatic retry |
| TRANSIENT_UNAVAILABLE / RATE_LIMITED | Bounded retry only with stable key, deadline and safe effect handling |
| EXECUTION_TIMEOUT | Reconcile before retry; classify confirmed timeout separately from unknown outcome |
| CANCELLED | Stop; no automatic retry |
| OUTCOME_UNKNOWN | Reconcile or authorized manual decision, no blind replay |
| INTERNAL | Redacted error; retry only when explicitly classified safe |

Use gRPC status for transport/admission errors (e.g. INVALID_ARGUMENT, UNAUTHENTICATED, ALREADY_EXISTS for conflicting keys, UNAVAILABLE). A successful GetExecution returns the persisted domain status even if execution failed. Transport error does not prove execution failed. Error details include stable code, sanitized message, retryability and correlation reference; never raw credentials or uncontrolled exception dumps.

## 10. SDK and conformance

Go and Python SDKs provide a stable, framework-neutral developer interface: manifest, validation, invocation context, structured input/output, model/tool/knowledge gateway clients, event emitter, artifact writer, cancellation signal and local fixture runner. They do not expose Temporal internals. Rust interoperability uses generated protobuf bindings or its own compatible transport client.

Canonical fixtures must include schema-valid/invalid outputs, unsupported capability, parallel graph components, duplicate Execute and Resume, lost acknowledgement, ordered/replayed events, cancellation race, tool permission denial, runtime restart, budget exhaustion and failed QA verdict. Tests compare normalized semantic outcomes, not exact nondeterministic LLM text. Pin framework versions after a PoC; finalize protobuf field numbers, numeric limits, enrollment and checkpoint backend separately.

## References

[gRPC documentation](https://grpc.io/docs/) · [Protocol Buffers](https://protobuf.dev/) · [JSON Schema](https://json-schema.org/) · [core data model](core-data-model.md)
