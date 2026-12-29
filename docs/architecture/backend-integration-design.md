# Backend Integration Design — Torveth
**Status:** Backend assignment — v1.2.1 (Final Product Corrections applied; awaiting Product implementation-readiness approval)
**Date:** 2026-12-29
**Scope:** external Defect mapping, Task import/sync boundaries (Brief §3.5). **All P1, kept separate from the core P0 implementation** (Review §5).

## 1. Current integration surface (evidence, `origin/main` @ `e7f7846`)

- **Runner gateway** (mTLS, `internal/control/gateway.go`): poll/heartbeat/result — internal, unchanged.
- **Components/plugins** (`components`, `trust`): triage framework registration — unchanged.
- **Model providers** (`model_providers`, encrypted `credential_secrets`, `migrations/010/011/012`): external LLM calls — unchanged.
- **No external tracker integration exists today** (no Jira/GitLab code anywhere in the repo). Defect mapping and Task import are new build with the boundaries below.

## 2. v1 boundaries (authoritative per Review §G)

1. **No write-back from Torveth to Jira/GitLab in v1 — clarified per Product P1-7:** creating or updating an external Issue is **not allowed** in v1. Linking an existing external Issue to a local Defect (a local-only mapping write) **is allowed**. The distinction is explicit: outbound *create/update* is out of scope; outbound *link* writes nothing to the external tracker.
2. External Task status does **not** automatically update local Task status. It is synchronized as **read-only external metadata** (shadow fields + change history, surfaced as suggestions only).
3. Manual refresh and scheduled polling are sufficient; **webhooks are deferred**.
4. **Local Defects remain the system of record.** External status/assignee may be synchronized as read-only external metadata; external updates never overwrite local audit history.
5. Sync conflicts remain visible and auditable (never silently resolved).
6. External status and assignee may be synchronized as read-only external metadata; external updates never overwrite local audit history.

## 3. Task external mapping model (new DDL — resolves Review §G's missing model)

```sql
-- migration 022_integrations.sql (P1)

CREATE TABLE integrations (
  workspace uuid NOT NULL REFERENCES workspaces,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK(provider IN ('jira','gitlab')),   -- extensible
  kind text NOT NULL CHECK(kind IN ('task_import','defect_sync')),
  credential uuid NOT NULL,                -- FK to the existing encrypted credential store (P1-8)
  options jsonb NOT NULL DEFAULT '{}',    -- base URL, project key, polling interval
  enabled boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES principals(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, id),
  UNIQUE(workspace, provider, kind),       -- see "same-provider" note below
  UNIQUE(workspace, id, provider),         -- composite FK target: guarantees mapping.provider = integration.provider
  FOREIGN KEY(workspace, credential) REFERENCES credentials(workspace, id)  -- encrypted store (migrations/010/011/012)
);
```

**Credential reference (P1-8):** `integrations.credential` is a real composite FK to the existing encrypted store — `credentials(workspace, id)` with ciphertext in `credential_secrets` (`migrations/010_providers.sql`, `011_credential_encryption.sql`, `012_credential_drop_plaintext.sql`); no new credential table, plaintext never stored or returned (existing convention: only `has_credential`/`credential_revoked` booleans in API responses).

**Multiple same-provider integrations (P1-8):** **intentionally not supported in v1** — `UNIQUE(workspace, provider, kind)` allows at most one active configuration per provider+kind per Workspace (e.g. one Jira `task_import` and one Jira `defect_sync`, but not two Jira `task_import`s). Rationale: mapping `dedup_key`s are `(provider, project-key, external_id)`-scoped and would be ambiguous across multiple same-provider configurations. Supporting multiple instances is a future decision requiring a configuration name in the dedup key.

```sql
CREATE TABLE task_external_mappings (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  task uuid NOT NULL,
  integration uuid NOT NULL,
  provider text NOT NULL,                   -- must equal integrations.provider (composite FK below)
  external_id text NOT NULL,                -- provider's issue key, e.g. JIRA-123
  external_url text NOT NULL DEFAULT '',
  dedup_key text NOT NULL,                  -- canonical (provider, project-key, external_id)
  sync_state text NOT NULL DEFAULT 'linked'
    CHECK(sync_state IN ('linked','pending','stale','conflict','error')),   -- 'conflict' added (P1-8)
  last_synced_at timestamptz,
  last_error text,
  -- read-only external shadow metadata (never authoritative for local fields):
  external_status text, external_assignee text, external_updated_at timestamptz,
  PRIMARY KEY(workspace, project, id),
  UNIQUE(workspace, project, dedup_key),    -- deduplication boundary
  FOREIGN KEY(workspace, project, task) REFERENCES tasks(workspace, project, id),
  FOREIGN KEY(workspace, integration, provider) REFERENCES integrations(workspace, id, provider)
);
```

**Task mapping conflict state (P1-8):** a **conflict** is a detectable disagreement between the local Task substance and the external shadow metadata for fields Torveth also tracks (e.g. summary edited locally after import while the external issue changed too). `sync_state='conflict'` marks it; conflict rows are never silently resolved — display + explicit human action only (mirrors the Defect mapping model; previously the task model lacked this state).

