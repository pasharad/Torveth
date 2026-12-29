# Backend Integration Design — Torveth
**Status:** Backend assignment — v1.0 (proposal, pending Product review)
**Date:** 2026-12-29
**Scope:** external Defect mapping, Task import/sync boundaries (Brief §3.5)

## 1. Current integration surface (evidence)

- **Runner gateway** (mTLS, `internal/control/gateway.go`): poll/heartbeat/result — internal, unchanged.
- **Components/plugins** (`components`, `trust`): triage framework registration (eino/langgraph) — unchanged.
- **Model providers** (`model_providers`, encrypted `credential_secrets`): external LLM calls — unchanged; scoped, audited.
- **No external tracker integration exists today** (no Jira/GitLab code). Defect mapping and Task import are **new build** with the boundaries below.

## 2. Defect external mapping (P1, FR-12)

### 2.1 Principles

1. **Local Defect is the system of record.** External records are mappings (`defect_external_mappings`: provider, external_id, url, sync_state, last_sync_metadata) — never the identity (Domain Model 5.10, Brief §4).
2. **Field-level source of truth is per-field and per-provider**, configured explicitly; default: identity fields (title/description) local-authoritative, tracker-owned fields (external status/assignee) external-authoritative, displayed read-only locally.
3. **Sync conflicts are visible, never silently resolved.** Both diverged values retained in `last_sync_metadata.conflict{local, external, detected_at}`; UI/API surfaces `sync_state='conflict'`; a human resolution action (choose local/external/merge) is audited.
4. **External updates never overwrite local audit history** (classification history, links, decisions stay untouched regardless of sync direction).

### 2.2 Sync mechanics

- Outbound: Defect create/link/status-change produces a sync job (`integration_jobs` table: provider, kind, payload, state pending→running→done|error, attempts, last_error). Jobs are idempotent (digest keyed on defect+change) and retryable with backoff. Worker: periodic drainer in the control worker loop.
- Inbound: webhook or polling per provider config; inbound events deduplicated (`UNIQUE(provider, external_id, external_updated_at)`), matched to mappings; unmatched records are **never auto-created as Defects** (mirror of the no-auto-defect rule; they surface as suggestions requiring human confirm).
- Auth: provider credentials stored in the existing encrypted credential store (`credential_secrets`), scoped per integration; tokens audited on use (`integration.manage` permission to configure).
- Per-provider conflict policy (open decision, PRD §9.6) is a config record per mapping, not code branches.

## 3. Task import / sync (P1, FR-02)

### 3.1 Boundaries

1. Import creates a **local Task** (`origin` metadata in `source_links`) from an external issue; imported tasks are first-class local entities afterwards. Local status transitions remain governed by the local matrix — external status changes **do not** drive local Task status automatically in v1 (work status vs QA disposition separation, Domain Model 5.1); they update a `source_status` shadow field and appear as change suggestions.
2. **Round-trip safety:** local Task edits never write back to the tracker in v1 (read-only import + manual link). Write-back is a future, explicitly-designed capability requiring Product approval.
3. Dedup: `UNIQUE(workspace, project, provider, external_id)` on the import mapping prevents duplicate imports; re-import updates shadow fields only.
4. Sync of acceptance criteria/links/description: last-write-wins on import refresh with change history in shadow metadata; conflicts surfaced like Defect conflicts.

### 3.2 Mechanics

- Import sources: Jira (REST), GitLab (REST) initially — both via the same `integration_jobs` pipeline as Defect sync (shared retry/audit/credential infrastructure).
- Webhooks optional; v1 default is manual "refresh from source" action + scheduled polling (workspace-configurable interval).
- **Failure semantics:** sync failures never affect Task substance — they mark the mapping `sync_state='error'` with the last error, audited, and surface in the UI as stale-source indicators.

## 4. Shared integration infrastructure (new, small)

- `integrations` config table (workspace-scoped: provider, kind `defect_sync|task_import`, credentials ref, options).
- `integration_jobs` (as above) + drainer in the existing control worker.
- `integration.manage` permission; every sync attempt audited with actor `system` + integration id.
- Rate limits and provider outage backoff (job attempts + next_attempt_at).

## 5. What is explicitly out of scope (aligned with PRD §8)

- Replacing Jira/GitLab as tracker of record.
- Automatic Defect creation from external failures or from all product Failures.
- Release-entity level sync (no Release model, Brief §10).
- CI system integration changes (runners already handled internally).

## 6. Decision requests for Product

1. Field-level authority matrix defaults per provider (§2.1.2) — proposed defaults above need confirmation.
2. Whether imported Task status changes should ever auto-map (proposed: no, v1).
3. Webhook vs polling preference per provider for v1.
