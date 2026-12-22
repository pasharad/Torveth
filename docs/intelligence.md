# Agent intelligence and knowledge (Phase 6+)

Local-first intelligence layered on the existing graph, approval,
execution-gateway and evidence contracts. The offline provider never
leaves the machine; remote providers call only the endpoint the workspace
owner configured. No cloud deployment is involved; hosted execution
remains deferred until a dedicated server exists.

## Components

- **Credentials** — write-only API secrets. Creation returns only a SHA-256
  fingerprint; list endpoints never return secret values. Secrets live in a
  separate `credential_secrets` table, resolvable only server-side by the
  gateway. Owners can revoke/restore a credential; revoking blocks new runs
  that pin a profile using it.
- **Model providers & profiles** — two kinds. `offline` is deterministic and
  makes no network calls. `anthropic`/`openai` name an owner-configured
  HTTPS base URL (http allowed only for loopback; cloud metadata targets
  refused); the control plane calls `<base>/v1/messages` or
  `<base>/v1/chat/completions` server-side with the profile's credential —
  e.g. base `https://ai.snapp.tech/anthropic` with model `aion/auto`.
  Remote profiles require a credential (checked at creation and again at
  every agent call). A profile pins provider + model + optional credential
  + a token budget. All writes are owner-only.
- **Usage ledger** — every model-charged agent call records input/output
  tokens once per `(workspace, run, node, agent)`; activity retries and
  workflow replay return the persisted output without re-charging. Calls
  that would exceed the profile budget are denied (`BudgetExceeded`,
  non-retryable) before anything is written.
- **Knowledge base** — sources contain versioned documents chunked into
  ≤600-rune segments. Retrieval is workspace-scoped (source ACL = workspace
  membership enforced by the Control Plane), keyword-scored, and returns
  citations: source, document, title, version, chunk index, digest, excerpt.
  Cross-workspace queries return nothing.
- **Tool Gateway** — per-agent grants gate `knowledge.query`,
  `model.complete` and `evidence.read`. `POST /tool-grants/defaults` seeds
  the standard set; every agent activity re-checks its grants.
- **Agents** — `knowledge-retriever` (unbudgeted, citation-only),
  `test-planner`, `api-test-generator`, `failure-analysis`, `report-agent`.
  They run as the `intelligence.agent.v1` Temporal activity in the Control
  worker. Each produces a bounded summary, persisted in `agent_outputs`
  with provider/model attribution and citations, and surfaced at
  `GET /runs/{run}/intelligence` and in the run report projection.

## Run flow

Run start optionally accepts `model_profile` (validated idempotency-aware):
the resolved profile reference (never a credential value) is pinned into
the immutable plan hash. The DAG then calls the gateway activity for
retrieve/planner/generate/triage/report instead of the fixture-local
shortcuts; the HTTP test case itself still comes from the graph inputs and
deterministic execution. The existing human approval gate is unchanged.
Runs without `model_profile` behave exactly as before.

The gateway activity revalidates the run binding (plan digest, component
trust, profile pin, credential state), mirroring the triage dispatcher.
Note the first activity can run before the reconciler commits the
projection's Temporal run id, so validation accepts a still-pending
projection whose binding digests match.

## Limits

- Remote providers: one bounded completion per charged agent call
  (512 output tokens, 25s deadline, no redirects). The prompt carries the
  target, method, path, expected/actual results, and cited excerpts —
  nothing else leaves the machine. Provider-reported usage is recorded
  when present, otherwise a runes/4 estimate. The budget reserves the
  full output allowance before the call, so an over-budget profile fails
  without spending tokens upstream. A 4xx/malformed provider response
  fails the run without retry; transport/5xx errors retry the activity
  (usage is only persisted on success, so retries never double-record).
- Offline provider remains fully deterministic; keyword retrieval over
  local chunks; no embeddings yet. Token estimates for the offline
  provider are runes/4, suitable for budgeting, not billing.
- Plugin workers cannot call the gateway directly in this phase; platform
  agents run server-side.
