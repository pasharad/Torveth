# Backend Domain Design — Torveth
**Status:** Backend assignment — v1.0 (proposal, pending Product review)
**Date:** 2026-12-29
**Inputs:** Domain Model Specification v1.0, Backend Agent Brief §4–§5
**Conventions:** follows existing migration style (forward-only, checksummed, one transaction; `reject_change()` triggers for immutable history). All tables workspace-scoped like existing tables. All UUIDs `gen_random_uuid()`. All history writes append-only.

## 0. Design principles

1. **Extend, don't replace.** New tables reference existing `workspaces`, `projects`, `runs`, `versions`, `members`, `principals`. No existing table is dropped or loosened.
2. **Immutability via triggers**, exactly like `versions`, `runs`, `audit` today.
3. **Product history lives in PostgreSQL, not Temporal.** Temporal remains orchestration-only (`backend-execution-design.md`).
4. **Actor typing everywhere.** New `actor_type` convention: `human` | `agent` | `system`, per Domain Model §6.16.
5. **Soft-delete/archive, never delete**, for history-bearing entities.

## 1. New and extended entities

### 1.1 Task — new (`tasks`)

```sql
CREATE TABLE tasks (
  workspace uuid REFERENCES workspaces, project uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
  key text NOT NULL,                        -- human-readable, e.g. TORV-42
  title text NOT NULL CHECK(length(title) BETWEEN 1 AND 300),
  description text NOT NULL DEFAULT '',
  task_type text NOT NULL DEFAULT 'feature',
  status text NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','open','in_progress','ready_for_qa','in_qa','qa_complete','cancelled','on_hold')),
  priority text,                            -- optional; 'low'|'medium'|'high'|'urgent'
  acceptance_criteria text NOT NULL DEFAULT '',
  source_links jsonb NOT NULL DEFAULT '[]', -- [{kind:'issue_tracker'|'pull_request'|'commit'|'document', url, label}]
  target_version text,                      -- optional release metadata (free text; no Release entity per Brief §10)
  archived boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES principals,
  updated_by uuid REFERENCES principals,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace,project,id), UNIQUE(workspace,project,key),
  FOREIGN KEY(workspace,project) REFERENCES projects
);
CREATE INDEX tasks_status ON tasks(workspace,project,status) WHERE NOT archived;
CREATE INDEX tasks_search ON tasks USING gin(to_tsvector('simple', title || ' ' || key));
```

- **Identity/ownership:** Project. **Lifecycle:** baseline per Domain Model 5.1; transition matrix enforced server-side in a single Go validator (`TaskTransition(from,to)`), not per-endpoint ad-hoc checks. Transition set is code-constant in v1; the deferred "configurable transitions" (Domain Model §9.1) is an extension point only.
- **Archive** sets `archived=true` + audit; archived tasks are read-only, excluded from lists by default, never deleted. **Cancel** is a status, not a delete.
- **Idempotency:** creation accepts `Idempotency-Key` (workspace-scoped, same mechanism as runs).
- **Invariant held:** Task exists independently of Run (no FK from Task to anything execution-side).

### 1.2 Test Cycle — new (`test_cycles`)

```sql
CREATE TABLE test_cycles (
  workspace uuid, project uuid, id uuid NOT NULL DEFAULT gen_random_uuid(),
  task uuid NOT NULL, name text NOT NULL,      -- e.g. "Retest", "Final Verification" — label, not type
  purpose text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'planned' CHECK(status IN ('planned','active','completed','cancelled')),
  completion_summary jsonb,                    -- written on completion: scope, outcomes, unresolved failures, disposition
  created_by uuid NOT NULL REFERENCES principals, completed_at timestamptz, cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace,project,id),
  FOREIGN KEY(workspace,project,task) REFERENCES tasks(id)
);
CREATE INDEX test_cycles_task ON test_cycles(workspace,project,task);
```

