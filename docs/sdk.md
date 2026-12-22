# Torveth SDK v1: build a local component

The first extension point is the existing `triage@1.0.0` workflow node. A component receives a validated HTTP observation (`expected`, `actual`, `verdict`) and returns an object with one nonempty `summary` string of at most 512 characters. The HTTP worker owns the verdict. Use the same contract for a local tool. Only agents can be bound at publication. Tools can be tested, registered, exported and called by SDK code; a standalone Tool workflow node is outside this release.

## Try the complete workflow

1. Install the [local prerequisites](../README.md#workflow-studio). Stop any existing local stack using `make down` before switching modes. Run `make sdk-up`. This installs the Python SDK in `bin/interop`, builds the Go example, writes two JSON files to the private data directory and starts both example workers on loopback ports 50153 and 50154.
2. Sign in at `http://127.0.0.1:5173`. In a workspace, open **Components** and import `bin/manual/go-summary.json` or `bin/manual/python-summary.json`. Registration does not grant trust. Review and approve as the workspace owner.
3. Create a project and use **API QA with pass/fail branches**. Publish with the imported agent and set `prefix` to `Release`. Start a `healthy` run, review the test and approve it. The pass branch reports `Release: PASS (HTTP 200)`; the other branch is skipped. The merge forwards the active summary. Try `unavailable` to see `Release: FAIL (HTTP 503)` on the opposite branch.
4. Inspect the version and run to verify the saved configuration. Export the component JSON and import into a second workspace: its trust starts unapproved again. `make down` preserves local data.

## Author a new build

Copy a sample into your own project. Give it a unique ID, set a three-part numeric version, and change the handler. The SDK does not expose Temporal types. `Invocation` supplies workspace/project, run, node, execution and attempt identities, a model profile reference, validated configuration and progress reporting. Emit a percentage from 0 through 100; worker journals bound progress to 100 events per execution. Respect Go context cancellation and Python task cancellation. Use only trusted, bounded code without external effects. Log identifiers and event types, never prompts, configuration, approval reasons or credentials. `ArtifactRef` is a metadata type only.

- **Go:** [example](../examples/plugins/go/main.go), [SDK](../sdk/go). Import `torveth/sdk/go` as `sdk`. Outside this checkout use `go mod edit -require=torveth@v0.0.0 -replace=torveth=/absolute/path/to/Torveth` then `go mod tidy`. Implement `Agent.Run` or `Tool.Call`, or adapt functions with `AgentFunc` / `ToolFunc`. `Describe` generates a manifest, `Package` serializes it, `Invoke` validates and calls locally, and `Serve` hosts a single component with a dedicated bbolt file.
- **Python 3.11+:** install from this repository with `python -m pip install /absolute/path/to/Torveth`. [Example](../examples/plugins/python/summary.py), [SDK](../sdk/python/torveth_sdk). Use `torveth_sdk.describe`, `package`, `await invoke(...)` and `serve`. Implement async `run` or `call`. Give each worker its own SQLite file. The worker is compatible with the runtime v1 gRPC service and needs no provider credentials.

Example commands from the repository root, after the SDK is installed:

```sh
go run ./examples/plugins/go > bin/my-go.json
bin/interop/bin/python examples/plugins/python/summary.py > bin/my-python.json
# Start a worker in its own terminal. Keep its journal across restarts.
go run ./examples/plugins/go --database bin/custom-go.db --port 50155
```

The plugin package contains `{ "manifest": ... }`. `build_digest` identifies the build bytes the author supplies; include behavior-affecting sources and lockfiles. The registry digest is SHA-256 of the normalized descriptor including that build digest. Neither proves the running binary's identity. Advance the version whenever build material or semantics change.

### Registration and routing

`POST /v1/workspaces/{workspace}/components/import` accepts the package and returns `{id,digest}`. `GET /v1/workspaces/{workspace}/components/{component}/export` returns metadata only. Supply the **registry digest** to the operator, not the component UUID or build digest. In the worker environment, set `TORVETH_PLUGIN_PORTS` to a JSON object mapping registry digests to port strings, for example `{"sha256:<64 hex characters>":"50155"}`. Restart the Control worker with the same database and Temporal instance. Configure every worker identically. The `make sdk-up` examples configure their mappings automatically.

The API never receives executable code, paths, commands or worker addresses through package import. The operator separately launches each reviewed implementation. At dispatch Torveth checks current workspace trust, the pinned build, runtime capabilities, exact served manifest and configuration. A missing binding or incompatible worker fails the activity. There is no fallback. Workers are trusted development processes with the operator's OS privileges; **there is no sandbox or worker authentication**. Do not import secrets. Configuration and summaries appear in database projections and exports.

### Configuration and compatibility

The v1 manifest declares an empty permissions list, `structured-output`, and the fixed [versioned HTTP schemas](../contracts/triage-v1.json). The configuration schema is a closed JSON object with up to 16 properties: string (optional `maxLength`, up to 256 characters), boolean, or signed 32-bit integer (optional `minimum`/`maximum`). A `required` array selects mandatory fields. Property names use lowercase letters, digits, `_`, `-` or `.`, starting with a letter, up to 64 characters; `hold`, `suspend`, `constructor` and `prototype` are reserved. Configurations are limited to 4096 bytes. A published version pins its own configuration. Do not put credentials in it.

## Checks

```sh
go test -race ./sdk/go
bin/interop/bin/python -IB -m unittest discover sdk/python
```

With the SDK installed, `bin/interop/bin` and `temporal` on PATH and `TORVETH_TEST_DATABASE_URL` pointing to a disposable PostgreSQL database, run `TORVETH_TEST_SDK=1 go test -race -tags 'interop integration' ./... -count=1`. The suite builds both examples, starts separate workers, round-trips packages, checks workspace isolation and config rejection, runs the published graphs and verifies journal events. The [browser test guide](../frontend/README.md) describes testing against a generated package.
