# Architecture conformance — Torveth vs. the accepted baseline

**Date:** 2026-12-22
**Baseline:** `agentic-qa-architecture/` (Architecture Documentation Package
v0.1.0, 2026-12-20): `docs/architecture/overview.md`, ADR-001…005,
`docs/specifications/agent-runtime-protocol.md`,
`docs/specifications/core-data-model.md`. The repository copy of the
overview is slightly newer than the distributed summary (it adds the
Evaluation component, the gateways row, and gates G0–G5); this review
treats the repository copy as canonical.
**Implementation state:** `main` at `9f47bfc` (PR #23 merged), after PRs
#18 (execution gateway), #19 (hybrid evidence), #20 (agent intelligence),
#21 (verification closeout), and #22 (full integration + live e2e).

## Verdict

Torveth is a faithful, deliberately narrowed implementation of the
baseline. The hard architectural commitments — Go control plane,
Temporal-owned generic interpreter, polyglot gRPC runtime, SDK-first
plugins, hybrid local execution — are real and tested. The gaps sit
exactly where the baseline said "deferred" (Rust, cloud execution,
marketplace) plus two places where Torveth substituted fixture-grade
stand-ins behind the correct contracts (agent reasoning and general node
types). Nothing requires redesign: the pattern throughout is contract
first, fixture implementation behind it.

## Conformance by ADR

| Decision | Baseline | Torveth | Status |
| --- | --- | --- | --- |
| ADR-001 Go control plane | Go modular backend; Python remains runtime-only | `cmd/control` (serve/worker/gateway/enroll/provision/migrate), `internal/control`, migrations 001–009, workspace roles owner/editor/viewer | Met |
| ADR-002 Eino native Go agents | Eino ADK behind the runtime protocol; never the workflow engine | Boundary honored: framework objects never cross gRPC, only validated JSON (`internal/runtime/eino.go`). But the Eino runtime is a compose chain over an offline stub chat model — no ADK agent loop, tools, or provider calls | Contract met; real agent not yet present |
| ADR-003 Temporal orchestration | Generic Graph Workflow interpreter, immutable plan snapshots, idempotent activities | `RunDAGV4` is the current interpreter (V1–V3 preserved for replay), deterministic canonical ordering, approval as a Temporal Update gate bound to the whole plan hash, restart/replay and lost-acknowledgement tests green in the full race suite | Met — strongest area |
| ADR-004 Polyglot runtime | Go/Eino + Python/LangGraph first-class; Rust/Rig protocol-compatible later | Both workers journaled with conformance and lost-ack suites passing; LangGraph side is a `StateGraph` over `FakeListChatModel` (`contracts/langgraph_triage.py`). No Rust code — matches the deferral | Met within stated scope |
| ADR-005 SDK-first plugins | Go + Python SDKs v1; manifest, trust, permissions, events; no Temporal leakage | Both SDKs (`sdk/go`, `sdk/python/torveth_sdk`), manifest import/trust/export in Studio, config schemas, `StreamEvents` with sequence cursors, `Resume` RPC beyond the spec table. Event taxonomy is a free-form string (`STARTED`, `PROGRESS`, `COMPLETED`, …) rather than the baseline's specified enum | Mostly met; fix the event enum |

## Layer by layer

### Experience layer — partially met

One application exists: Workflow Studio. "Agent Studio" is the Components
surface (import/trust/export; authoring is code-first via SDKs, which the
baseline permits) and "Knowledge Hub" is the Intelligence surface
(models, credentials, knowledge sources, tool grants in
`frontend/src/intelligence.tsx`). Functionally covered; not separate
products.

### Control plane — met

Identity is operator-provisioned bearer tokens (no public signup; principals
can be disabled in SQL). This matches the baseline's open decision to
"select identity provider" later. Audit records, workspace-scoped
authorization, and the component/workflow registries all exist as
PostgreSQL tables.

### Graph semantics — intentionally narrower than baseline §2.2

The baseline lists ten node types (Agent, Tool, Knowledge Retrieval, QA
Execution, Condition, Parallel, Merge, Human Approval, Loop, Report).
Torveth implements a closed catalog of eleven fixture components
(`internal/graph/graph.go`): `spec`, `retrieve`, `filter`, `planner`,
`approval`, `generate`, `http`, `condition`, `triage`, `merge`, `report`.

- Approval — met, and stricter than the baseline (see below).
- Condition — verdict forwarder, not a bounded expression language; the
  baseline also leaves the expression language open.
- Merge — met (named ports, active inputs only, blocked when required
  input is missing).
- Report — met.
- Parallel — implicit through DAG dependencies; `RunDAGV4` schedules
  concurrently with canonical ordering.
- Loop — absent; the baseline calls bounded loops an extension point, so
  acceptable for alpha.
- **Tool — partial.** Tool access exists as server-side grants
  (`knowledge.query`, `model.complete`, `evidence.read`) enforced for the
  Phase-6 platform agents. Plugin workers cannot call the gateway
  directly in this phase (`docs/intelligence.md`).
- **Agent/QA-Execution — fixture-grade.** Planner, generator, and
  retrieval steps are deterministic fixture steps; with a model profile
  pinned they delegate to offline server-side intelligence agents that
  produce bounded summaries. The authoritative test case always comes from
  the graph inputs. Against the baseline's §7 first end-to-end workflow,
  generation and planning are summaries, not real test generation. This is
  the largest product gap.

### Execution layer — local met; cloud not started

The local runner matches the baseline closely: outbound-only TLS
connection, scoped revocable enrollment, environment-bound jobs claimed
exactly once, disconnect → `OUTCOME_UNKNOWN`, no reassignment, no silent
fallback (`docs/execution.md`). Two fidelity notes:

- The `pytest` adapter runs an embedded bounded status assertion; it does
  not execute user test suites.
- The `playwright` adapter renders a recorded observation as static HTML
  with JavaScript and secondary requests disabled (Chrome sandbox on; no
  OS-level isolation in the local adapters).

Cloud execution is contract/UI only — there is no enabled cloud service
and no fallback. Gate G3 as written ("test the same graph with a permitted
local target and cloud target") therefore cannot pass yet.

### Knowledge / model / tool gateways — built, offline-grade

Phase 6 (`internal/control/intelligence.go`, migration 009) provides
write-only credentials stored separately with SHA-256 fingerprints, a
usage ledger that records each agent call once per
`(workspace, run, node, agent)` and never double-charges across activity
retry or replay, budget denial before writes, keyword retrieval over
≤600-rune chunks with citations, and per-agent tool grants rechecked on
every activity. Documented limits (`docs/intelligence.md`): one
deterministic offline provider, no embeddings, token accounting is a
runes/4 estimate, plugin workers cannot call the gateway directly.

One divergence to resolve before any hosted deployment: credential secret
bytes currently live in the `credential_secrets` PostgreSQL table, where
the baseline requires a secret manager holding references only.

### Data model — met in flattened form

The 28 tables from migrations 001–009 cover the core entities. Where the
specification allowed a choice (normalized Node/Edge tables vs. a
validated snapshot), Torveth chose JSON graph snapshots on immutable
`versions` — a single source of truth, no conflicting representations.
NodeRun, Execution, Attempt, Approval, RetrievalTrace, and ArtifactLink
exist as records inside the run projection, `agent_outputs`, and worker
journals rather than as separate tables. Artifact bytes live in
PostgreSQL (`artifact_objects`, seven-day expiry), which the overview's
"object storage **or approved local storage**" wording accommodates for
alpha, with integrity digests and provenance metadata. Temporal
persistence is a separate database owned by the Temporal dev server, and
published versions are immutable; revocation is rechecked at dispatch
boundaries per the ownership model.

### Observability — the clearest unimplemented row

The baseline's decision table promises "OpenTelemetry-compatible
instrumentation." There is none: no OpenTelemetry, no metrics endpoint.
Correlation today is `X-Request-ID`, structured `slog` request logs, the
audit table, and the model usage ledger. Adequate for local alpha; a real
gap against the baseline.

### Deployment — process-based, not packaged

`make up` / `make sdk-up` build binaries and run a socket-only
PostgreSQL cluster (`scripts/local.py`); `compose.yaml` declares only the
PostgreSQL service. The baseline's Docker Compose evaluation stack with
separate API/worker/runner/gateway/cloud-worker services does not exist
yet.

## Gate scorecard

| Gate | Baseline evidence required | Status |
| --- | --- | --- |
| G0 Contracts | Graph and runtime examples validate; ownership reviewed | Met — see [architecture review](architecture-review.md). One item remains open: shared Go/Python fingerprint normalization vectors (decision 2) |
| G1 Durable core | Restart/replay, worker loss, retry deduplication, failed assertion vs. infrastructure error | Met — restart-at-approval, replay, lost-acknowledgement reconciliation, and verdict separation are covered by live integration tests |
| G2 Polyglot | Go and Python same canonical fixtures, structured result, cancellation, event recovery | Met at the protocol level for both fixture runtimes; unproven for real framework agents. Rust wire-compatibility is asserted by the proto, not demonstrated by a third client |
| G3 Hybrid | No inbound local exposure; explicit targets; local disconnect and no unauthorized fallback; cloud isolation reviewed | Half met — local side proven; cloud isolation absent (no cloud worker) |
| G4 QA evidence | Seeded scenarios with expected verdicts, provenance, redaction, artifact access | Met for seeded scenarios (verdicts, digests, masked/expired artifact handling) |
| G5 Private alpha | A second QA engineer imports a component, creates/runs a workflow, shares it without developer intervention | Not yet attempted; currently the binding constraint, since setup requires installing Go, Node, Python, PostgreSQL, and the Temporal CLI by hand |

Deferred items from the baseline are correctly absent: public Rust SDK,
marketplace, third-party public plugin publishing, billing, complex loops,
and the evaluation lab (there is no evaluator component kind in the
registry yet).

## Divergences that are stricter than the baseline

Worth promoting back into the ADR package as amendments:

1. **Approval binds the execution pin.** Approval covers the whole plan
   hash — graph, component and schema digests, configuration, execution
   pin (environment, target alias, mode, adapter), policy, and
   intelligence profile (`internal/control/plan.go`). Dispatchers
   revalidate before creating jobs or charging intelligence, and the
   runner gateway checks the request against the approved target, path,
   and expected status. The baseline required binding only to "the
   requested action."
2. **Lost-runner outcomes are never reassigned.** A claimed runner job that
   disappears becomes `OUTCOME_UNKNOWN` and is never re-dispatched,
   which is more conservative than the baseline's lease-reassignment
   language for runner jobs.

## Recommended order of attack

1. **Decide G3's fate.** Either build the isolated cloud worker
   configuration or formally re-scope the gate in the baseline; today the
   docs are honest but the gate is unpassable.
2. **One real agent behind the existing protocol.** An Eino ADK agent with
   a provider, or a LangGraph agent with checkpoints, to prove the
   suspension/resume path the protocol already defines (including a real
   `Resume`).
3. **Generalize the catalog.** Registry-backed Tool and QA-Execution node
   types so user pytest suites and real test generation can enter a graph
   — the baseline's §7 workflow depends on it.
4. **Fix the event enum.** Replace the free-form event-type string with
   the baseline's specified taxonomy (Started, Progress, Token,
   ToolCallStarted/Completed, ArtifactProduced, ApprovalRequested,
   Suspended, Completed, Failed, Cancelled) in the proto.
5. **Before any hosted deployment:** secret store for credentials,
   OpenTelemetry traces/metrics, object storage for artifacts, container
   packaging of the services. Monetization sequencing for these items is
   decided in [monetization](monetization.md).
6. **G5:** hand the stack to a second QA engineer and record where they
   stall.

Unchanged from the architecture review: the cross-language fingerprint
normalization vectors remain the one open G0 item, to be specified if a
Python-side admission fingerprint is ever introduced.
