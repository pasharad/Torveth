# Core data model — initial specification

**Version:** 0.1.0 (proposed) · **Date:** 2026-12-20

Logical model for a workspace-scoped platform; not executable SQL or a database migration. Identifiers are opaque globally unique strings (UUID/ULID choice deferred), timestamps UTC, schema revisions explicit. All tenant-owned rows carry workspace_id, and foreign keys/authorization MUST prevent cross-workspace references. Account tenancy/enterprise role design is deferred, not tenant isolation.

## 1. Entity relationships

```mermaid
erDiagram
  WORKSPACE ||--o{ PROJECT : contains
  WORKSPACE ||--o{ MEMBERSHIP : grants
  WORKSPACE ||--o{ COMPONENT : registers
  COMPONENT ||--o{ COMPONENT_VERSION : publishes
  PROJECT ||--o{ WORKFLOW : owns
  WORKFLOW ||--o{ WORKFLOW_VERSION : publishes
  WORKFLOW_VERSION ||--o{ NODE : defines
  WORKFLOW_VERSION ||--o{ EDGE : connects
  COMPONENT_VERSION o|--o{ NODE : pins
  WORKFLOW_VERSION ||--o{ RUN : executes
  RUN ||--o{ NODE_RUN : tracks
  NODE_RUN ||--o{ EXECUTION : dispatches
  EXECUTION ||--o{ EXECUTION_ATTEMPT : retries
  EXECUTION ||--o{ RUNTIME_EVENT : emits
  NODE_RUN ||--o{ ARTIFACT : produces
  NODE_RUN ||--o{ APPROVAL : awaits
  PROJECT ||--o{ KNOWLEDGE_SOURCE : connects
  KNOWLEDGE_SOURCE ||--o{ KNOWLEDGE_VERSION : indexes
  WORKSPACE ||--o{ RUNNER : enrolls
  PROJECT ||--o{ TEST_ENVIRONMENT : defines
```

## 2. Definition and registry records

| Entity | Key attributes and constraints |
|---|---|
| Workspace | id, owner, name, policy_revision; default personal workspace |
| Membership | workspace_id, principal_id, role; unique pair; authorization separate from UI |
| Project | id, workspace_id, name; testing scope and policy |
| Component | id, workspace_id, namespace, kind (AGENT/TOOL/EVALUATOR/TEST_RUNNER/control built-in), display_name; stable identity |
| ComponentVersion | component_id, semver, digest, manifest, input/output/config schemas, runtime requirements, trust_state; unique component+version, immutable after publication |
| Workflow | id, project_id, name, draft_revision, current_published_version_id |
| WorkflowVersion | workflow_id, revision, graph_schema_version, content_digest, graph_snapshot, validated_at; unique workflow+revision, immutable after publication |
| Node | workflow_version_id, node_key, component_version_id or built-in control kind, typed ports, config, target requirements, retry/policy references; unique version+node_key |
| Edge | workflow_version_id, edge_key, source_node/output_port, target_node/input_port, condition/mapping; endpoints must belong to same graph |
| ModelProfile | immutable revision of provider/model identity, capability flags, limits, credential_ref, routing/data constraints; no raw credentials |
| TestEnvironment | immutable revision of target endpoint/resource identity, local/cloud allowed profiles, policy, fixture references; default non-production target |

Drafts may be stored separately as editable graph documents. Node/Edge records are a logical representation of the published snapshot; choose normalized tables or validated JSON at implementation without maintaining conflicting sources of truth. Published versions cannot be overwritten. Removing a registry entry prevents new resolutions, but historical snapshots stay addressable subject to lawful retention; revoke unsafe execution independently.

## 3. Execution and evidence records

| Entity | Key attributes and constraints |
|---|---|
| Run | id, workflow_version_id, request_id, plan_digest, plan_ref, interpreter_version, temporal_workflow_id, temporal_run_id(s), state, started/finished_at, parent_run_id optional; unique workspace/request_id |
| NodeRun | id, run_id, node_key, iteration_key, status, input/output artifact refs, verdict summary; unique run+node+iteration |
| Execution | id, node_run_id, segment_number, component digest, target/runner assignment, idempotency_key, request_fingerprint, status, lease/fence, result_ref, checkpoint_ref, usage, timestamps; unique workspace/idempotency_key and node_run/segment |
| ExecutionAttempt | id, execution_id, attempt_number, worker identity, deadline, started/finished timestamps, outcome/error; unique execution+attempt_number |
| RuntimeEvent | execution_id, sequence, type, schema version, timestamp, redacted payload/ref; unique execution+sequence |
| Approval | id, node_run_id, execution_id optional, request_id, requested_action_digest, requesting identity, decision, approver, decision_time, expires_at; unique request_id; compare-and-set decision |
| Artifact | id, workspace_id, producing node/execution, immutable digest, schema/version, media_type, size, classification, storage location reference, retention, integrity state |
| ArtifactLink | artifact_id, related entity type/id, relationship (input/output/evidence/checkpoint/source); preserve provenance and validate ownership |
| Evaluation | id, subject run/node/artifact, evaluator version and config, metric, score/verdict, evidence refs, timestamp |
| TestResult | id, test_case_id/version or external stable reference, run/node, execution outcome, verdict, expected/observed safe summary, evidence refs, duration, target reference |

