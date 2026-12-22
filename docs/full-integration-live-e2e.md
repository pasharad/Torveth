# Full integration and live e2e verification — 2026-12-22

Run on `main` at `ef48fa8` (PR #21 merged) on the milestone branch
`milestone/full-integration-live-e2e`. One test defect was found and fixed;
no product code changes were needed.

## Gates and results

| Gate | Command / setup | Result |
| --- | --- | --- |
| Go vet (default and integration tags) | `go vet ./...`, `go vet -tags 'interop integration' ./...` | pass |
| Go unit tests | `go test ./... -count=1` | pass, all packages |
| Go integration + interop, race detector | `go test -race -tags 'interop integration' ./... -count=1` with `TORVETH_TEST_SDK=1`, `TORVETH_TEST_RUNNER=1`, `TORVETH_TEST_BROWSER=1` against a fresh `torveth_verify` database in the `scripts/local.py` cluster, Temporal from `bin/temporal` | pass, all packages (`internal/runtime` includes `TestControlPlane`, `TestLiveTemporalTriage`, `TestLostAcknowledgement`, `TestIntelligenceJourney`) |
| Python SDK tests | `bin/interop/bin/python -I -m pytest sdk/python/test_sdk.py` | 1 passed |
| Frontend unit tests and build | `npm test`, `npm run build` | 28 passed, build green |
| Playwright, mocked adapters only | `npm run test:e2e` with no credential env | 17 passed, 3 live specs skipped |
| Live stack | `make sdk-up` (Postgres cluster in `bin/manual`, Temporal, Eino + LangGraph workers, Go/Python plugin workers, gateway, API) | `/health` and `/ready` pass |
| Live Studio journey | `TORVETH_TEST_CREDENTIAL_FILE=bin/manual/owner.json npm run test:e2e -- studio.spec.ts` | pass (real approvals, outcomes, cancellation) |
| Live SDK plugin journeys | `TORVETH_TEST_PLUGIN_FILE=bin/manual/{go,python}-summary.json npm run test:e2e -- sdk-plugin-live.spec.ts` | pass for both examples |
| Live hybrid-evidence journey | dedicated workspace/project, enrolled local runner, `TORVETH_TEST_WORKSPACE/PROJECT/ENVIRONMENT` set | pass (Playwright adapter run, screenshot artifact and PNG download verified) |
| Full Playwright suite, mocked + live in one invocation | all live env vars set | 20 passed, 0 skipped |
| OpenAPI contract | `openapi-spec-validator docs/control.openapi.yaml` | OK |

## Defect found and fixed

The first combined mocked + live run failed one **mocked** test:
`hybrid-evidence.spec.ts` "only local Playwright and cloud HTTP can use their
matching targets" timed out after 120s at the sign-in screen. The mock's
terminal route handler used `route.fallback()`, so API requests not in the
mock records escaped to the network. With no stack running they failed as
connection-refused and the app tolerated them; with a real Control reachable
they returned 401 for the fake `test-only` token, and Studio treats any 401
as token expiry (`frontend/src/control.ts`), expiring the mocked session
mid-test. The handler now aborts unknown API requests, reproducing the
network-failure semantics deterministically. The previously failing test
passes in ~1.4s and the full suite is 20/20.

## Harness notes for reproduction

- **Socket DSN port:** pgx builds the Unix socket filename from the port
  (`.s.PGSQL.<port>`), so a DSN for the `local.py` cluster must carry
  `port=55432`: `postgres:///torveth_verify?host=<repo>/bin/manual&port=55432&user=torveth`.
  Omitting it fails with the generic "application database unavailable".
- **Enroll before environment:** `POST .../environments` binds to a
  pre-registered `qa_targets` row created by `control enroll`; creating the
  environment first fails. Order: enroll runner, then create environment.
- **Vite command lock:** Playwright's preview server cannot start while the
  `sdk-up` Studio preview (port 5173) holds Vite's command lock in the same
  `frontend/` tree. Stop the stack's `studio` service first; Playwright
  serves its own preview on 4173 proxying `/v1/` to the API on 8080.
- **`test_status.py` is an embedded fixture**, not a standalone pytest
  target: `internal/runner` writes it out and runs it with
  `TORVETH_OBSERVED_STATUS` set. Invoking it directly with pytest fails with
  `KeyError` by design; its coverage is the Go runner tests above.
