# Backend Integration Design — Torveth
**Status:** Backend assignment — **v1.2.3** (v1.2.3 targeted consistency remediation applied; awaiting Product implementation-readiness approval — **not approved for implementation**)
**Date:** 2026-12-29
**Scope:** external Defect mapping, Task import/sync boundaries (Brief §3.5). **All P1, kept separate from the core P0 implementation** (Review §5; v1.2.2 does not expand integration scope).

## 0. Terminology (normative — P1-13 consistency)

| Term | Meaning |
|---|---|
| **Integration configuration** | A row in `integrations`: provider + kind + credential + options + enabled flag. |
| **External mapping** | A row in `task_external_mappings` or `defect_external_mappings` linking one local entity to one external issue (`dedup_key`). |
| **Polling job** | A row in `integration_jobs` (`kind='poll_scan'` or `'sync_item'`) executed by the control worker drainer. |
| **Refresh event** | An explicit user action (`POST P/tasks/{task}/refresh-source`, manual poll trigger) that enqueues a job; recorded with `trigger='manual'` and in the mapping's `last_refresh_source`. |
| **Shadow metadata** | Read-only external values (`external_status`, `external_assignee`, `external_url`, `external_updated_at`, `external_snapshot`) — never authoritative for local fields. |
| **Conflict** | A detectable disagreement between locally edited authoritative fields and changed external shadow values, stored in `conflict`/`conflict_detected_at` with `sync_state='conflict'`. |
| **Local system-of-record data** | Local Task (`title`, `description`, `status`, `acceptance_criteria`, `priority`, `task_type`, `target_version`) and local Defect (`title`, `description`, `status`, `severity`, `resolution`) — authoritative; never overwritten by sync. |
| **Cursor** | `integrations.cursor` JSONB holding the provider's last poll watermark (monotonic, never regressed). |
| **Poll window** | `floor(epoch(now) / poll_interval_seconds)` — one scheduled `poll_scan` per window. |

## 1. Current integration surface (evidence, `origin/main` @ `e7f7846`)

- **Runner gateway** (mTLS, `internal/control/gateway.go`): poll/heartbeat/result — internal, unchanged.
- **Components/plugins** (`components`, `trust`): triage framework registration — unchanged.
- **Model providers** (`model_providers`, encrypted `credential_secrets`, `migrations/010/011/012` **[Verified]**): external LLM calls — unchanged.
- **No external tracker integration exists today** (no Jira/GitLab code in the repository **[Verified]**). Defect mapping and Task import are new build with the boundaries below.

## 2. v1 boundaries (authoritative)

1. **No write-back from Torveth to Jira/GitLab in v1.** Creating or updating an external Issue is **not allowed**. Linking an existing external Issue to a local Defect (a local-only mapping write) **is allowed**.
2. External Task status does **not** automatically update local Task status; it is synchronized as **read-only external metadata** (shadow fields + change history, surfaced as suggestions only).
3. Manual refresh and scheduled polling are sufficient; **webhooks are deferred**.
4. **Local Defects and Tasks remain the system of record.** External updates never overwrite local audit history or local authoritative fields.
5. Sync conflicts remain visible and auditable (never silently resolved).
6. External Task import may create a local Task **once**; subsequent refreshes update shadow metadata only.

## 3. Task external mapping model (new DDL — `022_integrations.sql`)

```sql
CREATE TABLE integrations (
  workspace uuid NOT NULL REFERENCES workspaces,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  provider text NOT NULL CHECK(provider IN ('jira','gitlab')),   -- extensible
  kind text NOT NULL CHECK(kind IN ('task_import','defect_sync')),
  credential uuid NOT NULL,
  options jsonb NOT NULL DEFAULT '{}',          -- base URL, project key, poll_interval_seconds
  poll_interval_seconds int NOT NULL DEFAULT 300 CHECK(poll_interval_seconds BETWEEN 60 AND 86400),
  cursor jsonb NOT NULL DEFAULT '{}',           -- last poll watermark per provider scope
  enabled boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES principals(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, id),
  UNIQUE(workspace, name),
  UNIQUE(workspace, id, provider),              -- composite FK target for provider-consistency FKs
  FOREIGN KEY(workspace, credential) REFERENCES credentials(workspace, id)  -- encrypted store (009/011/012)
);
-- P1-9: at most one ACTIVE configuration per (workspace, provider, kind); disabled history retained.
CREATE UNIQUE INDEX integrations_one_active
  ON integrations(workspace, provider, kind) WHERE enabled;
```