- **Lifecycle:** `planned→active→completed`, `active→cancelled`, `planned→cancelled`. Completion/cancellation write their timestamp + summary and audit; Runs are untouched (Cycle completion never locks Run history). Reopen not supported in v1 (open decision, Domain Model §9.4) — completing is terminal.
- **Unique constraint:** none beyond PK; multiple cycles per Task by design; labels may repeat.

### 1.3 Run → Task/Cycle binding — extend (`runs`)

```sql
ALTER TABLE runs ADD COLUMN task uuid REFERENCES tasks(id);
ALTER TABLE runs ADD COLUMN test_cycle uuid REFERENCES test_cycles(id);
ALTER TABLE runs ADD COLUMN cancel_reason text;
ALTER TABLE runs ADD COLUMN timeout_seconds int CHECK(timeout_seconds BETWEEN 1 AND 86400);
ALTER TABLE runs ADD COLUMN retry_policy jsonb;  -- {"max_attempts":1,"backoff_seconds":0} default no auto-retry
```

- `runs` is already immutable (trigger) — these columns are set at insert except `cancel_reason` (added by the existing CANCELLING update path, which is the one sanctioned mutation alongside state/report).
- **Constraint:** `test_cycle` must belong to the same task as `run.task` — enforced server-side in Go (cross-table CHECK not possible) and revalidated on later Cycle assignment.
- New runs **require** `task` (Domain Model 4.4). Backfill: existing runs get `task=NULL` plus a documented exception (see §8 Migration) — historical runs keep working; only new runs require the binding.
- Cycle assignment post-creation: `POST /runs/{run}/cycle` (validate same Task, Run not terminal, Cycle not completed) — audited; the only permitted update to an immutable row is modeled as an event-sourced assignment row instead: `run_cycle_assignments(run, test_cycle, assigned_by, assigned_at)` appended, with the current cycle derived as the latest assignment where `revoked=false`. This preserves the immutable-`runs` discipline while supporting "assign after creation" (Domain Model 4.5).

### 1.4 Test Case — new (`test_cases` + `test_case_versions`)

```sql
CREATE TABLE test_cases (
  workspace uuid, project uuid, id uuid NOT NULL DEFAULT gen_random_uuid(),
  key text NOT NULL,                          -- e.g. TC-101
  title text NOT NULL, status text NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','in_review','approved','deprecated','archived')),
  origin text NOT NULL DEFAULT 'manual' CHECK(origin IN ('manual','generated')),
  evidence_policy text NOT NULL DEFAULT 'recommended' CHECK(evidence_policy IN ('required','recommended','not_required')),
  created_by uuid NOT NULL REFERENCES principals, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace,project,id), UNIQUE(workspace,project,key),
  FOREIGN KEY(workspace,project) REFERENCES projects
);

CREATE TABLE test_case_versions (
  workspace uuid, project uuid, test_case uuid NOT NULL, version int NOT NULL CHECK(version>=1),
  content jsonb NOT NULL,                     -- objective, preconditions, data refs, steps/definition, expected result, tags, requirement_links
  digest text NOT NULL,
  created_by uuid NOT NULL REFERENCES principals,
  reviewed_by uuid REFERENCES principals, reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace,project,test_case,version),
  FOREIGN KEY(workspace,project,test_case) REFERENCES test_cases(id)
);
CREATE TRIGGER immutable_tcv BEFORE UPDATE OR DELETE ON test_case_versions FOR EACH ROW EXECUTE FUNCTION reject_change();
```

- **Content format** reuses the `spec-v1.json` / `test-suite-v1.json` step schemas (`internal/steps/schemas/`) as the payload shape — one format across agent-generated and manual cases.
- **Version immutability once used by an execution:** trigger `reject_change` covers all updates; a version row is created once, never edited — edits create `version+1` on the parent case.
- **Lifecycle:** `draft→in_review→approved`; `approved→deprecated→archived`; `in_review→draft` (reject back to draft). **Generated cases are created `origin='generated', status='draft'`** and follow review/promotion (Domain Model 5.5; FR-06). No silent promotion.
- **Requirement links:** stored as `content.requirement_links` (external references); native Requirement entity is deferred (PRD §9.3).

