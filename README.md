<p align="center">
  <img src="docs/assets/torveth-banner.svg" alt="Torveth — checked graphs, approved plans, durable runs" width="900">
</p>

<h1 align="center">Torveth</h1>

<p align="center">
  <strong>Local stack:</strong> <code>make up</code> &nbsp;·&nbsp; <strong>Docs:</strong> <a href="docs/control.md">Control Plane</a> &nbsp;·&nbsp; <strong>API:</strong> <a href="docs/control.openapi.yaml">OpenAPI</a> &nbsp;·&nbsp; <strong>Studio:</strong> <a href="frontend/README.md">guide</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-254337.svg" alt="License: MIT"></a>
  <a href="go.mod"><img src="https://img.shields.io/badge/Go-1.25%2B-00ADD8.svg?logo=go&amp;logoColor=white" alt="Go 1.25 or later"></a>
  <a href="frontend/package.json"><img src="https://img.shields.io/badge/Node.js-22.12%2B%20%7C%2024-339933.svg?logo=nodedotjs&amp;logoColor=white" alt="Node.js 22.12+ or 24"></a>
  <a href="pyproject.toml"><img src="https://img.shields.io/badge/Python-3.12-3776AB.svg?logo=python&amp;logoColor=white" alt="Python 3.12"></a>
  <a href="compose.yaml"><img src="https://img.shields.io/badge/PostgreSQL-14%2B-4169E1.svg?logo=postgresql&amp;logoColor=white" alt="PostgreSQL 14 or later"></a>
  <a href="docs/control.md"><img src="https://img.shields.io/badge/Temporal-dev%20server-254337.svg" alt="Temporal development server"></a>
  <a href="docs/architecture-review.md"><img src="https://img.shields.io/badge/Status-early%20development-orange.svg" alt="Status: early development"></a>
</p>

<p align="center">
  <a href="docs/control.md"><img src="https://img.shields.io/badge/Docs-Control%20Plane-4c6457.svg" alt="Documentation: Control Plane guide"></a>
  <a href="docs/control.openapi.yaml"><img src="https://img.shields.io/badge/OpenAPI-control.openapi.yaml-a8c9a3.svg?logo=openapiinitiative&amp;logoColor=254337" alt="API contract: OpenAPI"></a>
  <a href="#workflow-studio"><img src="https://img.shields.io/badge/Studio-Workflow%20UI-254337.svg" alt="Workflow Studio"></a>
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/Contributing-guide-2ea44f.svg" alt="Contributing guide"></a>
  <a href="SECURITY.md"><img src="https://img.shields.io/badge/Security-policy-E5534B.svg" alt="Security policy"></a>
  <a href="ACCESSIBILITY.md"><img src="https://img.shields.io/badge/Accessibility-WCAG%202.2%20AA%20goal-0969da.svg" alt="Accessibility: WCAG 2.2 AA goal"></a>
</p>

Torveth is a QA workflow platform in early development. The offline compiler validates a workflow and prints a normalized graph, its SHA-256 digest and dependency levels. A local Temporal fixture exercises approval, HTTP assertions and reporting.

## Project goals

Torveth exists to make API and browser QA workflows explicit, reviewable, and reproducible:

- **Workflows as checked graphs.** A QA workflow is a typed graph that is validated offline before anything runs. The compiler normalizes it, digests it, and rejects wiring that skips review — so what executes is exactly what was approved.
- **Human approval bound to the plan.** Approval binds the whole plan hash: graph, components, configuration, target, policy, and execution pin. Changing the target after approval changes the hash and is rejected, so a reviewed plan cannot silently become a different run.
- **Durable, recoverable execution.** A Go control plane owns application state in PostgreSQL while a Temporal interpreter owns execution. Runs survive worker restarts, lost acknowledgements surface as explicit unknown outcomes instead of silent retries, and replay is pinned to the interpreter version that ran the plan.
- **Hybrid evidence, honestly scoped.** Fixture runs stay in-process; authorized runs go through enrolled runners to pre-approved targets (HTTP, pytest, Playwright) and return artifacts with provenance. Execution never falls back to a different mode or fixture.
- **Local-first and inspectable.** The supported setup is a single-user loopback stack with no public signup and no telemetry. Contracts live in `contracts/` and `docs/control.openapi.yaml`, and every milestone is verified with unit, integration, and live browser tests before it merges.

