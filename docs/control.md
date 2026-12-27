# Local Control Plane

Use a trusted development machine. HTTP and gRPC listen on loopback without TLS. The development Temporal server is unauthenticated and bypasses API authorization if accessed directly. Do not expose these ports, run untrusted code or supply production credentials. Triage can use either bundled build or an [operator-installed SDK agent](sdk.md). HTTP targets remain in-process fixtures.

## Start locally

Use Go 1.25+, PostgreSQL 14+ and the Temporal CLI. For Python, install `contracts/requirements-interop.txt` in a Python 3.12 environment as in the README. Keep the same application database URL in the API and worker terminals. Use a dedicated application database; never use Temporal's own database. The optional Compose service uses `TORVETH_DB_PASSWORD` and maps port 55432. Supply the password and `TORVETH_DATABASE_URL` using your local environment manager. The URL should select database `torveth` and role `torveth` on that port.

```sh
docker compose up -d --wait postgres  # omit for an existing dedicated database
go build -o bin/control ./cmd/control
bin/control migrate
bin/control provision qa-owner
```

Provisioning prints a principal ID and one bearer token. Protect that output. Only the token hash is stored. There is no public signup. Provision additional identities with unique names. To disable an identity, an operator sets `principals.disabled=true` for its ID. Migrations run in one transaction under a lock and reject edited migration checksums. They are forward-only: back up before migration; restore a backup for rollback.

Run these processes in separate terminals. Use a private directory for the worker journals. The ports are local examples. Use the same databases on restart.

```sh
temporal server start-dev --db-filename bin/temporal.db
go run ./cmd/eino-fixture --port 50052 --database bin/eino.db
bin/interop/bin/python -IB contracts/interop_worker.py --port 50051 --database bin/triage.sqlite
TORVETH_EINO_PORT=50052 TORVETH_LANGGRAPH_PORT=50051 bin/control worker
bin/control serve
```

The worker can be configured with a single port. Configure every worker on `torveth-control-v3` identically. Missing builds fail closed. The API monitors pending starts and active runs. `/health` checks liveness; `/ready` checks PostgreSQL and Temporal, not worker availability.

## First run

Use `http://127.0.0.1:8080` and `Authorization: Bearer <provisioned token>` for `/v1` requests. Send JSON bodies up to 1 MiB. See [OpenAPI](control.openapi.yaml) for paths. Responses use HTTP 200 for successful requests. A run ID confirms a committed intent, not completion. Matched API requests return an `X-Request-ID` for correlation. Errors contain `error` and `request_id`.

1. `POST /v1/workspaces` with `{"name":"QA"}`. Use the returned `id` in `W=/v1/workspaces/{workspace}`. The creator owns the workspace.
2. `POST W/projects` with `{"name":"API"}`. Set `P=W/projects/{project}` using its `id`.
3. `POST W/components` with `{"framework":"eino"}` or `{"framework":"langgraph"}`. Inspect `GET W/components`, then `PUT W/components/{component}/trust` with `{"approved":true}`. Registration imports only the installed descriptor. Its digest identifies the descriptor and schema, not the executable.
4. `POST P/workflows/validate` with the raw `examples/api-qa.json`. Create a draft via `POST P/workflows` with `{"name":"Health","graph": ...}` where `graph` is the JSON object. `PUT P/workflows/{draft}` also requires its current `revision`.
5. `POST P/workflows/{draft}/publish` with `{"revision":1,"component":"<id>"}`. Every triage node uses that approved component. Other nodes use the closed versioned fixture catalog. Changing the draft leaves published versions intact.
6. `POST P/runs` with `Idempotency-Key: demo-1` and `{"version":"<published id>","scenario":"unavailable"}`. Keys are workspace scoped. Identical submissions return the same ID; conflicting requests return 409.
7. Read `GET P/runs/{run}`. Check the plan, target and `report.Nodes.review.Approval.Test`. When waiting, `POST P/runs/{run}/decisions` with `{"id":"<Approval.ID>","action":"approve"}` or `reject`. Use `POST P/runs/{run}/cancel` to request cancellation.
8. Read the run again. The unavailable fixture completes with a FAIL verdict and HTTP 503. Use a new key and `healthy` for PASS. `GET P/runs/{run}/events` returns observed projection transitions, not every Temporal or token event. `GET W/audit` lists recent committed changes for owners.