### 1.5 Test Suite — new (`test_suites` + `test_suite_versions`)

```sql
CREATE TABLE test_suites (
  workspace uuid, project uuid, id uuid NOT NULL DEFAULT gen_random_uuid(),
  key text NOT NULL, name text NOT NULL, status text NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','in_review','approved','deprecated','archived')),
  created_by uuid NOT NULL REFERENCES principals, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace,project,id), UNIQUE(workspace,project,key),
  FOREIGN KEY(workspace,project) REFERENCES projects
);
CREATE TABLE test_suite_versions (
  workspace uuid, project uuid, id uuid NOT NULL DEFAULT gen_random_uuid(),
  test_suite uuid NOT NULL, version int NOT NULL CHECK(version>=1),
  members jsonb NOT NULL,   -- ordered [{test_case, version: int|null, policy:'pinned'|'latest_approved'}]
  digest text NOT NULL, created_by uuid NOT NULL REFERENCES principals,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace,project,id), UNIQUE(workspace,project,test_suite,version),
  FOREIGN KEY(workspace,project,test_suite) REFERENCES test_suites(id)
);
CREATE TRIGGER immutable_tsv BEFORE UPDATE OR DELETE ON test_suite_versions FOR EACH ROW EXECUTE FUNCTION reject_change();
```

- Resolves the open decision (PRD §9.2) with **immutable suite versions + pinned-or-policy members**, and additionally each Run that consumes a suite stores a **membership snapshot** in its plan (`resolved members with concrete versions`) — satisfying "must not silently change historical contents of a past execution" (Domain Model 4.7) even for `latest_approved` policies. This is proposed for Product confirmation.

### 1.6 Test Execution — new (`test_executions`)

```sql
CREATE TABLE test_executions (
  workspace uuid, project uuid, id uuid NOT NULL DEFAULT gen_random_uuid(),
  run uuid NOT NULL REFERENCES runs(id),
  test_case uuid NOT NULL, test_case_version int NOT NULL,
  final_outcome text CHECK(final_outcome IN ('passed','failed','blocked','skipped','inconclusive','error')),
  final_attempt uuid,                        -- FK added after attempts table
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace,project,id),
  FOREIGN KEY(workspace,project,run) REFERENCES runs(id),
  FOREIGN KEY(workspace,project,test_case,test_case_version) REFERENCES test_case_versions(workspace,project,test_case,version),
  UNIQUE(run,test_case)                      -- one logical execution per case per run
);
```

- Binds exactly one immutable Test Case version to one Run (invariant 2/4.9). `UNIQUE(run,test_case)` collapses duplicate executions; a re-run of the same case creates a new **Attempt**, not a new Execution.
- `final_outcome` is **derived** under policy "last terminal attempt wins; earlier attempts preserved" — documented in `backend-execution-design.md` §4 and exposed with its derivation in API responses.

### 1.7 Test Attempt — new (`test_attempts`)

```sql
CREATE TABLE test_attempts (
  workspace uuid, project uuid, id uuid NOT NULL DEFAULT gen_random_uuid(),
  test_execution uuid NOT NULL, attempt_no int NOT NULL CHECK(attempt_no>=1),
  actor_type text NOT NULL CHECK(actor_type IN ('human','agent','system')), actor_id uuid,
  outcome text NOT NULL CHECK(outcome IN ('passed','failed','blocked','skipped','inconclusive','error')),
  error_kind text,                           -- for outcome='error': 'infrastructure'|'tooling'|'environment' (never product fail)
  retry_reason text, execution_method text NOT NULL DEFAULT 'automated' CHECK(execution_method IN ('manual','automated')),
  context jsonb NOT NULL DEFAULT '{}',       -- environment, runner, browser/device metadata
  started_at timestamptz, ended_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace,project,id),
  UNIQUE(test_execution,attempt_no),
  FOREIGN KEY(workspace,project,test_execution) REFERENCES test_executions(id)
);
CREATE TRIGGER immutable_attempt BEFORE UPDATE OR DELETE ON test_attempts FOR EACH ROW EXECUTE FUNCTION reject_change();
CREATE INDEX attempts_execution ON test_attempts(test_execution, attempt_no);
```

