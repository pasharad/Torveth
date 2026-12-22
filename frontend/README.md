# Torveth Studio

Studio is the local browser interface for Torveth Control. It uses React, TypeScript, Vite and React Flow. The application imports the canonical design tokens and API QA starter graph directly from the repository handoff and examples.

## Start locally

1. Start the API, Temporal and the fixture workers as described in [Local Control Plane](../docs/control.md). Provision a disposable principal with `control provision`.
2. Use Node.js 22.12+ or 24 LTS. From `frontend/`, run `npm ci` and `npm run dev`.
3. Open the loopback address Vite prints and paste the provisioned bearer token. The browser sends it only to the same-origin `/v1/` routes. Vite forwards those requests to `127.0.0.1:8080`. Studio forgets the session on reload or sign-out. Keep both services on loopback and use development credentials only.

## First workflow

1. Create a workspace and a project. The workspace creator becomes its owner.
2. In **Components**, register an installed Eino or LangGraph triage build and approve it. Owners manage trust; editors can register builds. Verify a worker for the selected framework is running.
3. Open the project and create a workflow. Select **API QA** to load [`examples/api-qa.json`](../examples/api-qa.json), or choose **API QA with pass/fail branches** for an explicit verdict condition, two triage steps, and a merge. The report still takes its test result directly from the HTTP node. Inspect nodes on the canvas or under **Browse nodes**. In **Node settings**, you can set a display label, configure the timeout for HTTP and triage, and wire condition outputs or merge inputs. Drag by the node’s **Step** header or enter coordinates under **Canvas position**. Save the draft to persist settings, connections, and moved positions. Unpositioned nodes use automatic layout.
4. Use **Validate** to locate graph issues. Save any changes, then publish using an approved component ID. Each published revision is immutable; edits create a new draft revision.
5. Start a run from the published version and select a fixture scenario. Save the idempotency key if you need to retry the same start request after a lost response. Reuse the key only with the same version/project/scenario; a different request needs a new key.
6. Wait for the projection to show a pending approval, then approve or reject with a reason. Healthy checks return HTTP 200; the unavailable fixture returns HTTP 503 in a completed execution. You can also request cancellation and monitor its progress.
7. Open **Execution path** for the pinned graph and projected node statuses. The condition’s recorded verdict identifies the selected output; edges with insufficient projection data remain unconfirmed. Open **Test report** for one row per HTTP node, inspect the expected and actual status and the evidence metadata, or download the current projection as JSON. The projection does not include the response body.

The Workflows and Runs navigation lists are project-scoped. Selecting either destination without a project opens a project picker. Viewers can inspect existing data; editors and owners can save, publish, run, decide and cancel. Workspace owners manage membership under **Members**: provision teammates (the bearer token is shown once), change roles, disable principals, and read the audit trail. Provisioning more identities from the CLI (`control provision`) remains available for operators.

## Local and cloud execution

An operator uses the CLI to enroll a runner and approve a target alias for a workspace. Addresses, runner tokens, and other credentials stay outside Studio.

1. A workspace owner opens **Environments → New environment**, enters a name, and chooses an approved local or cloud alias. Owners can enable or disable environments and runners. All workspace members can inspect the registries.
2. In **Runners**, check the target alias, adapters, enabled state, last heartbeat, and online status. The monitor refreshes every ten seconds. A disabled runner does not count toward availability.
3. An editor or owner opens **New run**, chooses a published version, and changes **Execution mode** from the default fixture to **Authorized environment**. Select an environment and one of its allowed adapters. Cloud supports HTTP only and requires a cloud runner for the exact target alias. Local targets can offer HTTP, pytest or Playwright. Playwright checks the approved static page’s status and takes a screenshot with JavaScript and secondary requests disabled. Studio warns if no matching enabled runner is online. The job may wait in the queue; execution never falls back to a different mode or fixture.
4. At approval, review the environment, target alias, adapter, requested GET path, and expected HTTP status. After a lost start response, **Retry same request** preserves the version, execution choice, and idempotency key.
5. Under the run overview, **Execution jobs** lists runner assignment, lifecycle state, timestamps and any reported error. The job state and HTTP verdict are separate. An unknown outcome requires investigation before another run. Fixture runs do not query the job endpoint.
6. On an external run, open **Artifacts** for logs, JSON reports and any PNG screenshots. Studio lists the job, runner, target, adapter, mode, digest and expiry. Select a file for its authenticated preview and download. Expired files retain metadata. The list refreshes while the view is open and execution is active. Fixture runs do not request artifacts.

