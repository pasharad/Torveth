# Typed steps and outputs (M3)

Every node in a published workflow now produces a versioned, schema-validated
JSON output, persisted with provenance and passed structurally to the next
node. New runs are executed by the `RunDAGV4` interpreter; `RunDAGV1`–`V3`
remain registered and unchanged so existing histories replay.

## Catalog and schemas

`GET /v1/workspaces/{workspace}/step-catalog` (viewer) returns the workspace's
enabled step catalog (`torveth.steps/v1`): each component's ports, step type,
whether it is agent-capable or accepts a timeout, and the JSON Schema for its
output. Built-ins come from `internal/steps`; workspace admins seed them into
`step_types` on first read and can enable or disable them, and can add custom
agent-backed step types with an admin-supplied JSON Schema (`custom-<key>-v1`,
max 16 KiB, one output port). The graph compiler derives its catalog from the
enabled rows; published versions snapshot custom definitions in
`versions.step_types` and keep running after a type is disabled or deleted.
Custom outputs render as an indented JSON block in `output.md`.

| Component | Output schema | Notes |
| --- | --- | --- |
| `spec@1.0.0` | `spec-v1` | Parsed from the run's `spec` input, or the fixture default |
| `retrieve@1.0.0` | `context-v1` | Model-backed when intelligence is active |
| `filter@1.0.0` | `context-v1` | Deterministic pass-through |
| `planner@1.0.0` | `test-plan-v1` | Model-backed when intelligence is active |
| `approval@1.0.0` | `approved-plan-v1` | Human gate; carries decision + plan digest |
| `generate@1.0.0` | `test-suite-v1` | Model-backed when intelligence is active |
| `http@1.0.0` | `execution-v1` | Executes only the approved GET test |
| `condition@1.0.0` | `execution-v1` | Selects `pass` or `fail` branch |
| `triage@1.0.0` | `analysis-v1` | Model or registry triage |
| `merge@1.0.0` | `analysis-v1` | Combines the selected branch analyses |
| `report@1.0.0` | `report-v1` | Model-backed or deterministic summary |

Schemas live in `internal/steps/schemas/*.json` (JSON Schema draft 2020-12,
`additionalProperties: false`). Outputs are validated in the activity before
persistence and again in the workflow when a model activity returns, so an
invalid output fails the node visibly (`InvalidOutput`) and never flows
downstream.

## Spec input

`POST .../runs` accepts an optional `spec: {kind, text}`:

- `requirements` — free text (bullets or numbered lines, or `METHOD /path`
  mentions); stored as submitted, up to 65,536 bytes, with extracted
  requirements and operations.
- `openapi` — an OpenAPI 3 or Swagger 2 document (JSON or YAML), up to
  50 operations. Only `info.title`/`summary` and operation method/path/ID/
  summary are kept.

The spec is part of the plan hash and idempotency comparison: the same
`Idempotency-Key` with a different spec conflicts (409). Without a spec, the
fixture default (GET `/health`) is used.

## Execution scope

Only the approved GET test is ever executed (`ApprovedTest`/`Executable`).
Suite cases that differ in method, path, or expected status — including every
non-GET case from the spec — are recorded `not_executed` with a reason. A run
where nothing executed has verdict `NOT_EXECUTED`, never `PASS`.

## Persistence, provenance, and expiry

- `step_outputs` stores one immutable provenance row per `(workspace, run,
  node)`: step type, schema name/version, digest, size, pinned agent version,
  provider, model, created time, and expiry (7 days). It survives expiry.
- `step_output_parts` stores the canonical JSON bytes split into parts of at
  most 512 KiB each (up to 16 parts, 8 MiB total). The hourly monitor sweep
  deletes expired parts; downloads then answer `410` and the ZIP manifest marks
  the step unavailable.
- Model-backed steps persist the step output, `agent_outputs` (summary and
  citations), and `model_usage` in one transaction; activity retries and
  workflow replay return the persisted output without calling the provider
  again.

## Downloads (viewer)

- `GET .../runs/{run}/steps` — provenance list with `available`, `csv`, and
  `summary`.
- `GET .../steps/{node}/output.json` — verified canonical JSON.
- `GET .../steps/{node}/output.md` — rendered Markdown; HTML in outputs is
  escaped.
- `GET .../steps/{node}/cases.csv` — test-suite outputs only (`400` otherwise),
  columns `id,title,steps,expected,priority,source_node,agent_version`; every
  cell is passed through CSV formula-injection neutralization (`=`, `+`, `-`,
  `@`, tab, CR prefixes get a leading `'`).
- `GET .../runs/{run}/download.zip` — built on demand: `manifest.json` plus
  `steps/<node>/output.json`, `output.md`, and `cases.csv` for suites;
  expired steps appear in the manifest with `available: false` and no files.

All downloads set `X-Content-Type-Options: nosniff`, an attachment filename,
and `X-Artifact-Digest`; reads and ZIP downloads write `step-output.read` /
`run.download` audit entries.

## Model calls in V4

Typed model steps ask for one JSON object matching the step schema (1024
output tokens), validate it, and re-ask at most twice with the validation
error before failing with `InvalidOutput`. V4 schedules model activities with
a 90s start-to-close, 5m schedule-to-close, 10s heartbeat (heartbeats every
2s while a call is in flight), and at most 3 attempts; the activity is
idempotent. Offline profiles (and knowledge retrieval) use deterministic
builders that produce schema-valid output.

## Publish rule

Publishing requires at least one `spec@1.0.0` node and one `report@1.0.0`
node (replacing the previous triage-node requirement).