- Attempts are append-only (immutable trigger); retry inserts `attempt_no+1` under the same execution. Retry is a product action (API), distinct from Temporal activity retries (`backend-execution-design.md` §5).
- On insert, `test_executions.final_outcome/final_attempt` recomputed per policy in the same transaction.

### 1.8 Failure + Classification — new (`failures`, `failure_classifications`)

```sql
CREATE TABLE failures (
  workspace uuid, project uuid, id uuid NOT NULL DEFAULT gen_random_uuid(),
  test_attempt uuid REFERENCES test_attempts(id),  -- or node-scoped for run-step failures
  run uuid NOT NULL REFERENCES runs(id), node text,
  classification text NOT NULL DEFAULT 'inconclusive' CHECK(classification IN
    ('product_failure','test_definition_failure','test_data_setup_failure','environment_dependency_failure','runner_tool_failure','inconclusive')),
  confirmed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace,project,id),
  CHECK((test_attempt IS NOT NULL) OR (node IS NOT NULL))   -- precise scope mandatory (5.9.5)
);

CREATE TABLE failure_classifications (          -- append-only history
  workspace uuid, project uuid, failure uuid NOT NULL,
  seq int NOT NULL, classification text NOT NULL CHECK(classification IN (...same...)),
  rationale text NOT NULL DEFAULT '', evidence jsonb NOT NULL DEFAULT '[]',
  actor_type text NOT NULL CHECK(actor_type IN ('human','agent','system')), actor_id uuid,
  kind text NOT NULL CHECK(kind IN ('proposal','confirmation','reclassification')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(failure, seq),
  FOREIGN KEY(workspace,project,failure) REFERENCES failures(id)
);
CREATE TRIGGER immutable_fc BEFORE UPDATE OR DELETE ON failure_classifications FOR EACH ROW EXECUTE FUNCTION reject_change();
```

- Hybrid model: agent row `kind='proposal'` → human `kind='confirmation'` or later `kind='reclassification'` with reason. `failures.classification` always mirrors the latest confirmed value; history table is the truth. `skipped` is not representable (Domain Model 5.9.6). Auto-created only on failed/error/inconclusive attempts; **no automatic Defect creation** (5.9.7).

### 1.9 Defect — new (`defects`, `defect_links`, `defect_external_mappings`)

```sql
CREATE TABLE defects (
  workspace uuid, project uuid, id uuid NOT NULL DEFAULT gen_random_uuid(),
  key text NOT NULL, title text NOT NULL, description text NOT NULL DEFAULT '',
  severity text NOT NULL DEFAULT 'major' CHECK(severity IN ('trivial','minor','major','critical','blocker')),
  status text NOT NULL DEFAULT 'open'
    CHECK(status IN ('open','in_progress','resolved','closed','rejected','deferred')),
  created_by uuid NOT NULL REFERENCES principals, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace,project,id), UNIQUE(workspace,project,key),
  FOREIGN KEY(workspace,project) REFERENCES projects
);
CREATE TABLE defect_links (                    -- many-to-many, precise associations
  defect uuid NOT NULL, failure uuid REFERENCES failures(id),
  test_case uuid, task uuid, run uuid, attempt uuid,
  created_by uuid NOT NULL REFERENCES principals, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(defect, failure, test_case, task, run, attempt)   -- per target nullable-unique via sentinel handling in Go
);
CREATE TABLE defect_external_mappings (
  defect uuid NOT NULL, provider text NOT NULL,               -- 'jira'|'gitlab'|...
  external_id text NOT NULL, url text NOT NULL,
  sync_state text NOT NULL DEFAULT 'linked' CHECK(sync_state IN ('linked','pending','conflict','error')),
  last_synced_at timestamptz, last_sync_metadata jsonb,
  PRIMARY KEY(defect,provider), UNIQUE(provider,external_id)
);
```

