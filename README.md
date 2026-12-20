# Torveth

Torveth is a QA workflow platform in early development. The offline compiler validates a workflow and prints a normalized graph, its SHA-256 digest and dependency levels. A local Temporal fixture exercises approval, HTTP assertions and reporting.

## Try it with Go 1.25+

```sh
go run ./cmd/torveth plan examples/api-qa.json
go test ./...
go vet ./...
```

The example connects specification, retrieval, planning, approval, test generation, execution, triage and reporting. To try a validation failure, connect `plan.plan` directly to `generate.plan` instead of `review.approved`. The compiler rejects the unapproved plan. Invalid graphs exit with status 1; usage errors exit with status 2 in the compiled CLI.

## Run a durable local check

Install the Temporal CLI (`brew install temporal` on macOS). Start `temporal server start-dev` in one terminal and `go run ./cmd/torveth fixture worker` in another. In a third terminal:

```sh
go build -o torveth ./cmd/torveth
./torveth fixture start demo-1 unavailable
./torveth fixture approval demo-1
# Review the test, then paste the approval ID from the previous command.
./torveth fixture approve demo-1 APPROVAL_ID
./torveth fixture result demo-1
```

Expect `FAIL` with HTTP 503 versus expected 200 and a response body digest. Use a new ID and `healthy` for `PASS`. Use `reject` instead of `approve` to finish without executing. Stop and restart just the worker before approval to try recovery. A 45-second CLI timeout leaves the workflow running.

This fixture uses the pinned example graph digest and a fixed test case, not a general graph interpreter. The HTTP handler runs in memory. The local development server at `127.0.0.1:7233` has no Torveth user authentication; the approval ID binds a decision to the run and test, not to a user. The default development server loses history when stopped.

Run `go test -tags integration ./internal/fixture -run TestRestartAtApproval -count=1` for an isolated live-server test. It uses `temporal` on PATH or the SDK's automatic download. The normal test suite needs no server.

## Contract scope

- `torveth.graph/v0.1` accepts one spec source, exact fixture component versions, unconditional edges and required named inputs. Each input needs one writer with the same nominal type. Graphs may stop at an intermediate node. The input limit is 1 MiB.
- Nodes sort by ID and edges by destination, input, source and output. The digest covers the compact Go JSON encoding of that snapshot. Levels group nodes by dependency depth. They impose no runtime barrier.
- The [runtime draft](contracts/platform/runtime/v1/runtime.proto) describes the gateway-to-worker API. `go test ./contracts` compiles it in Go, parses the [example exchange](contracts/testdata) against the RPC descriptors and checks matching identities and JSON syntax. No system `protoc` required.

See the [architecture review](docs/architecture-review.md) and [original decisions](agentic-qa-architecture/README.md).