**Credential reference:** composite FK to the existing encrypted store (`credentials(workspace, id)` with ciphertext in `credential_secrets`, `009/011/012` **[Verified]**); no new credential table; plaintext never stored or returned.

**Configuration uniqueness (P1-9):** the intended rule is **at most one active configuration per `(workspace, provider, kind)`**, while disabled historical configurations are retained (their mappings keep pointing at them). Enabling a second configuration for the same tuple → 409 `integration.active_exists`. `UNIQUE(workspace, name)` distinguishes configurations. (v1.2.1's `UNIQUE(workspace, provider, kind)` prevented re-creating after disabling; replaced by the partial unique index.)

```sql
CREATE TABLE task_external_mappings (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  task uuid NOT NULL,
  integration uuid NOT NULL,
  provider text NOT NULL,
  external_id text NOT NULL,                    -- provider's issue key, e.g. JIRA-123
  external_url text NOT NULL DEFAULT '',
  dedup_key text NOT NULL,                      -- canonical (provider, project-key, external_id)
  sync_state text NOT NULL DEFAULT 'linked'
    CHECK(sync_state IN ('linked','pending','stale','conflict','error')),
  -- P1-10 conflict metadata (see below):
  base_snapshot jsonb NOT NULL DEFAULT '{}',        -- last agreed local+external values (3-way base)
  local_snapshot jsonb NOT NULL DEFAULT '{}',       -- local authoritative values at last observation
  external_snapshot jsonb NOT NULL DEFAULT '{}',    -- last observed external values
  proposed_changes jsonb NOT NULL DEFAULT '[]',     -- [{field, local, external, base}]
  conflict jsonb,                                    -- {detected_at, fields:[{field, local, external, base}]}
  conflict_detected_at timestamptz,
  resolution jsonb,                                  -- {action, resolved_by, resolved_at, note}
  last_refresh_source text CHECK(last_refresh_source IN ('import','manual','scheduled')),
  last_synced_at timestamptz, last_error text,
  external_status text, external_assignee text, external_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  UNIQUE(workspace, project, dedup_key),
  FOREIGN KEY(workspace, project, task) REFERENCES tasks(workspace, project, id),
  FOREIGN KEY(workspace, integration, provider) REFERENCES integrations(workspace, id, provider)
);

CREATE TABLE task_external_changes (           -- append-only change history for shadow metadata
  workspace uuid NOT NULL, project uuid NOT NULL,
  mapping uuid NOT NULL,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  source text NOT NULL CHECK(source IN ('import','manual','scheduled')),
  field text NOT NULL,                          -- 'status' | 'assignee' | 'summary' | 'description' | 'priority' | 'updated_at'
  old_value text, new_value text,
  observed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, mapping, seq),
  FOREIGN KEY(workspace, project, mapping) REFERENCES task_external_mappings(workspace, project, id)
);
CREATE TRIGGER immutable_tec BEFORE UPDATE OR DELETE ON task_external_changes
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

**Field authority (P1-10):**
- **External-authoritative (read-only shadow):** `external_status`, `external_assignee`, `external_url`, `external_updated_at`, `external_snapshot`.
- **Locally authoritative (never overwritten by sync/re-import):** Task `title`, `description`, `status`, `acceptance_criteria`, `priority`, `task_type`, `target_version`.
- **Three-way comparison:** a conflict exists when a field changed on **both** sides relative to `base_snapshot` (external_snapshot ≠ base AND local_snapshot ≠ base) or when external changed a locally tracked field after import while the local value was edited since the base. On conflict: `sync_state='conflict'`, `conflict` and `conflict_detected_at` populated, `proposed_changes` lists `{field, local, external, base}` — local fields are not modified.
- **Resolution** is an explicit human action (audited): `keep_local` (external suggestion dismissed, `base_snapshot` advanced), `accept_external_suggestion` (records the suggestion; applying it to the local Task still requires an explicit `PUT P/tasks/{task}` with `task.manage`, audited) or `dismissed`. `resolution` stores `{action, resolved_by, resolved_at, note}`; the mapping returns to `linked`; `task_external_changes` keeps the full refresh history.
- **Refresh history:** every observed change (import/manual/scheduled) appends a `task_external_changes` row with `source`; `last_refresh_source` records the latest. Local audit history is never erased.

**Import mechanics:**
- `POST P/tasks/import` (capability `integration.manage`) creates a local Task from an external issue (status `draft`, `source_links` populated) + mapping. Re-import of the same `dedup_key` updates **shadow metadata only** — never local Task title/description/status/acceptance criteria (copied at first import only); later external changes land in `task_external_changes` and are surfaced as suggestions/conflicts.
- Refresh: manual (`POST P/tasks/{task}/refresh-source`, or manual poll trigger) or scheduled polling per `integrations.poll_interval_seconds`. Both write only shadow fields + change history.
- Sync failures set `sync_state='error'` + `last_error` and are audited; local Task substance is untouched.

## 4. Defect external mapping

```sql
CREATE TABLE defect_external_mappings (
  workspace uuid NOT NULL, project uuid NOT NULL,
  defect uuid NOT NULL,
  integration uuid NOT NULL,
  provider text NOT NULL,
  external_id text NOT NULL, external_url text NOT NULL DEFAULT '',
  dedup_key text NOT NULL,
  sync_state text NOT NULL DEFAULT 'pending' CHECK(sync_state IN ('linked','pending','stale','conflict','error')),
  external_status text, external_assignee text,   -- read-only shadow metadata
  external_updated_at timestamptz,                -- tracker-side last-modified stamp for polling dedup
  last_synced_at timestamptz, last_error text, last_sync_metadata jsonb,
  PRIMARY KEY(workspace, project, defect, provider),
  UNIQUE(workspace, provider, dedup_key),
  FOREIGN KEY(workspace, project, defect) REFERENCES defects(workspace, project, id),
  FOREIGN KEY(workspace, integration, provider) REFERENCES integrations(workspace, id, provider)
);
```
- External **status and assignee** are read-only metadata on the mapping; no local field is driven by the tracker; conflict display compares local substance vs external shadow values and shows both with `sync_state='conflict'`.
- **Outbound (P1-7):** no outbound create or update of external issues in v1. The only permitted outbound operation is **linking an existing external issue** (`POST P/defects/{defect}/link-external`, `integration.manage`), which writes only the local mapping row. Unmatched external records are never auto-created as Defects — they surface as suggestions requiring human confirmation.
- **Polling dedup (P1-6):** an external record is re-ingested only when its `(provider, dedup_key, external_updated_at)` triple changes; identical values are skipped without writes. When a provider cannot supply a timestamp, a digest of the tracked shadow fields serves as the synthetic stamp.

## 5. Shared job infrastructure — deduplication model (P1-6)

```sql
CREATE TABLE integration_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace uuid NOT NULL, integration uuid NOT NULL,
  kind text NOT NULL CHECK(kind IN ('poll_scan','sync_item')),
  trigger text NOT NULL CHECK(trigger IN ('scheduled','manual')),
  window_start timestamptz,                       -- poll window start (poll_scan)
  change_key text,                                -- external change identity (sync_item)
  payload jsonb NOT NULL DEFAULT '{}',
  dedup_key text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','running','done','error')),
  attempts int NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(workspace, integration) REFERENCES integrations(workspace, id),
  UNIQUE(workspace, integration, dedup_key)
);
CREATE UNIQUE INDEX integration_one_inflight_scan ON integration_jobs(workspace, integration)
  WHERE kind='poll_scan' AND state IN ('pending','running');