- Defect exists without external tracker (FR-12); mappings carry sync state; sync conflicts surfaced, never overwriting local audit (Domain Model 5.10). Defect status ≠ Failure status.

### 1.10 QA Decision — new (`qa_decisions`)

```sql
CREATE TABLE qa_decisions (
  workspace uuid, project uuid, id uuid NOT NULL DEFAULT gen_random_uuid(),
  task uuid REFERENCES tasks(id), test_cycle uuid REFERENCES test_cycles(id),
  value text NOT NULL CHECK(value IN ('pass','conditional_pass','fail','blocked','not_assessed')),
  rationale text NOT NULL DEFAULT '', evidence jsonb NOT NULL DEFAULT '[]',
  related jsonb NOT NULL DEFAULT '{"failures":[],"defects":[],"waivers":[]}',
  policy_snapshot jsonb,
  superseded_by uuid REFERENCES qa_decisions(id),
  recommended_by uuid REFERENCES agents(id),               -- agent recommendation
  decided_by uuid NOT NULL REFERENCES principals,          -- human mandatory
  decided_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace,project,id),
  FOREIGN KEY(workspace,project,task) REFERENCES tasks(id),
  FOREIGN KEY(workspace,project,test_cycle) REFERENCES test_cycles(id),
  CHECK((task IS NULL) <> (test_cycle IS NULL))            -- exactly one scope
);
CREATE TRIGGER immutable_qad BEFORE UPDATE OR DELETE ON qa_decisions FOR EACH ROW EXECUTE FUNCTION reject_change();
```

- Exactly-one-scope CHECK (invariant 12). Append-only supersession: confirming a new decision sets `superseded_by` on the prior latest (the only update allowed; enforced via dedicated trigger allowing only that column). Human `decided_by` mandatory — **no agent may record a final Decision** (Domain Model 5.11 baseline). Agent recommendation stored on the same row (`recommended_by` + rationale), or as an earlier recommendation row referencing nothing — v1: recommendation is a field on the decision draft lifecycle handled in `qa_decision_drafts` (proposal state) to avoid agent-authored rows being confused as decisions; see API contract.

### 1.11 Waiver — new (`waivers`)

```sql
CREATE TABLE waivers (
  workspace uuid, project uuid, id uuid NOT NULL DEFAULT gen_random_uuid(),
  scope task|cycle..., rationale text NOT NULL, risk text NOT NULL,
  failure uuid REFERENCES failures(id), defect uuid REFERENCES defects(id),
  policy_exception jsonb,
  requested_by uuid NOT NULL REFERENCES principals, approved_by uuid REFERENCES principals,
  requested_at timestamptz NOT NULL DEFAULT now(), approved_at timestamptz,
  status text NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','approved','revoked','expired')),
  valid_until timestamptz, conditions text NOT NULL DEFAULT '',
  revoked_by uuid, revoked_at timestamptz, revoke_reason text,
  PRIMARY KEY(workspace,project,id)
);
```

- Independent, auditable; never mutates Failure/Defect/Attempt (5.12). Expiry evaluated lazily (status recomputed on read/scheduled sweep) — history preserved. Approval human + permission-controlled (`qa.waiver.approve`).

### 1.12 Agent Team — new (`agent_teams`, `agent_team_members`)