Large structured artifacts are stored externally. TestPlan/TestCase/TestSuite/Requirement/Defect/Evidence are typed domain artifacts initially, not a mandatory full test-management-system database. Define IDs, schema_version, source_refs, author/producer and created_at for every structured artifact. QA verdict enum: PASS, FAIL, SKIP, INCONCLUSIVE, NOT_RUN. Infrastructure failure is not PASS or FAIL; use INCONCLUSIVE or NOT_RUN with explicit reason. A report links test evidence and can contain a separate model-assisted analysis.

## 4. Knowledge, runner and policy records

| Entity | Key attributes |
|---|---|
| KnowledgeSource | id, project_id, provider type, configuration metadata/ref, ACL reference, status |
| KnowledgeVersion | source_id, immutable version/digest, indexed_at, source locator, freshness indicator |
| RetrievalTrace | run/node/execution, query reference or redacted summary, source/version/citation IDs, authorized principal, retrieval time |
| Runner | workspace_id, id, type LOCAL/CLOUD, identity ref, capabilities, supported runtimes/tools, allowed environments, build/version, last heartbeat, enrollment state |
| RunnerJob | execution_id, job_id, target_ref, assignment/lease/fence, resource budget, result status; stable logical dispatch key, idempotent completion |
| CredentialRef | id, workspace_id, provider/scope, secret-store locator, rotation state; no raw value |
| PolicyRevision | immutable workspace/project constraints, data classifications, allowed providers/network targets, approval requirements, budgets |
| AuditRecord | actor, action, resource ID, decision/result, timestamp, trace ID; append-only access-controlled record |

Store immutable references rather than copying all source documents and secrets. Revocation overrides a previously allowed snapshot at effect boundaries; snapshot reproducibility never grants stale authorization.

## 5. Lifecycle semantics

Run statuses: PENDING_START → RUNNING → WAITING_APPROVAL (and back to RUNNING), CANCELLING → CANCELLED, or terminal COMPLETED/FAILED/OUTCOME_UNKNOWN. A cancel race may end COMPLETED if all work already finished; report actual outcome. A run can be COMPLETED with failed test verdicts. WAITING_APPROVAL means no other runnable/in-flight work remains; if independent branches are still progressing, the run remains RUNNING while individual nodes wait.

NodeRun statuses: PENDING → READY → RUNNING → WAITING_APPROVAL (resume with a new segment) → SUCCEEDED/FAILED/CANCELLED/OUTCOME_UNKNOWN; SKIPPED for inactive branches, BLOCKED for unresolved required predecessor failures. Node status and runtime segment status differ; use the [runtime specification](agent-runtime-protocol.md) for segment states.

RunnerJob statuses: QUEUED → LEASED → RUNNING → terminal COMPLETED/FAILED/CANCELLED/OUTCOME_UNKNOWN; lost lease requires reconciliation before assigning another attempt that could duplicate an external effect.

Approval statuses: PENDING → APPROVED/REJECTED/EXPIRED/CANCELLED, exactly one terminal decision via conditional update. A decision is bound to the action digest and valid authorization, not a reusable generic permission. Retain the actor and time.

## 6. Ownership and consistency

| State | Authoritative owner |
|---|---|
| Published graph/component and policy versions | Application PostgreSQL |
| Global Workflow execution and waiting state | Temporal history |
| Run / NodeRun API view | PostgreSQL projection, reconciled against Temporal |
| Logical execution admission, attempt and result | Runtime/execution durable record (platform-backed or gateway-reconciled) |
| Agent checkpoint contents | Runtime's approved checkpoint store |
| Artifact bytes and hash | Approved object/local storage; application metadata points to it |
| Credentials | Secret manager; database holds references only |
| Knowledge/index/source ACL | Provider, accessed through Knowledge Gateway |

No cross-system distributed transaction is assumed. Use stable IDs, durable start intents, idempotent writes and reconciliation to close failure windows. Unique constraints protect registry version, run initiation, dispatch key, approval decision and runtime event sequence. Incomplete projection must not cause another external execution. Apply monotonic transitions except explicitly recorded recovery with new attempts/segments; record timestamps and reason. Never infer success from a missing error.

## 7. Query, retention and security

Proposed indexes: workspace+project+created_at; workflow+revision; run+state+started_at; node_run+node_key; execution+idempotency_key; execution+sequence; runner+last_heartbeat. Use scoped authorization and optional database row-level checks as defense in depth. Encrypt transport, stored secrets and appropriate sensitive artifacts; redact logs. Retention for raw prompts, outputs, screenshots, checkpoints and audit records is configurable; legal deletion requirements and policy may reduce historical reproducibility. Do not promise true replay of nondeterministic AI output.

## 8. Acceptance fixtures

- Publish a new component/workflow revision while an earlier run is in progress; earlier run stays pinned.
- Reject unauthorized workspace references, revoked credentials and mismatched artifact digest.
- Duplicate run request and runtime dispatch preserve identities; each attempt remains visible.
- Inactive branch SKIPPED, assertion FAIL but successful node, and invalid input FAILED are distinguishable.
- Approval decision is single-use; checkpoint incompatible after runtime upgrade is rejected.
- Local restricted evidence is referenced without copying bytes to cloud; access requires correct scope.
- Simulate projection lag and worker loss; reconcile without overwriting an immutable version or blindly repeating side effects.

See [architecture overview](../architecture/overview.md) and [runtime protocol](agent-runtime-protocol.md).