```sql
CREATE TABLE task_external_changes (        -- append-only change history for the shadow metadata
  workspace uuid NOT NULL, project uuid NOT NULL,
  mapping uuid NOT NULL,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  field text NOT NULL,                       -- 'status' | 'assignee' | 'summary' | …
  old_value text, new_value text,
  observed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(mapping, seq),
  FOREIGN KEY(workspace, project, mapping) REFERENCES task_external_mappings(workspace, project, id)
);
CREATE TRIGGER immutable_tec BEFORE UPDATE OR DELETE ON task_external_changes
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

Import mechanics:
- `POST P/tasks/import` (permission `integration.manage`) creates a local Task from an external issue (status `draft`, `source_links` populated) + mapping. Re-import of the same `dedup_key` updates shadow metadata only — never the local Task substance (title/status/acceptance criteria are copied at first import only; later external changes land in `task_external_changes` and are surfaced as suggestions).
- Refresh: manual (`POST P/tasks/{task}/refresh-source`) or scheduled polling per `integrations.options.poll_interval`. Both write only shadow fields + change history.
- Sync failures set `sync_state='error'` + `last_error` and are audited; local Task substance is untouched.

## 4. Defect external mapping (revised)

Same job pipeline as v1.0 with two corrections per Review §G:

- External **status and assignee** are synchronized as **read-only external metadata** on the mapping (no local field is ever driven by the tracker); conflict display compares local substance vs external shadow values only for fields Torveth also tracks (e.g., title/description edits), and always shows both values with `sync_state='conflict'`.
- Webhook ingestion is deferred; polling only in v1.

```sql
CREATE TABLE defect_external_mappings (
  workspace uuid NOT NULL, project uuid NOT NULL,
  defect uuid NOT NULL,
  integration uuid NOT NULL,
  provider text NOT NULL,                   -- must equal integrations.provider (composite FK)
  external_id text NOT NULL, external_url text NOT NULL DEFAULT '',
  dedup_key text NOT NULL,
  sync_state text NOT NULL DEFAULT 'pending' CHECK(sync_state IN ('linked','pending','conflict','error')),
  external_status text, external_assignee text,   -- read-only shadow metadata
  external_updated_at timestamptz,                -- P1-8: tracker-side last-modified stamp for polling dedup
  last_synced_at timestamptz, last_error text, last_sync_metadata jsonb,
  PRIMARY KEY(workspace, project, defect, provider),
  UNIQUE(workspace, provider, dedup_key),
  FOREIGN KEY(workspace, project, defect) REFERENCES defects(workspace, project, id),
  FOREIGN KEY(workspace, integration, provider) REFERENCES integrations(workspace, id, provider)
);
```

**`external_updated_at` (P1-8):** polling deduplication key — an external record is re-ingested only when its `(provider, dedup_key, external_updated_at)` triple changes; identical values are skipped without writes. The value comes from the provider's `updated` timestamp; when a provider cannot supply one, a digest of the tracked shadow fields serves as a synthetic stamp (documented fallback).

- Outbound (corrected per Product P1-7): **no outbound create or update of external issues in v1.** The only permitted outbound operation is **linking an existing external issue to a local Defect** (`POST P/defects/{defect}/link-external`), which writes only the local mapping row — the external tracker is never written. The v1.0-era "Defect create" outbound job is removed from v1 scope; the `integration_jobs` table remains for inbound polling work and link bookkeeping. Inbound polling deduplicates on `(provider, dedup_key, external_updated_at)`. Unmatched external records are **never auto-created as Defects** — they surface as suggestions requiring human confirmation (mirrors the no-auto-defect rule).
- Field authority: local Defect is authoritative for identity and audit history; the tracker is authoritative for its own status/assignee, mirrored read-only. Sync conflicts visible via `sync_state='conflict'` + `last_sync_metadata.conflict{local, external, detected_at}`; resolution is an explicit human action, audited.
- Credentials live in the existing encrypted credential store; usage audited; `integration.manage` required for configuration.

## 5. Shared job infrastructure

```sql
CREATE TABLE integration_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace uuid NOT NULL, integration uuid NOT NULL,
  kind text NOT NULL, payload jsonb NOT NULL, dedup_digest text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','running','done','error')),
  attempts int NOT NULL DEFAULT 0, next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(workspace, integration) REFERENCES integrations(workspace, id),
  UNIQUE(workspace, integration, dedup_digest)    -- integration-aware (P1-8)
);
```

**Job deduplication semantics (P1-8):** `dedup_digest = sha256(kind || canonical_json(payload) || integration_id)` and the unique key is **`(workspace, integration, dedup_digest)`** — so the same logical job for one integration is enqueued at most once; an identical re-enqueue while a `pending`/`running` row exists returns the existing row (idempotent); once `done`, a re-enqueue creates a fresh row only if the payload digest changed. Different integrations never collide on each other's digests. Drainer in the existing control worker loop; retry with exponential backoff; every sync attempt audited with `actor_type='system'` + integration id. Rate limits via `next_attempt_at`.

## 6. Explicitly out of scope for v1 (aligned with PRD §8 and Review §G)

- Any outbound **create or update** of external issues in Jira/GitLab (not designed, not stubbed; linking existing issues is the only permitted external-facing operation — P1-7).
- Webhooks.
- Replacing Jira/GitLab as the tracker of record.
- Automatic Defect creation from external records or from Failures.
- Release-entity level sync (no Release model, Brief §10).

## 7. Remaining Product decisions for the integration phase (P1)

None new — Review §G resolved the v1.0 decision requests: read-only import, no auto status update, polling only. The only open item is operational: per-provider polling intervals and rate limits, which are configuration choices made at integration setup, not product semantics.