Roles are ordered `admin` > `owner` > `editor` > `viewer` per workspace; a new workspace's creator is its admin. Owners and admins manage membership with `PUT W/members/{principal}` and `{"role":"viewer"}`, `editor`, `owner`, `admin` or `removed`; only admins grant or change `admin`/`owner`. Viewers read project data. Editors also create projects, register components, manage workflows, start runs and decide approvals. Owners manage trust; admins also manage workspace step types (`/v1/workspaces/{workspace}/step-types`): enable or disable built-ins and define agent-backed custom step types with an admin-supplied output JSON Schema. Disabled types leave the palette and are rejected in new graph edits; published versions keep their snapshot. Revocation prevents new starts, approvals and subsequent triage dispatch; it cannot interrupt an already admitted call.

## Workflow Studio contract decisions

The [original design review](handoff/api-reconciliation.md) records the proposed UI and the API as of PR #12. For integration, use the [current OpenAPI contract](control.openapi.yaml). Run `bin/control migrate` before starting this release, including on an existing development database.

- **Identity and scope:** use a locally provisioned bearer token. The browser can check `/v1/me` and read the membership list from `/v1/workspaces`. A workspace role applies to every project in that workspace. Run and workflow lists are project scoped. UI labels and draft revision numbers never replace the UUIDs used by the API.
- **Projects and drafts:** the project creation body accepts an optional `description` up to 500 characters. Project rows include this string. Drafts can contain unfinished graphs. Load them via the project collection. On update, submit the last read `revision`; a stale save returns 409. Preserve edits while resolving conflicts. Validation errors include `node_id` when a specific existing node is responsible. Some errors, such as an unreachable cycle, apply to the graph as a whole.
- **Publishing:** select a trusted component UUID and publish the saved revision. The result is a version UUID and digest. Start with the selected version and scenario. Reuse a request key only when retrying the same submission. Re-read the run and its events for status; polling is read-only.
- **Decision:** send the actual approval `id`, `action` and a short `reason` without secrets. Studio requires a reason; existing API clients may omit it. The server rejects blank strings and reasons over 500 characters. `report.Nodes[nodeID].Approval` contains `Actor`, `Reason` when supplied and `DecidedAt` (UTC) after the workflow records the decision. The actor comes from authentication. Rejection skips that branch and its dependents. Independent branches can continue.
- **Evidence:** read `report.Nodes` and use `plan.Graph` to identify HTTP nodes. A report node references the same evidence as its source and is not an additional test. Evidence includes verdict, HTTP status and body digest. The digest is not a download URL. No raw response body, screenshot, build number, elapsed test duration or separate artifact store is available. A locally exported projection is scoped to the selected run and version. Refreshing it must never dispatch work.
- **Unknown outcomes:** the run state `OUTCOME_UNKNOWN` indicates that a runtime could not reconcile a previous operation. This differs from `FAILED`, an HTTP `FAIL` verdict and a temporarily unavailable read. Inspect recorded history before deciding how to proceed. There is no automatic replay action in the API.

## Recovery and limits

Application PostgreSQL owns immutable versions, plans, start intents, projections and audit records. Temporal owns execution. The stable workflow ID is the run UUID; repeats adopt the existing Temporal run. Preserve Temporal history across outages and within its retention window. The monitor serializes updates per run and records changes in a single transaction. Status can lag. Approval updates use a stable Temporal update ID; after a lost response, inspect the gate before retrying. Temporal and PostgreSQL do not share a transaction, so audit records can lag or be missing after a failure between an update and commit.

All v3 plans use the demo policy and seeded targets. Runtime manifests declare budgets; the local adapters enforce input contracts, deadlines and output limits, without OS-level memory isolation. The v1 and v2 CLI flows remain independent. There is no automatic migration of existing local graphs into workspaces.

## Verification

Set `TORVETH_TEST_DATABASE_URL` to a **disposable** application database. The test migrates it and leaves seeded records. Activate the Python environment and put `temporal` on PATH, then run:

```sh
go test -race -tags 'interop integration' ./... -count=1
go vet -tags 'interop integration' ./...
openapi-spec-validator docs/control.openapi.yaml
```

`TestControlPlane` skips when the test URL is unset. It uses a live development Temporal server, both gRPC workers, an HTTP test server, and explicit reconciliation steps to exercise lost acknowledgements deterministically.
