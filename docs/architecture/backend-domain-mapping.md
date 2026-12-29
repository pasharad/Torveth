# Backend Domain Mapping — Torveth
**Status:** Backend assignment — v1.0
**Date:** 2026-12-29
**Input authority:** `00-Domain-Model-Specification.md`, `01-Product-Requirements-Document.md`, `03-Backend-Agent-Brief.md`
**Repository evidence base:** branch `origin/main`, commit `e7f7846` (recon performed on `906a7f7` / `milestone/figma-product-screens`, since merged to main as #36)

## 1. Current backend at a glance

- **Stack:** Go 1.25 control plane, PostgreSQL (pgx), Temporal orchestration, HTTP/JSON + SSE API (`docs/control.openapi.yaml` v0.7.0), mTLS HTTPS runner gateway. No framework swap is proposed; the stack meets every documented requirement (see ADR-001).
- **Binaries:** `cmd/control` (serve/worker/migrate/provision/gateway/enroll), `cmd/runner` (outbound mTLS worker runner with `http`, `pytest`, `playwright` adapters).
- **Key packages:** `internal/control` (API, store, migrations 001–015, dispatch/reconcile/gateway), `internal/fixture` (`RunDAGV3`/`RunDAGV4` workflows + activities), `internal/graph` (compile/validate), `internal/steps` (closed step catalog + typed JSON Schemas), `internal/runtime` (standalone gRPC runtime worker fixture + bbolt journal), `internal/runner` (runner client).
- **Persistence discipline:** forward-only checksummed migrations (`internal/control/migrations`, one transaction under lock); history tables are protected by `reject_change()` triggers (`runs`, `versions`, `components`, `audit`, `artifacts`, `step_outputs`).

## 2. Canonical entity → current implementation

| Canonical entity (Domain Model §3) | Current implementation | Classification |
|---|---|---|
| **Workspace** | `workspaces` table (`migrations/001_identity.sql`), membership + roles in `members` (`owner`/`editor`/`viewer`/`removed`, 004) | Existing and compliant |
| **Project** | `projects` (`001`, +`description` 005); owned by workspace, owns runs/workflows | Existing and compliant |
| **Task** | **None.** Runs start directly against a project + workflow version (`internal/control/start.go`, `runs` table has no Task FK). `scenario` text is the closest hint of a subject under test. | Missing/new |
| **Workflow** | `drafts` (graph jsonb + revision CAS, `002_registry.sql`); editable, named, project-scoped. Includes Autosave-equivalent via draft PUT and explicit `revision` checkpoints. | Existing and compliant (needs Project-link to Task-facing flows only at run start) |
| **Workflow Version** | `versions` (immutable via `reject_change` trigger, digest, component pin, `agent_pins`, `config`). Publish from draft revision (`publish.go`). | Existing and compliant |
| **Workflow Run** | `runs` (immutable, `UNIQUE(workspace,request_key)` idempotency) + `projections` (state machine `PENDING_START/RUNNING/WAITING_APPROVAL/CANCELLING/COMPLETED/FAILED/CANCELLED`) + `run_events` (observed transitions) + Temporal execution (`dispatch.go`, `reconcile.go`). | Existing but needs extension (Task binding, Cycle binding, run-level timeout/retry policy fields, cancellation reason/actor) |
| **Test Cycle** | **None.** No table, type, or route. | Missing/new |
| **Test Case** | Only as ephemeral typed step output: `TestCase{Target,Method,Path,Expected}` (`internal/fixture/workflow.go:46`), `SuiteCase`/`ExecutedCase`/`CaseResult` (`internal/fixture/v4_types.go`), `test-suite-v1.json` schema, `cases.csv` export. Not persisted as a reusable Project asset. | Missing/new (schema content reusable) |
| **Test Suite** | Only as typed step output `TestSuiteOutput` + `test-suite-v1` schema. No table, no versioned membership. | Missing/new |
| **Test Execution** | Implicit: a `test-executor` node produces an `execution-v1` typed output and a `jobs` row. No logical-execution entity binding a Test Case version to a Run. | Missing/new (naming/semantics partially exist) |
| **Test Attempt** | **None as product entity.** `Attempt` exists only as Temporal/gateway lease concept (`internal/fixture/gateway.go` `AttemptId`, `worker.go` idempotency keys) — transient, not the Domain Model's durable Attempt. | Missing/new |
| **Evidence** | `artifacts`/`artifact_objects` (job-scoped, ≤512 KiB, 7-day expiry, immutable) + `Evidence{Actual,Verdict,BodyDigest}` embedded in node reports (`v4.go:428`) + `evidence.read` tool grant. No first-class Evidence entity with precise association beyond job scope; no policy field (Required/Recommended/Not Required). | Existing but needs extension |
| **Failure** | Failed node reports and `analysis-v1` typed output from the `failure-analyzer` step; triage plugins (`internal/runtime/triage.go`). No persisted Failure record with precise scope, classification state, or classification history. | Existing but needs extension |
| **Failure Classification** | `analysis-v1` schema defines classification values; no persistence of proposal/confirmation/history. | Existing but needs extension |
| **Defect** | **None.** No entity, route, or external mapping. | Missing/new |
| **QA Decision** | Workflow approval decisions exist (`Approval{ID,Test,Decision,OutputDigest,Actor,Reason,DecidedAt}`, `decide.go`, `POST /runs/{run}/decisions`) — these are in-workflow approval gates, **not** the QA Decision entity targeting Task/Cycle. No recommendation→human-confirmation flow. | Missing/new (approval mechanics reusable) |
| **Waiver** | **None.** | Missing/new |
| **Agent Team** | **None.** Individual `agents`/`agent_versions` exist (data-not-code, per-node pins). No team composition, roles, authority scoping. | Missing/new (builds on `agents`) |
| **Actor** | `principals` (human, bearer-token hash) and `agents` (AI). Audit records `actor uuid` → principals; AI actions are not distinguishably attributed in `audit`. | Existing but needs extension (actor type) |
| **Agent (AI)** | `agents` + immutable `agent_versions` (instructions, model profile, tool grants, output schema) pinned per node at publish (`013_agents.sql`, `agent_pins`). | Existing and compliant |
| **Step Type** | Closed catalog in `internal/steps/catalog.go` (incl. `test-plan-creator`, `test-case-creator`, `test-executor`, `failure-analyzer`, `report-writer`, `knowledge-retrieval`); agent step types constrained by CHECK in `agents` table. | Existing and compliant |
| **Environment / Runner** | `qa_targets`, `environments`, `runners` (007); mTLS gateway leases/heartbeat; `jobs` with lease expiry and `OUTCOME_UNKNOWN`. | Existing and compliant |
| **QA Report** | Embedded in `projections.report` jsonb and `step_outputs` (`report-v1`). Report-as-snapshot with scope/sections/export is not present. | Existing but needs extension |
| **Model Profile / Intelligence** | `credentials` + encrypted `credential_secrets` (009/011/012), `model_providers`, `model_profiles`, `model_usage`, `knowledge_*`, `tool_grants`. Personal-vs-workspace profile separation not present (all workspace-scoped). | Existing but needs extension (personal profiles) |

## 3. Run/execution state and correctness today

- Run start requires `Idempotency-Key` (`start.go:54` + `UNIQUE(workspace,request_key)`); duplicate identical submissions replay the same run; conflicting ones return 409. ✓
- Runs bind to immutable `versions` (FK `runs(workspace,project,version) REFERENCES versions`). ✓
- Cancellation is idempotent (`cancel.go` re-requests state when already `CANCELLED`/`CANCELLING`), audit-logged (`run.cancel`), cascades to jobs (`QUEUED→CANCELLED`, `RUNNING→OUTCOME_UNKNOWN`), and cancels Temporal in reconcile. ✓ (no reason field, actor recorded only in audit) — needs extension.
- Retries: Temporal activity retries only (`RetryPolicy{MaximumAttempts:3}`, `dag.go:220`, `v4.go:170`); the model activity is idempotent per node (persisted result reused). **No product-level retry concept**; nothing distinguishing orchestration retry from Test Attempt retry. — Missing.
- Timeouts: per-node `timeout_seconds` (1–30) for HTTP/triage; job lease `expires_at` with expiry sweep; run-level timeout absent. — Partial.
- Reconciliation maps lost workers and app errors to durable states including `OUTCOME_UNKNOWN` (`reconcile.go:135`). ✓
- Workflow approval (Waiting for Human) uses Temporal Update with digest echo (`decide.go`). Note: current product model treats **Manual Test Activity** as distinct from **Approval**; today only Approval exists as a blocking gate.

## 4. Existing test coverage relevant to new work

- `internal/control`: 24 tests — HTTP contract (`http_test.go`), reconcile, providers, secret-key migration, step outputs.
- `internal/runtime`: 16 tests — conformance, idempotency + semantic-conflict rejection (`TestExecuteIsIdempotentAndRejectsSemanticConflict`), journal recovery, lost-acknowledgement, replay/cancel/resume.
- `internal/fixture`: 23 tests — DAG branching, restart safety, gateway lease/attempt handling.
- `contracts/runtime_test.go` and `internal/graph`, `internal/steps`, `internal/runner` tests.
- No tests exist for any Missing entity (Task, Cycle, Test Case persistence, Attempt, Defect, Decision, Waiver, Agent Team) — by definition they must ship with new tests per the implementation plan.

## 5. Reuse / extension / new build summary

| Capability | Verdict |
|---|---|
| Workspace/Project/membership/authN/authZ/audit skeleton | **Reuse** |
| Draft→publish→immutable version pipeline (incl. revision CAS conflict detection) | **Reuse** |
| Run start idempotency, state projection, SSE, reconcile | **Reuse** |
| Environments/runners/jobs/artifacts/gateway | **Reuse** |
| Agents + versions + per-node pins | **Reuse** (extend for team membership) |
| Steps catalog + typed schemas (`test-suite-v1`, `execution-v1`, `analysis-v1`, `report-v1`) | **Reuse as data formats** for persisted entities |
| Task, Test Cycle, Test Case/Suite persistence + versioning, Test Execution/Attempt, Failure/Classification persistence, Defect + external mapping, QA Decision, Waiver, Agent Team, Reports-as-snapshot, personal model profiles | **New build** (on existing tables/patterns) |
| Run–Task/Cycle binding, run-level retry/timeout policy, cancellation reason, audit actor-type, artifact scope | **Extend** |

This mapping feeds `backend-domain-design.md`, `backend-api-contracts.md`, and `backend-execution-design.md`. Per Brief §11, implementation does not begin until Product reviews the architecture and API contracts.