## SDK plugins

- Editors and owners can use **Components → Import plugin manifest** to register either an SDK package (`{"manifest": {...}}`) or a raw `torveth.plugin/v1` manifest. The preview shows package kind, language, entrypoint, compatibility, permissions and required features. Import registers metadata; an operator must install and configure the trusted worker separately. **Register component** remains available for bundled builds.
- Owners can approve or revoke component trust. Workspace readers can inspect trust and export the SDK package as JSON. The download uses the canonical `{"manifest": {...}}` format and can be re-imported as-is. SDK tool packages are available through the SDK or local tools; Studio publishes approved agents into the existing triage slot.
- In **Publish**, select an approved SDK agent and fill its declared string, boolean and integer fields. Optional values can be omitted. An agent without configured values is published with `{}`. Configuration is pinned to the version and shown in the workflow’s **Published versions**, the start dialog and the run overview. These values are visible to workspace readers, so keep credentials and secrets out of files and configuration.

Polls read the status projection and timeline separately. Status may lag an accepted action. After an uncertain approval response, check the gate before retrying. Refresh and export operate on the same run and do not start another one.

## Checks

```sh
npm run build
npm test
npx playwright install chromium
npm run test:e2e
```

Playwright builds Studio and serves the preview over loopback, with the same Control proxy as the development server. If you started the stack with `make up`/`make sdk-up`, stop its Studio service first (kill the pid recorded in `bin/manual/studio.pid`): both Vite servers cannot share the `frontend/` tree, and Playwright's preview fails with a `command-lock` error otherwise. Playwright's own preview proxies `/v1/` to the same API on port 8080, so live journeys still work. The suite covers the branch editor, persisted draft settings, execution paths, evidence, and read-only role behavior with test API adapters. For the live journey, set `TORVETH_TEST_CREDENTIAL_FILE` to a local provisioning JSON file containing `token`. Use a disposable Control database; the live test creates workspaces, projects, drafts, published versions and runs. Set `TORVETH_TEST_CHROME=1` to use a locally installed Chrome. The Playwright config disables traces, screenshots and video because the browser test enters a real development credential.

### Live SDK example journey

Generate a package with either example from the repository root. The Python command uses the local interop environment with the Python SDK installed.

```sh
go run ./examples/plugins/go > "$TMPDIR/torveth-go-summary.json"
./bin/interop/bin/python examples/plugins/python/summary.py > "$TMPDIR/torveth-python-summary.json"
```

Start the matching example worker with `--database` and `--port`, and bind the generated package’s digest to that worker in Control. Run this from `frontend/`, setting `TORVETH_TEST_CREDENTIAL_FILE` as above:

```sh
TORVETH_TEST_PLUGIN_FILE="$TMPDIR/torveth-go-summary.json" npm run test:e2e -- sdk-plugin-live.spec.ts
```

Run the same command with `torveth-python-summary.json` for Python. The journey imports and approves the package, publishes the conditional starter with a custom `prefix`, approves a healthy run, and checks the custom summary and observed/skipped paths. It is skipped unless both environment variables are set.

### Live static page journey

Use a dedicated test workspace, an empty project, one approved Eino component, and an online local Playwright runner for a pre-registered environment. The operator-approved page must serve HTTP 200 HTML. Set `TORVETH_TEST_CREDENTIAL_FILE` to the provisioning file, `TORVETH_TEST_WORKSPACE` to the workspace UUID, `TORVETH_TEST_PROJECT` to the project name and `TORVETH_TEST_ENVIRONMENT` to the environment name. From `frontend/`, run `npm run test:e2e -- hybrid-evidence-live.spec.ts`. This creates and publishes a workflow, approves an external browser job, checks the passing verdict and artifact records, then verifies the downloaded PNG. The test skips when any required variable is unset.