```sql
CREATE TABLE agent_teams (
  workspace uuid, project uuid, id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL, description text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES principals, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace,project,id), UNIQUE(workspace,project,name)
);
CREATE TABLE agent_team_members (
  team uuid NOT NULL, member_kind text NOT NULL CHECK(member_kind IN ('human','agent')),
  member_id uuid NOT NULL,                          -- principals.id or agents.id
  role text NOT NULL, capability text NOT NULL DEFAULT '',
  responsibility text NOT NULL DEFAULT '',
  authority jsonb NOT NULL DEFAULT '{}',            -- explicit scopes, e.g. {"execute":true,"approve":false}
  PRIMARY KEY(team, member_kind, member_id)
);
```

- Referenced by Workflow graph JSON (a team is a Workflow configuration element); membership alone grants nothing — authority enforced server-side at action time against the **intersection** of team authority, Workflow configuration, and Workspace policy (Brief §10: agent authority never exceeds either).

### 1.13 QA Report — new (`qa_reports`)

```sql
CREATE TABLE qa_reports (
  workspace uuid, project uuid, id uuid NOT NULL DEFAULT gen_random_uuid(),
  report_type text NOT NULL, scope jsonb NOT NULL,      -- {project|task|cycle|date_range|runs[]}
  sections jsonb NOT NULL, snapshot jsonb NOT NULL,     -- full computed snapshot incl. metric numerators/denominators/exclusions
  metrics_version text NOT NULL, generated_by uuid NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace,project,id)
);
```

- Point-in-time snapshot; metrics computed per Domain Model §7 with every metric carrying `{value, numerator, denominator, scope, exclusions, time_window, calc_version}` and `N/A` when denominator is 0/unavailable — never `0`.

### 1.14 Evidence — extend (`evidence`)

```sql
CREATE TABLE evidence (
  workspace uuid, project uuid, id uuid NOT NULL DEFAULT gen_random_uuid(),
  kind text NOT NULL,               -- screenshot|video|api_request|api_response|log|browser_metadata|device_metadata|performance|note|accessibility|security_repro|file
  source text NOT NULL DEFAULT 'upload',
  media_type text, digest text, size_bytes int, artifact uuid REFERENCES artifacts(id),  -- reuse existing object store
  scope_kind text NOT NULL CHECK(scope_kind IN ('attempt','step','failure','defect','decision','execution','run')),
  scope_id uuid NOT NULL,
  actor_type text NOT NULL CHECK(actor_type IN ('human','agent','system')), actor_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  retention_state text NOT NULL DEFAULT 'active' CHECK(retention_state IN ('active','expired','unavailable')),
  expires_at timestamptz,
  PRIMARY KEY(workspace,project,id), CHECK((scope_kind='run') = (artifact IS NULL OR scope_kind<>'run' OR true)) -- precise-scope rule enforced in Go
);
```

- **Precise-scope rule (invariant 11):** API rejects associations broader than the most precise known scope (Go-level validation: an attachment targeting a Run when an Attempt/step is known → 422 with the suggested scope).
- Reuses `artifacts`/`artifact_objects` for bytes; adds scope, policy handling, and retention state. Missing **required** evidence marks outcome `Evidence Incomplete` (flag on `test_attempts.context` / dedicated `evidence_complete boolean` column) without blocking recording; override requires permission + reason (audited).

### 1.15 Actor typing — extend `audit`

```sql
ALTER TABLE audit ADD COLUMN actor_type text NOT NULL DEFAULT 'human' CHECK(actor_type IN ('human','agent','system'));
ALTER TABLE audit ADD COLUMN actor_agent uuid REFERENCES agents(id);
```

- Human audit rows unchanged; agent-initiated actions record `actor_type='agent'` + `actor_agent`. Existing rows backfill as `'human'` (conservative default).

## 2. State machines (summary)

