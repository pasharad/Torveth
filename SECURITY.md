# Security policy

## Supported versions

Torveth is in early development and is released from `main`. Security fixes
land on `main` first; there are no supported release branches yet. If you are
running anything other than the latest `main`, please upgrade before
reporting, unless the issue reproduces on `main` as well.

| Version | Supported |
| --- | --- |
| Latest `main` | Yes |
| Older commits | No |

## Reporting a vulnerability

Please do not open a public issue with exploit details, proof-of-concept code,
or instructions for reproducing a vulnerability.

Instead:

1. If private vulnerability reporting is available for this repository
   (the **Security → Report a vulnerability** tab on GitHub), use it.
2. Otherwise, open a GitHub issue with only a short subject line such as
   "security report" — no technical details — and the maintainer will arrange
   a private channel with you.

Include, privately, as much of the following as you can: the affected
component and commit, a description of the impact, and reproduction steps or
a proof of concept. Please give the maintainer a reasonable opportunity to
fix the issue before disclosing it publicly.

We aim to acknowledge reports within a few days and to keep reporters
informed as a fix is prepared. Torveth is maintained on a best-effort basis;
there is no guaranteed response time or bounty program.

## Scope and hardening notes

Torveth is a local, single-user development tool by design. Understanding
that boundary helps avoid false reports:

- The development stack listens on loopback only. HTTP and gRPC have no TLS,
  and the development Temporal server is unauthenticated. These ports must
  never be exposed beyond loopback or pointed at production data.
- API access uses locally provisioned bearer tokens (no public signup).
  Anyone with local access to a running stack and its token file
  (`bin/manual/owner.json`) effectively has owner access; treat those files
  as credentials.
- The local runner executes operator-approved checks (HTTP, pytest,
  Playwright) against pre-registered targets. Only enroll targets you
  trust, and only run reviewed local code.
- Runtime adapters enforce input contracts, deadlines, and output limits,
  but there is no OS-level memory or process isolation in the local
  adapters. Do not run untrusted code through them.

## Provider credentials and egress

Workspace owners can configure remote model providers (Anthropic- or
OpenAI-compatible endpoints) with their own API keys. The security model:

- Secrets are write-only over the API (only SHA-256 fingerprints are ever
  listed) and are stored AES-256-GCM-encrypted at rest, bound to their
  workspace and credential ID. The master key lives outside the database:
  `TORVETH_CREDENTIAL_KEY` (base64, 32 bytes) or a 0600 key file
  (`TORVETH_CREDENTIAL_KEY_FILE`, defaulting to `credential.key` in the
  local data directory). Protect it like a credential and back it up with
  the database — losing it means recreating every stored credential.
  Upgrading a database that holds legacy plaintext credentials re-encrypts
  them during migration and fails closed if no key is configured.
- Keys are decrypted only server-side, only to set the outbound provider
  header, and never appear in API responses, logs, audit entries, plan
  JSON, Temporal history, artifacts, or prompts.
- A configured base URL is an SSRF surface: destinations are validated at
  creation (HTTPS; no userinfo/query/fragment) and again at dial time.
  Private, loopback, link-local, and cloud-metadata addresses are refused
  unless the operator sets `TORVETH_ALLOW_LOCAL_PROVIDERS=1` for trusted
  local endpoints (Ollama, test fakes) or lists exact hostnames/IP literals
  in `TORVETH_PROVIDER_ALLOWED_HOSTS` (comma-separated; listed hosts must
  still use HTTPS); metadata targets stay blocked regardless. Redirects
  are never followed.
- Prompts sent to a remote provider contain the workflow target, path,
  recorded results, and cited knowledge excerpts — configure only
  endpoints you trust with that data.

## Step outputs and downloads

- Typed step outputs are validated against closed JSON Schemas before they
  are persisted. The provenance row is immutable; content lives in bounded
  512 KiB parts, expires after 7 days, and is removed by the hourly sweep.
  Expired content returns `410`; provenance remains visible.
- The run `spec` input is stored as submitted in the immutable plan (up to
  65,536 bytes) and rendered with HTML escaping. Model output and spec text
  are untrusted data: they never choose a host, credential, or target.
- `cases.csv` neutralizes spreadsheet formula prefixes in every cell.
  Downloads are attachments with `nosniff` and are audited
  (`step-output.read`, `run.download`).
- Only the approved GET request is ever executed; non-GET and out-of-scope
  cases are recorded `not_executed` and never reported as passed.
- V4 approval decisions are bound to the plan output digest the reviewer
  saw (`OutputDigest`) in addition to the plan hash; a missing or mismatched
  digest is rejected (`409`) and the gate stays pending. Older V1–V3
  approvals keep their previous flow.
- The run stream (`GET .../runs/{run}/stream`) requires the same bearer
  token and viewer membership, is read-only, carries no raw model output
  (only the projection snapshot with summaries), and is audited
  (`run.stream`). Studio renders output previews as plain text, never HTML.

In-scope reports include authentication or authorization bypasses in the
control API, approval/hash-binding flaws that let an unapproved plan run,
runner credential or target-alias confusion, and path traversal or
information disclosure in artifact handling — even within the loopback
model, if they break the guarantees above.

Thank you for helping keep Torveth and its users safe.
