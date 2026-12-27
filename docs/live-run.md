# Live run view and approval on the card (M4)

The run monitor is graph-first: the live workflow graph is the main surface,
each node card reports step type, agent, model, state, elapsed time and token
use, and the secondary views (run details, steps list, test report,
intelligence, artifacts, observed events) stay available as tabs below the
graph. Selecting a card opens a side drawer with the node's output preview
(plain text, never injected as HTML) and the download actions the API offers
(JSON, Markdown, and CSV for test-suite outputs).

## Approval bound to the output digest

`RunDAGV4` approval gates carry `OutputDigest`: the sha256 digest of the
planner output (`test-plan-v1`) the reviewer is shown, which equals the
`plan` step's digest in `GET .../steps` and the `X-Artifact-Digest` of its
JSON download. The gate ID hash also includes that digest, so a different
plan output produces a different gate.

`POST .../runs/{run}/decisions` accepts `digest` alongside `id`, `action`
and `reason`. The V4 update validator rejects a decision whose digest is
missing or differs from the gate's `OutputDigest`; the API answers `409`
and the gate stays pending. A malformed digest is `400`. The decision is
therefore bound to both the plan hash and the exact output the reviewer saw.
Studio checks the same equality client-side before enabling the buttons and
sends the digest with the decision.

`RunDAGV1`–`V3` approvals have no `OutputDigest` and keep their previous
decision flow unchanged (the digest field is optional for them).

## Elapsed time and token use

`RunDAGV4` records `StartedAt` when a node starts (including entering
`WAITING_APPROVAL`) and `FinishedAt` when it reaches a terminal state, both
from the workflow clock (deterministic on replay). Token use comes from the
node's `Intelligence` result (`input_tokens`, `output_tokens`). Runs from
the older interpreters have neither field; Studio shows "not recorded" for
them.

## Failed runs keep their node report

When a workflow fails, the reconciler tries the status query on the closed
execution and, if the server answers, stores the per-node report with the
`FAILED` projection. Failed cards can then show their failure summary in
plain words. When the query is unavailable the projection keeps the
previous behaviour (`report: null`).

## Server-Sent Events

`GET .../runs/{run}/stream` (viewer) streams projection snapshots:

- Each `event: run` carries the same JSON as `GET .../runs/{run}` and an
  `id` equal to the latest `run_events` sequence.
- Reconnect with `Last-Event-ID` (or `?after=<seq>`): the server sends the
  current snapshot when it is newer than the cursor, then live updates.
  An invalid cursor is `400`; a run outside the caller's workspace/project
  is `404`.
- Comment heartbeats (`: keepalive`) keep idle connections open; terminal
  runs (`COMPLETED`, `CANCELLED`, `FAILED`, `OUTCOME_UNKNOWN`) receive a
  final snapshot followed by `event: end` and the stream closes.
- The handler authenticates and checks viewer membership in a short
  transaction, then reads the projection without holding a database
  transaction and clears the response write deadline for that connection.
  Connections are audited (`run.stream`).
- Studio reads the stream with an authenticated `fetch` (the bearer token
  never goes in a URL), falls back to polling and a visible "Reconnecting…"
  state when the stream drops, and resumes with `Last-Event-ID` without
  losing state.