| Entity | States | Valid transitions |
|---|---|---|
| Task | draft, open, in_progress, ready_for_qa, in_qa, qa_complete, cancelled, on_hold | draft→open; open→in_progress; in_progress→ready_for_qa; ready_for_qa→in_qa; in_qa→qa_complete; open/in_progress/in_qa→on_hold→previous; open/in_progress/on_hold→cancelled; qa_complete→in_progress (reopen on failed verification) |
| Test Cycle | planned, active, completed, cancelled | planned→active; active→completed; planned/active→cancelled |
| Test Case | draft, in_review, approved, deprecated, archived | draft→in_review; in_review→approved; in_review→draft (reject); approved→deprecated; deprecated→archived |
| Test Suite | same as Test Case | same |
| Test Execution | final_outcome derived | set by attempt policy only |
| Defect | open, in_progress, resolved, closed, rejected, deferred | open→in_progress→resolved→closed; open→rejected/deferred; deferred→open |
| QA Decision | (record) confirmed, superseded | append + supersede only |
| Waiver | requested, approved, revoked, expired | requested→approved; requested→revoked?; approved→revoked; approved→expired (lazy) |
| Run | existing projection states unchanged | unchanged; plus cycle-assignment event |

All transitions validated server-side in Go transition validators shared with tests (Brief §7).

## 3. Idempotency and concurrency

- Creation endpoints for Task/Run/Decision/Waiver take `Idempotency-Key` (workspace-scoped unique, pattern identical to `runs.request_key`). Duplicate identical request → same resource (200 replay); conflicting → 409.
- Decision confirmation, classification confirmation, waiver approval: idempotent by state (re-confirming latest returns current record; re-confirming a superseded record → 409).
- Optimistic concurrency: mutable entities (Task, Defect) carry `updated_at` CAS or `version` int; Test Case/Suite edits use revision CAS like drafts.
- Event dedup: all writes from Temporal activities / runner callbacks carry attempt-scoped idempotency keys; attempt creation guarded by `UNIQUE(test_execution,attempt_no)`; Defect/Decision creation guarded by request keys so duplicate event delivery cannot duplicate them (Brief §7).

## 4. Index/search

- List endpoints paginated (keyset by `created_at,id`), filterable (status/type/date), text search on Task title/key via GIN (above).
- Metrics queries indexed: `test_executions(final_outcome)`, `test_attempts(test_execution)`, `failures(classification, confirmed)`, `defect_external_mappings(sync_state)`.

## 5. Audit requirements

Every mutating endpoint calls the existing `q.audit(action, resource)`; new actions added (`task.create`, `cycle.complete`, `case.approve`, `attempt.retry`, `classification.confirm`, `defect.link`, `decision.confirm`, `waiver.approve`, `evidence.attach`, `run.cycle_assign`). Actor type recorded per §1.15. Reads of expired evidence audited (existing artifact-read audit reused).

## 6. Retention and deletion

- Evidence retention: workspace/project-configurable TTL; expiry flips `retention_state='expired'`, bytes dropped (existing `artifact_objects` pattern), metadata kept — metrics keep counting the outcome with "evidence unavailable" flag, never falsified (Domain Model 5.8).
- No hard deletes for tasks/cycles/executions/attempts/decisions/waivers/classifications; archive/status only. Evidence/GDPR deletion honored by expiring evidence + anonymizing `actor_id` in evidence rows on request (open governance decision flagged for Product).

## 7. Migration sequencing

Two migrations: `016_domain_core.sql` (tasks, cycles, test case/suite, executions/attempts, run extensions) and `017_quality.sql` (failures/classifications, defects, decisions, waivers, teams, reports, evidence, audit columns). See `backend-implementation-plan.md` for phasing and `backend-integration-design.md` for Defect sync boundaries.

## 8. Backfill impact

- Existing `runs` rows: `task=NULL` allowed ( grandfathered), `retry_policy` default `{"max_attempts":1}`. New runs enforce Task.
- `audit.actor_type` backfill `'human'`.
- Existing step outputs (`test-suite-v1` from `test-case-creator` steps) are **not** auto-promoted into `test_cases` — promotion is an explicit user action per FR-06/Domain Model 5.5 (generated content requires review). The API offers a "propose as Test Case draft" action that copies such output into a draft.