```

**Deduplication semantics — each case is distinct:**
| Case | Mechanism | Outcome |
|---|---|---|
| Duplicate delivery of the same polling event | `dedup_key = 'poll:' \|\| window_start` for scheduled scans; `UNIQUE(workspace, integration, dedup_key)` | second insert finds the existing row → returns it, no new work |
| Valid new polling interval with unchanged data | new `window_start` → new `poll_scan` job; the scan finds no change (`(provider, dedup_key, external_updated_at)` unchanged) and writes nothing; cursor advances | scan runs, no `sync_item` job, no writes |
| Retry of a failed integration job | same row: `state='error'` → retried in place (`attempts++`, `next_attempt_at` backoff, `state='pending'`); not a new row | one row per logical job |
| Manual refresh | `trigger='manual'`, `dedup_key = 'manual:' \|\| request_id` (Idempotency-Key); if a scan is already pending/running the partial unique index `integration_one_inflight_scan` returns that job (202) | at most one in-flight scan per integration |
| New external change | `sync_item` with `change_key = sha256(provider \|\| external_id \|\| external_updated_at_or_shadow_digest)`; `dedup_key = 'item:' \|\| change_key` | new job; permanent per external change (never re-processed) |

- **Poll windows and cursors:** scheduled tick computes `window_start = to_timestamp(floor(epoch(now) / poll_interval_seconds) * poll_interval_seconds)`; the `poll_scan` reads changes since `integrations.cursor` (per provider scope), enqueues `sync_item` jobs, and advances the cursor monotonically after success. The cursor never regresses; a failed scan leaves the cursor unchanged so the next window re-reads.
- **Error handling:** retry with exponential backoff up to a bounded attempt count; then `state='error'` (dead-letter) until an operator `POST .../retry` resets the row to `pending` (attempts preserved). Every sync attempt audited with `actor_type='system'` + integration id. Rate limits via `next_attempt_at`; manual refresh endpoint rate-limited (429 `rate_limited`).
- Drainer in the existing control worker loop.

### 5.1 Manual refresh transaction and deterministic response (v1.2.3 R8)

Endpoint: `POST W/integrations/{integration}/refresh` (AuthZ `integration.manage`; body `{}`; `Idempotency-Key` honored). A unique index only rejects a conflicting insert — it does not return the existing job — so the refresh transaction serializes on the **integration row** and returns the existing in-flight job deterministically:

```
BEGIN;  -- READ COMMITTED
1. SELECT enabled FROM integrations WHERE workspace=$1 AND id=$2 FOR UPDATE   -- serializes refresh + cursor updates
   missing -> 404 integration.not_found
   enabled = false -> 409 integration.disabled
