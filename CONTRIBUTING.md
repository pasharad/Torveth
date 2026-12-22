# Contributing to Torveth

Thanks for your interest in Torveth. This guide covers getting set up, running the checks, and how changes land. Please also read our [Code of Conduct](CODE_OF_CONDUCT.md); participation in this project is governed by it.

## Getting set up

Torveth is a local-first, single-user development stack. The supported setup is a trusted macOS machine with:

- Go 1.25+
- Node.js 22.12+ or 24 LTS with npm
- Python 3.12 (`bin/interop` is created by the local stack scripts)
- PostgreSQL 14+ command-line tools and server (or the Compose service in `compose.yaml`)
- Temporal CLI (`temporal` on PATH or `bin/temporal`)
- `uv` (used by `scripts/local.py`)

Start the stack, then follow the guides it links to:

```sh
make up        # or: make sdk-up  (adds the SDK example workers)
make status
make logs
make down
```

- [README](README.md) — project overview, offline compiler, fixture flows, and contract scope.
- [Local Control Plane](docs/control.md) — API, worker, provisioning, and verification commands.
- [Workflow Studio](frontend/README.md) — Studio development and browser journeys. Before opening the Studio, run `bin/control migrate` on your database.

Everything listens on loopback without TLS in development. Do not expose these ports or point the stack at production credentials.

## Making a change

Work is organized as milestones. The repository workflow is:

1. Never implement changes on `main`. Fetch the latest `origin/main`, then start a new branch named `milestone/<name>` from it. If your milestone depends on an unmerged milestone, branch from that milestone instead and target its pull request; retarget to `main` after the dependency merges.
2. Make the smallest focused change that completes the milestone. Match the surrounding code's naming, structure, and comment density, and prefer existing interfaces and dependencies.
3. Run the relevant checks (below), review your own diff, then commit the milestone on that branch.
4. Push the branch and open a GitHub pull request describing the scope and the verification results. Return its URL to the reviewer.
5. Leave merging to the maintainer. Address review feedback on the same branch.

If you are opening a pull request without a milestone context, keep the same shape: branch from `main`, focused diff, checks listed in the PR description.

## Checks

Run the checks that match your change; for a milestone, run the full set before opening the PR.

```sh
# Go
go vet ./...
go test ./...

# Go integration (needs a disposable TORVETH_TEST_DATABASE_URL,
# temporal on PATH or bin/temporal, and bin/interop/bin/python)
go test -race -tags 'interop integration' ./... -count=1
go vet -tags 'interop integration' ./...

# Python SDK
bin/interop/bin/python -I -m pytest sdk/python/test_sdk.py -q

# Frontend
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix frontend run test:e2e   # mocked-API Playwright suite

# API contract
openapi-spec-validator docs/control.openapi.yaml
```

Notes:

- The Go integration suite migrates and seeds the database named by `TORVETH_TEST_DATABASE_URL`; always point it at a disposable database, never a shared one.
- Live Playwright journeys need `TORVETH_TEST_CREDENTIAL_FILE` (a local provisioning JSON file containing `token`) and a running stack; see [frontend/README.md](frontend/README.md) for the full variable list. Without them the live specs skip — that is expected, not a pass.
- `internal/runner/test_status.py` is an embedded fixture that the runner writes out and executes itself; it is covered by the Go runner tests, not by running pytest on it directly.
- See [docs/full-integration-live-e2e.md](docs/full-integration-live-e2e.md) for a recorded full run and harness notes (socket DSN port, enrollment order, preview-server lock).

## Code and documentation conventions

- Go: standard formatting and vet must pass; typed structs and `encoding/json` hashes are the identity mechanism, so preserve field order sensitivity where digests depend on it.
- Frontend: TypeScript strict mode (`tsc --noEmit` runs as part of build) and the Prettier settings in `frontend/package.json` (no semicolons, single quotes, 110 width).
- Keep credentials out of commits, issues, and pull requests. Provisioned tokens live only in local files such as `bin/manual/owner.json`, which is never committed.
- Update the guide that owns your change (for example `docs/control.md`, `frontend/README.md`, or `docs/architecture-review.md`) in the same PR when behavior or commands change.

## Reporting

- Bugs and feature requests: use the issue templates.
- Accessibility barriers: use the accessibility issue template or see [ACCESSIBILITY.md](ACCESSIBILITY.md).
- Security vulnerabilities: follow [SECURITY.md](SECURITY.md) — do not open a public issue with exploit details.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
