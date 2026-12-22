# ADR-006: Real provider egress with bring-your-own-key

**Status:** Accepted | **Date:** 2026-12-22
**Related:** [ADR-001](0001-go-control-plane.md), [ADR-004](0004-polyglot-agent-runtime.md), [intelligence](../../../docs/intelligence.md)

## Context

The original design was offline-only: one deterministic provider, no
model calls left the machine. That proved the contracts but not the
product. QA teams already hold keys with model providers (directly, or
through a gateway such as `https://ai.snapp.tech/anthropic` serving many
models behind one endpoint). Torveth must not resell model access; it
forwards the workspace owner's requests to the owner's provider with the
owner's key. Letting owners configure arbitrary base URLs creates two
risks the offline design never had: credential theft from the database,
and server-side request forgery against internal addresses.

## Decision

1. **Owner-configured providers.** Workspace owners register `anthropic`
   or `openai` (wire values; the UI presents `openai` as
   OpenAI-compatible) providers with a base URL, plus credentials
   (api-key or bearer). `offline` remains for tests and demos. Remote
   model profiles require a credential, enforced at creation and at
   every agent call.
2. **Encrypted at rest.** Credential secrets are stored as AES-256-GCM
   ciphertext with the workspace and credential IDs as associated data.
   The master key comes from `TORVETH_CREDENTIAL_KEY` or a key file
   outside the database (`TORVETH_CREDENTIAL_KEY_FILE`, defaulting to the
   local data directory). Migration re-encrypts legacy plaintext rows in
   the migration transaction and fails closed when no key is configured.
   Losing the key means recreating credentials; there is no recovery by
   design. Secrets are never returned by the API, written to audit/log
   text, placed in plan JSON, Temporal history, or artifacts, or included
   in prompts.
3. **Dial-time SSRF guard.** Creation-time URL validation (HTTPS, no
   userinfo/query/fragment) is necessary but not sufficient: the
   transport resolves and validates the destination again at dial time
   and refuses private, loopback, link-local, multicast, unspecified,
   and cloud-metadata addresses. Redirects are never followed. An
   operator may opt into local endpoints (Ollama, tests) with
   `TORVETH_ALLOW_LOCAL_PROVIDERS=1`; metadata targets stay blocked even
   then.
4. **One server-side gateway.** All model calls go through the Go control
   plane — bounded completions with per-profile token budgets, bounded
   429 retries, and typed errors (auth, rate-limited, blocked, rejected,
   transport). Provider-reported usage is recorded exactly once per
   logical agent call. Streaming is deferred; activity scheduling limits
   for model calls land with the next interpreter version, and replay
   behaviour of existing versions is unchanged.
5. **Authentication unchanged.** Access stays owner-provisioned bearer
   tokens (no public sign-up). Owners provision teammates; every new
   endpoint keeps owner/editor/viewer checks and audit entries.

## Alternatives

- **Torveth-supplied keys / resale:** rejected — billing, abuse, and
  liability for model spend; contradicts the bring-your-own-provider goal.
- **Plaintext secrets with database-level protection only:** rejected —
  a database dump would leak every workspace key.
- **URL validation only (no dial-time guard):** rejected — DNS rebinding
  defeats creation-time checks for owner-supplied hostnames.
- **Client-side provider calls from Studio:** rejected — keys would ship
  to the browser and bypass budgets, audit, and revocation.

## Consequences

- Workspaces with real providers can run the full spec → plan → approval
  → generate → execute → report path with different models per profile,
  while offline remains the deterministic test/demo path.
- Operators gain a new secret to manage (the encryption key) and must
  back it up alongside the database; hosted deployments should inject it
  from their secret manager via the environment.
- Prompt content (target, path, recorded results, cited excerpts) leaves
  the machine for the configured endpoint; owners choose that egress
  explicitly per provider, and the UI states it at configuration time.
- Slow providers are currently bounded by the existing interpreter's
  activity timeouts; per-activity model limits arrive with the next
  interpreter version (replay-safe by construction).

## Verification

- Unit: key resolution precedence and generation, encrypt/decrypt
  round-trip with AAD binding, URL matrix for the local-provider opt-in,
  dial guard refusing loopback without opt-in (handler never reached),
  429 retry then success, persistent-429 and 401 classification,
  models-list parsing.
- Migration: a database seeded with plaintext credentials re-encrypts on
  `Migrate` when a key is configured and fails closed (unchanged) when
  it is not.
- Leak test: a sentinel secret appears in no API response, audit row,
  plan JSON, agent output, artifact, or log produced by a remote run.
- Live: provider test/list/delete against a fake endpoint and, when the
  maintainer supplies a real key, against the configured gateway.

## References

[Anthropic Messages API](https://docs.anthropic.com/en/api/messages) ·
[OpenAI Chat Completions](https://platform.openai.com/docs/api-reference/chat) ·
[OWASP SSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