2. SELECT id, state FROM integration_jobs
     WHERE workspace=$1 AND integration=$2 AND kind='poll_scan' AND state IN ('pending','running')
     ORDER BY created_at, id LIMIT 1
   if found -> COMMIT; respond 200 {"job_id": existing.id, "state": existing.state, "reused": true}
3. INSERT INTO integration_jobs(workspace, integration, kind='poll_scan', trigger='manual',
     window_start=now(), dedup_key='manual:' || :idempotency_key_or_request_id, state='pending')
   -- the integration row lock (step 1) prevents a concurrent second insert; the partial unique
   -- index integration_one_inflight_scan remains the last-line guard
4. audit integration.refresh; COMMIT; respond 202 {"job_id": new.id, "state": "pending", "reused": false}
```

- **Concurrent active scan:** a second manual refresh blocks on the integration row lock; after the first commits it finds the pending/running job in step 2 and returns **200 `{job_id, state, reused:true}`** — never a duplicate job and never a unique-violation 500. Scheduled ticks use the same check (`SELECT ... WHERE state IN ('pending','running')`); if an in-flight scan exists they skip (no new job). If a scheduled `poll_scan` is in flight when a manual refresh arrives, the manual refresh returns that scheduled job with `reused:true`.
- **Completed or failed previous scan:** `done` and `error` are not in-flight, so a manual refresh creates a new `poll_scan` job (202). An `error` job is retried in place via `POST .../jobs/{job}/retry` (state `error → pending`, attempts preserved), not by creating another row.
- **Idempotency:** `Idempotency-Key` replay returns the stored 200/202 response (same `job_id`) without re-running the transaction; the manual dedup key `manual:<idempotency_key_or_request_id>` is unique per request.
- **Cursor monotonicity and atomicity:** the drainer's scan transaction locks the integration row `FOR UPDATE`, reads `cursor`, fetches changes since the cursor, inserts `sync_item` jobs (`ON CONFLICT (workspace, integration, dedup_key) DO NOTHING`), updates `cursor` to the new watermark and marks the `poll_scan` row `done` — all in one transaction. A failure rolls back everything: the cursor is unchanged and the scan is retried in place (`attempts++`, `next_attempt_at`).
- **Uniqueness scope:** one in-flight `poll_scan` per `(workspace, integration)` (partial unique index `integration_one_inflight_scan`); `sync_item` uniqueness is per `(workspace, integration, dedup_key)` where `dedup_key = 'item:' || change_key`; scheduled scan dedup is `poll:<window_start>`.

## 6. Explicitly out of scope for v1

- Any outbound **create or update** of external issues in Jira/GitLab (not designed, not stubbed; linking existing issues is the only permitted external-facing operation — P1-7).
- Webhooks.
- Replacing Jira/GitLab as the tracker of record.
- Automatic Defect creation from external records or from Failures.
- Release-entity level sync (no Release model).

## 7. Remaining Product decisions for the integration phase (P1)

None new — Review §G resolved the v1.0 decision requests: read-only import, no auto status update, polling only. Per-provider polling intervals and rate limits are configuration choices at integration setup, not product semantics. Multiple same-provider configurations per Workspace remain unsupported in v1 (P1-9; future decision).