The [architecture review](docs/architecture-review.md) records the G0 decisions and the one deferred item (cross-language fingerprint normalization). See [Workflow Studio](#workflow-studio) below to try it.

## Try it with Go 1.25+

```sh
go run ./cmd/torveth plan examples/api-qa.json
go test ./...
go vet ./...
```

The example connects specification, retrieval, planning, approval, test generation, execution, triage and reporting. To try a validation failure, connect `plan.plan` directly to `generate.plan` instead of `review.approved`. The compiler rejects the unapproved plan. Invalid graphs exit with status 1; usage errors exit with status 2 in the compiled CLI.

## Workflow Studio

For a single-user macOS development setup, install Go 1.25+, Node 22.12+ with npm, Python 3, uv, the PostgreSQL command-line tools and server, and Temporal CLI (`temporal` on PATH or `bin/temporal`). Check everything at once with `make doctor` (prints present/missing prerequisites with install hints). First run, from the repo root:

1. `make doctor` — fix any MISSING lines.
2. `make up` (or `make sdk-up` for the SDK example workers) — builds both services, migrates a private socket-only PostgreSQL cluster, and serves the built Studio at `http://127.0.0.1:5173`.
3. Copy the local token (`jq -j .token bin/manual/owner.json | pbcopy` on macOS; elsewhere open the file and copy the `token` value) and paste it into Studio's sign-in form. It is kept only in memory — reloading the page asks again.
4. Create a workspace and project, approve the bundled Eino component under **Components**, then create, publish, and run a workflow from the [Studio guide](frontend/README.md). Owners can invite teammates under **Members** and configure model providers (offline, or your own Anthropic/OpenAI-compatible endpoint) under **Intelligence**. To call a private-network model gateway such as `https://aion.snapp.tech/v1`, start the local stack with `TORVETH_PROVIDER_ALLOWED_HOSTS=aion.snapp.tech make up` (comma-separated exact hostnames or IP literals; https only) or `TORVETH_ALLOW_LOCAL_PROVIDERS=1 make up` to allow any loopback/private endpoint. Cloud metadata addresses stay blocked.

Daily helpers: `make status` (now also shows how many workspaces/principals are stored locally), `make logs`, `make down`. `make down` preserves state; to start completely clean, `TORVETH_CONFIRM_RESET=1 make reset` stops the stack and deletes the local data directory. For a separate instance set `TORVETH_LOCAL_DIR` to a short private directory for all commands. Ports are shared; run one stack at a time. This is a trusted local development environment with unauthenticated loopback runtimes.

### Run an approved application check

See [Execution Gateway and runners](docs/execution.md) for enrollment, environment selection and real HTTP and pytest execution. `make up` now also requires OpenSSL with `-addext` support and starts the TLS gateway. `make enroll` connects the local runner to an operator-approved test target.

### Develop and run custom agents

Use `make sdk-up` instead of `make up` to start the same stack plus two separately hosted [SDK examples](docs/sdk.md). In **Components**, import `bin/manual/go-summary.json` or `bin/manual/python-summary.json`, review the build and approve it. Publish the pass/fail starter with the imported agent, set `prefix` and run either scenario. `make down` also stops the example workers. Only use reviewed local code.

### Conditional graphs

See [conditional.json](examples/conditional.json). `condition@1.0.0` forwards the HTTP result to either `pass` or `fail`. An inactive required edge skips its dependent. `merge@1.0.0` waits for both analysis inputs, joins active summaries in left/right order (8192 bytes maximum) and skips when neither input is active. Execution errors still fail the workflow. Node positions and [versioned settings](contracts/node-config-v1.json) are preserved in published graphs. HTTP and triage timeouts apply per activity attempt within the existing 30-second overall activity budget.

Follow the [Studio guide](frontend/README.md) to edit and publish a workflow in the browser, review approvals, monitor a run and export its JSON report. Start the [local Control Plane](docs/control.md) and run the latest database migrations first. Studio uses the provisioned bearer token in memory and proxies requests to the local API.

## Local Control Plane

The [Control Plane guide](docs/control.md) covers PostgreSQL setup, operator provisioning, the HTTP API and the registry-backed Temporal v3 worker. See the [OpenAPI contract](docs/control.openapi.yaml). The commands below remain available as independent local fixtures.

## Run a durable local check

Install the Temporal CLI (`brew install temporal` on macOS). Start `temporal server start-dev` in one terminal and `go run ./cmd/torveth fixture worker` in another. In a third terminal:

```sh
go build -o torveth ./cmd/torveth
./torveth fixture run demo-1 unavailable examples/api-qa.json
./torveth fixture status demo-1
# Review the test, then substitute the value of Nodes.review.Approval.ID.
./torveth fixture approve demo-1 APPROVAL_ID
./torveth fixture result demo-1
```

Expect `Nodes.report.Evidence.Verdict` to be `FAIL` with HTTP 503 versus expected 200 and a response body digest. Use a new ID and `healthy` for `PASS`. Stop and restart just the worker before approval to try recovery. A 45-second CLI timeout leaves the workflow running.

`fixture run` snapshots a validated graph of up to 128 nodes in Temporal. Each node runs once all its named inputs are available. The fixture catalog uses deterministic stand-ins for retrieval, planning and triage. Each HTTP activity checks an in-memory handler. Graphs cannot select a network target. `fixture start` and `fixture approval` still operate the original fixed scenario.

The local runtime fixture in `internal/runtime` covers the protocol's admission rules without a server: duplicate execution keys return the original segment, changed semantics conflict, event streams replay by sequence, cancellation is acknowledged with lifecycle events, and a suspended segment can be resumed once with a new identity. It also rejects duplicate JSON keys before fingerprinting.

- `fixture status ID` shows every graph node. Independent branches can run while a gate waits. The run enters `WAITING_APPROVAL` only when nothing else can run.
- `fixture reject ID APPROVAL_ID` skips that gate and its dependent nodes. `fixture cancel ID` requests cancellation of the whole run.
- The local development server at `127.0.0.1:7233` has no Torveth user authentication. Approval IDs bind decisions to the run, graph, node and test. The default development server loses history when stopped.

Run `go test -tags integration ./internal/fixture -run TestRestartAtApproval -count=1` for an isolated live-server test. It uses `temporal` on PATH or the SDK's automatic download. The normal test suite needs no server.

## Go–Python runtime interoperability

With Python 3.12 and Go installed, run from the repository root:

```sh
python3 -m venv bin/interop
. bin/interop/bin/activate
python3 -m pip install -r contracts/requirements-interop.txt
go test -tags interop ./internal/runtime -count=1
```

The Go client runs the same conformance suite against Go and Python gRPC workers on `127.0.0.1`. A Python client also calls the Go worker. Both directions use the shared textproto examples to check capability negotiation, structured triage output, retries and conflicts, event replay, disconnect and cancellation. Timestamps and usage are synthetic. `{"hold":true}` keeps a request running for cancellation tests.

Both test workers are unauthenticated and default to in-memory state. They implement Capabilities, GetManifest, Execute, GetExecution, StreamEvents and Cancel. Regenerate the checked-in bindings with `sh contracts/generate.sh` in the same environment. Regular Go tests need neither Python nor a system `protoc`.

### Offline framework adapters

The Go worker runs a compiled Eino chat model chain. The Python worker runs a compiled LangGraph state graph with a LangChain fake chat model and tracing disabled. Both return the same structured summary for validated HTTP evidence. Neither requires model credentials. The test suite checks both adapters against the same success, failure, cancellation and replay cases. Refresh `contracts/requirements-interop.txt` in existing virtual environments before running the tests.

To try Eino separately, run `go run ./cmd/eino-fixture` and pass the printed loopback address to `python3 -IB contracts/interop.py HOST:PORT` in the activated environment.

### Select a Temporal triage runtime

Use the same selector on `runtime-worker` and `runtime-run`. Each selector has its own queue. Omitting both selectors preserves the original v2 Python queue. A queue without a matching Temporal worker waits for one; there is no automatic fallback.

Explicit runs record `Route.Framework` and `Route.Digest` in the workflow input, approval scope and report. Before dispatch the gateway verifies the worker language, protocol, required features and exact [registered manifest](contracts/manifests). The SHA-256 digest covers the descriptor file bytes only. It does not authenticate a worker or verify executable code.

For Eino, start `temporal server start-dev` and `go run ./cmd/eino-fixture` separately. Replace `PORT` with the numeric port it prints, then run these in separate terminals:

```sh
go run ./cmd/torveth fixture runtime-worker PORT eino
go run ./cmd/torveth fixture runtime-run demo-go unavailable examples/api-qa.json eino
```

Use the status, approval and result commands below with `demo-go` as the ID.

### Run the Temporal DAG with LangGraph

With the Python environment active and `temporal server start-dev` running, start these two processes in separate terminals from the repository root:

```sh
python3 -IB contracts/interop_worker.py --port 50051 --database bin/triage.sqlite
go run ./cmd/torveth fixture runtime-worker 50051 langgraph
```

In a third terminal:

```sh
go build -o torveth ./cmd/torveth
./torveth fixture runtime-run demo-python unavailable examples/api-qa.json langgraph
./torveth fixture status demo-python
# Review the test and substitute Nodes.review.Approval.ID below.
./torveth fixture approve demo-python APPROVAL_ID
./torveth fixture result demo-python
```

`RunDAGV2` uses a dedicated queue. After approval the Go HTTP check supplies the verdict, expected status and actual status to a Temporal activity. Its gateway calls the loopback Python fixture over gRPC. Look for `Nodes.triage.ExecutionID`, a report summary of `Expected HTTP 200, received 503.` and the original `FAIL` evidence. Use `healthy` and a fresh ID to exercise `PASS`. LangGraph produces a deterministic summary with one offline model invocation. The original `fixture run` stays on v1.

Keep the same SQLite file across restarts. On activity retry the gateway looks up the run/node execution before dispatching again. An unknown outcome stops the activity. There is no fallback to local triage. Run `go test -tags 'interop integration' ./internal/runtime -run TestLiveTemporalTriage -count=1` for an isolated live run and replay.

### Durable fixture storage

For Go use `go run ./cmd/eino-fixture --port 50052 --database bin/eino.db` to persist segments and events in bbolt. Python uses SQLite. Use a private directory and a separate exclusive file per worker. Both expose Health and ValidateConfig and enforce the versioned triage schemas. The extended manifests change descriptor digests: drain old explicitly routed runs on their original worker versions before switching builds. The example envelope has a fixed January 2030 expiry.

### Lost acknowledgements and recovery

Run `go test -tags interop ./internal/runtime -run TestLostAcknowledgement -count=1 -v` in the same environment. The Go client starts each worker with a temporary journal. The worker commits each state change and its events together, then exits at a selected commit before replying. The test restarts it on the same file, queries the original execution before retrying, and checks replay from every event cursor.

- Completed and cancelled executions retain their outcomes. A retry with changed input conflicts.
- A held request has no effect to reconcile and remains cancellable. Other interrupted requests become `OUTCOME_UNKNOWN` and cannot be retried automatically.
- Each fixture assumes a single worker with exclusive access to a trusted local database. Multi-worker ownership, external effect reconciliation and gRPC resume remain open.

## Contract scope

- `torveth.graph/v0.1` accepts one spec source, exact fixture component versions, unconditional edges and required named inputs. Each input needs one writer with the same nominal type. Graphs may stop at an intermediate node. The input limit is 1 MiB.
- Nodes sort by ID and edges by destination, input, source and output. The digest covers the compact Go JSON encoding of that snapshot. Levels group nodes by dependency depth. They impose no runtime barrier.
- The [runtime draft](contracts/platform/runtime/v1/runtime.proto) describes the gateway-to-worker API. `go test ./contracts` compiles it in Go, parses the [example exchange](contracts/testdata) against the RPC descriptors and checks matching identities and JSON syntax. No system `protoc` required.

See the [architecture review](docs/architecture-review.md) and [original decisions](agentic-qa-architecture/README.md).

## Project information

- [Contributing](CONTRIBUTING.md) — milestone workflow, local setup, and checks.
- [Code of Conduct](CODE_OF_CONDUCT.md) — community standards and enforcement.
- [Security policy](SECURITY.md) — supported versions and how to report a vulnerability.
- [Accessibility](ACCESSIBILITY.md) — WCAG 2.2 AA commitment, supported environments, known limitations, and how to report barriers.
- [License](LICENSE) — MIT.
- [Monetization](docs/monetization.md) — open-core model, tiers, and metering decision record.
- [Manual-test audit](docs/manual-audit.md) — first-run friction backlog from a clean-stack walkthrough.
