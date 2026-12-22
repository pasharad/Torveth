# Authorized execution

The default scenarios still run in-process. To check a separate non-production application, the operator pins one endpoint per target at enrollment. Studio users select an approved alias, never a URL, command or script. Target aliases are immutable and workspace scoped. Use a fresh alias to change the endpoint. Enrollment supports a literal IPv4 loopback HTTP URL or private IPv4 HTTPS endpoint with a trusted certificate, a simple path and no user info, query or fragment. Choose a machine and target you control. The check makes one GET with no redirects, cookies, proxy or application credentials. Use only safe, read-only test endpoints.

## Local stack

Install OpenSSL with `-addext` support and the prerequisites in the README. `make up` provisions a private gateway key and self-signed certificate on first start. Use the workspace UUID from Studio and an endpoint you operate. Example for a service already running at `127.0.0.1:9000`:

```sh
make enroll WORKSPACE=YOUR_WORKSPACE_UUID TARGET=staging ENDPOINT=http://127.0.0.1:9000/health
```

This starts a single managed local runner. It stores credentials in `bin/manual/runner.json` and will restart it on future `make up` calls. The API stores only the token hash and an endpoint fingerprint, alias, path and adapter list. Use a private directory. Never commit the file. `make status` shows the managed processes. A stopped runner before enrollment is expected.

In Studio, an owner creates an environment for the alias. Start a published run using that environment and either HTTP or pytest. Review the environment, adapter, path and expected 200 before deciding. Each active HTTP node creates one durable job after approval. HTTP 200 passes; 400–599 are failed assertions. Other statuses, encodings and responses over 1 MiB currently fail as unsupported. The pytest adapter runs the installed, embedded status assertion on the same observation, in a temporary directory without inherited plugins or runner credentials. It does not run uploaded suites.

## Browser checks and evidence

The `playwright` adapter needs Google Chrome installed on the local runner. It performs a single authorized GET and renders that recorded observation as static HTML in a new Playwright browser context. JavaScript, service workers, downloads and secondary resource fetches are disabled. This exercises static page rendering, not an interactive test script. Only select a sanitized QA endpoint whose content is suitable for storage. Inputs, textareas and `[data-private]` elements are masked, but visible text can still contain sensitive data. Choosing this adapter permits uploading a 960×540 PNG (512 KiB maximum) to the Control Plane.

For each settled receipt, the gateway stores an assertion report and a short sanitized execution log. Playwright also includes its screenshot on successful capture. No raw response body or runner stderr is stored. Metadata includes the digest, runner, target, job, node, creation and expiration. Bytes live in a separate PostgreSQL table for this local release. Artifact access is workspace and run scoped, integrity checked, and audited. Reads expire after seven days; the API monitor removes expired bytes hourly, preserving provenance. Jobs without receipts may lack artifacts. Existing fixture runs still use the original digest-only evidence.

Set `TORVETH_TEST_BROWSER=1` alongside `TORVETH_TEST_RUNNER=1` to include the static browser adapter in the integration suite.

## Deployment boundary

This release enables local enrollment only. Studio understands the proposed cloud mode for contract tests; there is no enabled cloud execution service or fallback. Defer hosted workers and deployment verification until a dedicated server and isolation policy are available.

## Manual operation

For separate deployments use `bin/control migrate`, then `bin/control gateway CERT KEY` (TLS 1.3, default 127.0.0.1:8443; `TORVETH_GATEWAY_ADDR` overrides the bind address). Provide a certificate with the correct SAN. Restrict ingress to the intended runners. Never expose the Control or Temporal listeners. Use `bin/control enroll WORKSPACE NAME TARGET local ENDPOINT` with the operator database environment and redirect stdout to a **new mode 0600** file. Transfer it and the gateway CA securely. Build `go build -o bin/runner ./cmd/runner` and start `bin/runner --credential FILE --ca CA.pem --gateway https://HOST:8443 --python /absolute/path/to/python`. Install `contracts/requirements-runner.txt` for the Python adapter. The runner connects outbound only. The gateway does not send addresses or executable content to the runner.

Run requests provide either `scenario` or both `environment` and `adapter`. An offline runner never triggers a fallback. Unclaimed jobs expire as failed. A lost assigned runner becomes `OUTCOME_UNKNOWN`; jobs are never reassigned after a claim. Repeated identical completion receipts are safe. Cancellation withdraws queued work and invalidates in-flight work. A check already sent cannot be recalled. Monitor `GET .../runs/{run}/jobs` for the per-node outcome. The target snapshot and policy are included in the plan and approval digest.

Use `TORVETH_TEST_RUNNER=1` with the [live Control test](control.md#verification) to exercise the gateway. Use a disposable PostgreSQL database and a Python environment with runner dependencies.
