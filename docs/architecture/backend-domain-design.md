# Backend Domain Design — Torveth
**Status:** Backend assignment — **v1.2.3** (v1.2.3 targeted consistency remediation applied; awaiting Product implementation-readiness approval — **not approved for implementation**)
**Date:** 2026-12-29
**Inputs:** Domain Model Specification v1.0, PRD v1.0, Backend Agent Brief v1.0, UX Design v1.2, Backend Architecture Review v1.1, v1.2.2 remediation brief (P0-1…P0-11, P1-1…P1-13)
**Repository evidence base:** `origin/main` @ `e7f7846` (verified in this review: migration `016_admin_step_types.sql` is the latest migration; `008_evidence.sql` / `artifacts.go` are the legacy Artifact subsystem; `members.role` is `admin|owner|editor|viewer|removed`; `audit.actor` is a nullable FK to `principals`)
**Evidence labels used throughout:** **[Verified]** = checked in the repository at `e7f7846` · **[Reported]** = stated by the previous agent, not independently re-verified here · **[Proposed]** = new design for future implementation (nothing in this document is implemented by this milestone).

## 0. Design principles

1. **Extend, don't replace.** New tables reference existing `workspaces`, `projects`, `runs`, `versions`, `members`, `principals`, `agents`. No existing table is dropped or loosened.
2. **Immutability via triggers**, exactly as `versions`, `runs`, `audit` are protected today (`reject_change()` in `migrations/002_registry.sql`, `003_runs.sql`) **[Verified]**.
3. **PostgreSQL is the system of record** for all product entities; Temporal remains orchestration-only (ADR-002). Temporal history is never queried to derive product state.
4. **Append-only event tables** instead of mutating supposedly immutable rows; every event stream has a deterministic sequence (never ordering by timestamp alone) (P1-13).
5. **Composite-key discipline.** Every table with PK `(workspace, project, id)` is referenced with the matching three-column FK; workspace-scoped registry tables (`agents`, `agent_teams`) are referenced with `(workspace, id)`. Every composite FK in this document is checked against a declared PK/UNIQUE in §17.
6. **Forward-only checksummed migrations** in the existing `internal/control/migrations/NNN_name.sql` convention (single transaction under lock, `migrate.go`).
7. **Capability-first authorization** (ADR-005, §12): every new endpoint checks a canonical capability from the single registry; `members.role` is only a default-seed layer.
8. **Database-enforced invariants where possible**; where a cross-row invariant cannot be a CHECK, the exact locking transaction that enforces it is specified (§16).

### 0.1 Canonical terminology (normative — used identically in every document)

| Term | Definition |
|---|---|
| Attempt status | `queued → running → completed` or `queued\|running → cancelled`. Lifecycle field, never an outcome. |
| Attempt outcome | `passed \| failed \| blocked \| skipped \| inconclusive \| error` — present **iff** status = `completed`. `error` always carries `error_kind`. |
| Active Attempt | An attempt with status `queued` or `running` (at most one per execution — partial unique index). |
| Latest Completed Attempt | Highest `attempt_no` among attempts with status `completed` (historical information only). |
| Historical Attempt | Any terminal attempt (`completed` or `cancelled`), retained forever. |
| Execution lifecycle | `test_executions.lifecycle ∈ {in_progress, finalized}`. `in_progress` while any attempt is active; `finalized` once no attempt is active and the finality rule has run. |
| Finalized Execution | An execution with `lifecycle = 'finalized'`. |
| Final outcome | `test_executions.final_outcome`, set once per finalization. While `in_progress` it is always NULL. The all-cancelled case is the open Product decision PD-FC-1 (nullability/constraint deferred — §5.5). |
| Latest completed outcome | The outcome of the Latest Completed Attempt — informational; **never** a substitute for `final_outcome`. |
| Version content state | The immutable content row `test_case_versions` / `test_suite_versions`. A version row is created as a Draft and never modified. |
| Review event | An append-only row in `case_review_events` / `suite_review_events` (`submit_review`, `approve`, `reject`, `deprecate`, `archive`). |
| Effective review state | Derived from the highest-`seq` review event of a concrete version; `draft` when no event exists. |
| Current Draft version | Highest `version` of a case/suite whose effective review state is `draft` (only this version may be submitted or edited further). |
| Latest Approved version | `max(version)` whose effective review state is `approved` (never the latest edited version). |
| Evidence completeness | Historical, computed at attempt finalization from the pinned evidence policy; stored on the attempt (`evidence_complete`). |
| Evidence availability | Current binary state: `evidence.retention_state ∈ {active, expired, deleted}` — reported separately from completeness. |
| Report scope | Validated JSON object selecting the data set (§13.2). |
| Report preview | Read-only computation over a single REPEATABLE READ snapshot; nothing persisted. |
| Report snapshot | Immutable `qa_reports` row: scope, sections, computed metrics, provenance, `calc_version`, `schema_version`, `data_as_of`. |
| `calc_version` | Formula tag of the metric formulas used. Always `metrics-draft-N` until Product sign-off (Metrics gate, brief §9). |
| `metrics_version` | Schema/definition version of the metric envelope; `metrics-draft-N` until sign-off (Metrics gate, brief §9). |
| `schema_version` | Version of the stored report payload (`report-v1`). |

**Canonical actor representation** (used in every new table that records who acted):

```sql
-- actor columns (pattern; repeated per table)
actor_type       text NOT NULL CHECK(actor_type IN ('human','agent','system')),
actor_principal  uuid REFERENCES principals(id),          -- required iff actor_type='human'
actor_agent      uuid,                                    -- required iff actor_type='agent'
-- composite FK to the existing workspace-scoped registry (migrations/013_agents.sql):
FOREIGN KEY(workspace, actor_agent) REFERENCES agents(workspace, id),
CHECK (
  (actor_type='human'  AND actor_principal IS NOT NULL AND actor_agent IS NULL) OR
  (actor_type='agent'  AND actor_principal IS NULL     AND actor_agent IS NOT NULL) OR
  (actor_type='system' AND actor_principal IS NULL     AND actor_agent IS NULL)
)
```

Humans are `principals` (`001_identity.sql`) **[Verified]**; AI agents are workspace-scoped `agents` (`013_agents.sql`) **[Verified]**; `system` covers code-driven actions with both references NULL.

**Polymorphic-reference integrity strategy** (used only for `evidence.scope_id`, `defect_links.target`, `waivers.linked_id`, `task_external_changes`-free targets): the `*_kind` column is a CHECK-constrained enum; the target UUID is validated in the same transaction by one Go resolver that takes `SELECT ... FOR KEY SHARE` on the concrete target row and verifies its `(workspace, project)` matches the referencing row. Documented strategy; no tautological SQL CHECKs.

## 1. Migrations (canonical identifiers — used identically in `backend-implementation-plan.md`)

| Migration | Phase | Contents |
|---|---|---|
| `017_tasks_cycles_grants.sql` | 1 | `member_grants`, `idempotency_keys`, `audit` actor columns, system principal row, `tasks`, `test_cycles`, `run_cycle_assignments` (+ `enforce_open_cycle()` trigger, `run_current_cycle` view), `runs` extensions (`task`, `timeout_seconds`) |
| `018_test_assets.sql` | 2 | `test_cases`, `test_case_versions`, `case_review_events`, `test_suites`, `test_suite_versions`, `suite_review_events`, `test_executions`, `test_attempts` |
| `019_manual_evidence.sql` | 3 | `manual_activities`, `manual_activity_submissions`, `evidence_uploads`, `evidence_upload_parts`, `evidence`, `evidence_parts` |
| `020_quality.sql` | 4 | `failures`, `failure_classifications`, `defects`, `defect_links`, `defect_confirmation_history`, `qa_decision_drafts`, `qa_decisions`, `qa_decision_supersessions`, `waivers` |
| `021_teams_reports.sql` | 5 | `agent_teams`, `agent_team_versions`, `versions.team_pins`, `requirement_inventories`, `requirement_inventory_items`, `qa_reports`, `report_jobs` |
| `022_integrations.sql` | 6 (P1) | `integrations`, `integration_jobs`, `task_external_mappings`, `task_external_changes`, `defect_external_mappings` |

**Numbering basis:** the latest existing migration at `origin/main` @ `e7f7846` is **`016_admin_step_types.sql`** **[Verified]**. New migrations start at `017`. No existing migration is modified; no migration is applied in this milestone.

**Correction (v1.2.2, A-1):** `member_grants` moved from the old `021` to **`017`**, because every Phase 1 endpoint is capability-checked (`task.manage`, `run.start`, `run.cancel`, `workspace.grants`). A capability registry that does not exist until Phase 5 would force Phase 1 to fall back to role checks — contradicting P0-3/P1-11.

## 2. Task (`017`)

```sql
CREATE TABLE tasks (
  workspace uuid NOT NULL REFERENCES workspaces,
  project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  key text NOT NULL CHECK(length(key) BETWEEN 1 AND 64),
  title text NOT NULL CHECK(length(title) BETWEEN 1 AND 300),
  description text NOT NULL DEFAULT '',
  task_type text NOT NULL DEFAULT 'feature',
  status text NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','open','in_progress','ready_for_qa','in_qa','qa_complete','on_hold','cancelled')),
  resumed_status text CHECK(resumed_status IN ('open','in_progress','ready_for_qa','in_qa')),
  priority text CHECK(priority IN ('low','medium','high','urgent')),
  acceptance_criteria text NOT NULL DEFAULT '',
  source_links jsonb NOT NULL DEFAULT '[]',
  target_version text,
  archived boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES principals(id),
  updated_by uuid REFERENCES principals(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  UNIQUE(workspace, project, key),
  FOREIGN KEY(workspace, project) REFERENCES projects(workspace, id),
  CHECK((status='on_hold') = (resumed_status IS NOT NULL))
);
CREATE INDEX tasks_status ON tasks(workspace, project, status) WHERE NOT archived;
CREATE INDEX tasks_search ON tasks USING gin(to_tsvector('simple', title || ' ' || key));
```

**Identity/ownership:** Project. **Archive:** `archived=true` + audit; archived tasks are read-only (no transitions, no Run start, no Cycle create/assign — §2.2), excluded from lists by default, never deleted; unarchive restores the pre-archive status (stored in the audit entry; the `status` column is not changed by archiving). **Idempotency:** creation accepts `Idempotency-Key`. **Task exists independently of Runs.**

### 2.1 Task transition matrix (exact — PD-TL-5)

| From | To | Capability | Notes |
|---|---|---|---|
| draft | open | `task.manage` | initial activation |
| open | in_progress, on_hold, cancelled | `task.manage` | `resumed_status='open'` when entering on_hold |
| in_progress | ready_for_qa, on_hold, cancelled | `task.manage` | `resumed_status='in_progress'` |
| ready_for_qa | in_qa, on_hold, cancelled | `task.manage` | `resumed_status='ready_for_qa'` |
| in_qa | qa_complete, on_hold, cancelled | `task.manage` | `resumed_status='in_qa'` |
| on_hold | `<resumed_status>`, cancelled | `task.manage` | resume restores the stored status (PD-TL-4) |
| qa_complete | in_progress | `task.manage` | **explicit reopen only** (`POST .../reopen`, PD-TL-3) |
| cancelled | — | — | terminal |
| any non-cancelled | (archive flag) | `task.manage` | orthogonal; unarchive restores the pre-archive status |

Enforced by one table-driven Go validator, unit-tested (ADR-008); transitions lock the task row `FOR UPDATE`; run start locks the same row `FOR SHARE` (§2.2).

### 2.2 Task Status × Run Start Eligibility matrix (P0-2 — complete; no incomplete prohibited list)

| Task status | Start new Run? | Transition required first | Assign existing Run to a Cycle? | Capability (start / assign) |
|---|---|---|---|---|
| `draft` | **No** — 422 `task.run_ineligible` (`reason: "draft"`) | `draft → open` | Yes (a pre-existing Run cannot exist for a draft task; the rule is uniform) | `run.start` / `task.manage` |
| `open` | **Yes** | — | Yes | `run.start` / `task.manage` |
| `in_progress` | **Yes** | — | Yes | `run.start` / `task.manage` |
| `ready_for_qa` | **Yes** | — | Yes | `run.start` / `task.manage` |
| `in_qa` | **Yes** | — | Yes | `run.start` / `task.manage` |
| `qa_complete` | **No** — 422 `task.run_ineligible` (`reason: "qa_complete"`) | **explicit reopen** `qa_complete → in_progress` (`POST P/tasks/{task}/reopen`) | Yes (membership changes do not start execution; they cannot bypass Reopen) | `run.start` / `task.manage` |
| `on_hold` | **No** — 422 `task.run_ineligible` (`reason: "on_hold"`) | resume `on_hold → <resumed_status>` | Yes | `run.start` / `task.manage` |
| `cancelled` | **No** — 409 `task.terminal` | none (terminal) | **No** — 409 `task.terminal` | `run.start` / `task.manage` |
| `archived = true` (any status) | **No** — 422 `task.run_ineligible` (`reason: "archived"`) | unarchive | **No** — 409 `task.archived` | `run.start` / `task.manage` |

Rules (normative, identical in API Contracts §1/§3, Execution Design §2, ADRs, Implementation Plan Phase 1, UX Impact):
- **Run start is permitted iff** `archived = false` **and** `status IN ('open','in_progress','ready_for_qa','in_qa')`. Everything else is rejected server-side. `qa_complete` requires the explicit Reopen transition.
- **Run–Cycle assignment** (assign/revoke/reassign of an existing Run) is permitted iff the Task is **not `cancelled`** and **not archived**; it never requires Reopen because it creates no Run and no Attempt. Cycle create/activate/complete/cancel are likewise permitted on any non-cancelled, non-archived Task.
- **Race safety:** `POST P/runs` acquires the Task row `SELECT ... FOR SHARE` (lock order step 1, §3.2) before validating eligibility; a concurrent Task transition/archive takes `SELECT ... FOR UPDATE` (step 1 only) and therefore serializes with the start. The eligibility check is evaluated against the committed Task row at commit time. If a `cycle` is supplied, the Cycle row is then locked `FOR UPDATE` (step 3).
- A final QA Decision never changes Task status; a Task transition never records a Decision.

## 3. Test Cycle (`017`) and Run–Cycle assignment events

```sql
CREATE TABLE test_cycles (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  task uuid NOT NULL,
  name text NOT NULL CHECK(length(name) BETWEEN 1 AND 200),
  purpose text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'planned' CHECK(status IN ('planned','active','completed','cancelled')),
  completion_summary jsonb,
  completed_by uuid REFERENCES principals(id),
  completed_at timestamptz,
  cancelled_by uuid REFERENCES principals(id),
  cancelled_at timestamptz,
  created_by uuid NOT NULL REFERENCES principals(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, project) REFERENCES projects(workspace, id),
  FOREIGN KEY(workspace, project, task) REFERENCES tasks(workspace, project, id),
  CHECK((status='completed') = (completed_at IS NOT NULL)),
  CHECK((status='cancelled') = (cancelled_at IS NOT NULL))
);
CREATE INDEX test_cycles_task ON test_cycles(workspace, project, task, status);
```

Lifecycle: `planned→active`; `active→completed`; `planned|active→cancelled`. Completion is rejected while any currently-assigned Run is non-terminal (PD-RC-6). Completion never mutates or locks its Runs. Every status transition locks the cycle row `FOR UPDATE` (§3.2).

### 3.1 Run–Cycle assignment: append-only event model (PD-RC-1…8, ADR-003)

```sql
CREATE TABLE run_cycle_assignments (
  workspace uuid NOT NULL, project uuid NOT NULL,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  run uuid NOT NULL,
  test_cycle uuid NOT NULL,
  event text NOT NULL CHECK(event IN ('assigned','revoked')),
  revoked_assignment bigint,                -- references the exact assignment event being revoked
  reason text NOT NULL DEFAULT '',
  actor_type text NOT NULL CHECK(actor_type IN ('human','agent','system')),
  actor_principal uuid REFERENCES principals(id),
  actor_agent uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, run, seq),
  UNIQUE(workspace, project, run, test_cycle, seq),   -- composite FK target (includes test_cycle)
  FOREIGN KEY(workspace, project, run) REFERENCES runs(workspace, project, id),
  FOREIGN KEY(workspace, project, test_cycle) REFERENCES test_cycles(workspace, project, id),
  FOREIGN KEY(workspace, project, run, test_cycle, revoked_assignment)
    REFERENCES run_cycle_assignments(workspace, project, run, test_cycle, seq),
  FOREIGN KEY(workspace, actor_agent) REFERENCES agents(workspace, id),
  CHECK((event='revoked') = (revoked_assignment IS NOT NULL)),
  CHECK (
    (actor_type='human' AND actor_principal IS NOT NULL AND actor_agent IS NULL) OR
    (actor_type='agent' AND actor_principal IS NULL AND actor_agent IS NOT NULL) OR
    (actor_type='system' AND actor_principal IS NULL AND actor_agent IS NULL)
  )
);
CREATE UNIQUE INDEX rca_one_revocation ON run_cycle_assignments(workspace, project, run, revoked_assignment)
  WHERE event='revoked';                    -- an assignment is revoked at most once
CREATE INDEX rca_run ON run_cycle_assignments(workspace, project, run, seq);
CREATE INDEX rca_cycle ON run_cycle_assignments(workspace, project, test_cycle) WHERE event='assigned';
```

- **No `runs.test_cycle` column exists** (PD-RC-7). Assignment at run creation is an `assigned` event inserted in the same transaction as the run.
- **Current Cycle of a Run** — the unique unrevoked `assigned` event; at most one exists (enforced by the insert trigger below). Queryable via view:
```sql
CREATE VIEW run_current_cycle AS
SELECT a.workspace, a.project, a.run, a.test_cycle, a.seq AS assigned_seq
FROM run_cycle_assignments a
WHERE a.event='assigned'
  AND NOT EXISTS (
    SELECT 1 FROM run_cycle_assignments v
    WHERE v.workspace=a.workspace AND v.project=a.project AND v.run=a.run
      AND v.event='revoked' AND v.revoked_assignment=a.seq
  );
```
- **Each revocation references the exact assignment event** (`revoked_assignment`); the composite self-FK includes `test_cycle`, so a revocation row can only revoke an assignment of the same Run and Cycle.
- **Terminal Runs may be assigned** (PD-RC-2) — no run-state restriction on assignment.

### 3.2 Transaction and locking protocol (P0-1; **v1.2.3 R1 — single authoritative lock order**)

**Global lock acquisition order (normative; every operation below acquires locks in exactly this order):**

| Step | Lock | Mode | Acquired by |
|---|---|---|---|
| 1 | Task row (`tasks(workspace, project, id)`) | `FOR SHARE` for Run start, Cycle create/activate/complete/cancel, Run–Cycle assign/reassign/revoke; `FOR UPDATE` for Task transition/archive | All Run/Cycle operations; Task transitions take **only** step 1 |
| 2 | Run membership advisory lock `pg_advisory_xact_lock(hashtextextended('torveth:run_cycle:' \|\| run_id, 0))` | transaction-scoped advisory | assign / reassign / revoke only (Run start creates a new Run and takes no step 2) |
| 3 | Cycle row(s) `test_cycles(workspace, project, id)` | `FOR UPDATE`; when two rows are needed (reassignment) `ORDER BY id` ascending (deterministic uuid order); the `enforce_open_cycle` trigger takes `FOR SHARE` on the row it validates | Run start (if `cycle` supplied), assign, reassign (source + destination), revoke (current cycle), activate, complete, cancel |

**Order table per operation:**

| Operation | Step 1 (Task) | Step 2 (Run advisory) | Step 3 (Cycle rows `FOR UPDATE`) |
|---|---|---|---|
| `POST P/runs` (start) | `FOR SHARE` (eligibility) | — | optional `cycle`: one row |
| `POST P/runs/{run}/cycle` (assign) | `FOR SHARE` (task not cancelled/archived) | lock `run` | destination cycle (one row) |
| `POST P/runs/{run}/cycle` with `replace:true` (reassign) | `FOR SHARE` | lock `run` | source + destination, ascending `id` |
| `POST P/runs/{run}/cycle/revoke` | `FOR SHARE` | lock `run` | current cycle (one row) |
| `POST P/cycles/{cycle}/complete` | `FOR SHARE` | — | one row |
| `POST P/cycles/{cycle}/cancel` | `FOR SHARE` | — | one row |
| `POST P/cycles/{cycle}/activate` | `FOR SHARE` | — | one row |
| `POST P/tasks/{task}/cycles` (create) | `FOR SHARE` | — | — (no existing cycle row) |
| Task transition / archive | `FOR UPDATE` | — | — |

**Why this order (R1):**
- **Task first** makes Run start, Cycle operations and Task transitions (including `→ qa_complete`, `→ cancelled`, archive) mutually serialized on the Task row: a Task transition takes only `FOR UPDATE` on the Task and never acquires a Cycle or Run lock, so no wait cycle can include a Task transition. A `FOR SHARE` holder re-reads the committed Task row after a concurrent `UPDATE` (READ COMMITTED lock re-evaluation) and rejects eligibility.
- **Run advisory before Cycle rows** serializes membership operations on one Run (assign vs reassign vs revoke) before they touch Cycle rows.
- **Cycle rows in ascending `id` order** prevents deadlock between two reassignments touching the same pair of Cycles in opposite directions.
- **Completion takes Task `FOR SHARE` then its Cycle row `FOR UPDATE`** — the same order as Run start and assign — and checks membership **after** acquiring the Cycle lock; a concurrent assign either committed before (and is visible to completion's membership query) or is blocked on the Cycle row (and fails the `enforce_open_cycle` trigger once the Cycle is committed as completed).
- **The `enforce_open_cycle` trigger** takes `FOR SHARE` on the Cycle row at step 3. When the transaction already holds `FOR UPDATE` on that row (the normal path), the same-transaction `FOR SHARE` is compatible; if a path inserts without a pre-lock, the trigger's `FOR SHARE` still conflicts with completion's `FOR UPDATE` and re-reads the committed status under READ COMMITTED. A trigger never acquires a Task or Run lock, so it cannot introduce a new lock order edge.
- **Why a per-Run lock alone is insufficient (and is not claimed):** completion reads membership across Runs; a per-Run lock serializes membership changes for one Run but does not exclude a concurrent assignment of another (or the same) Run from committing between completion's membership check and its status update. The shared Task + Cycle row locks — plus the trigger — close that window.

**Deadlock argument:** every transaction acquires locks in the non-decreasing order Task → Run advisory → Cycle rows (ascending id). Task transitions hold only the Task lock. No transaction holds a Cycle lock while requesting a Task or Run lock; no transaction holds a Run lock while requesting a Task lock. Therefore the wait-for graph cannot contain a cycle.

```sql
CREATE FUNCTION enforce_open_cycle() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s text;
BEGIN
  SELECT status INTO s FROM test_cycles
   WHERE workspace=NEW.workspace AND project=NEW.project AND id=NEW.test_cycle
   FOR SHARE;
  IF s IS NULL OR s NOT IN ('planned','active') THEN
    RAISE EXCEPTION 'cycle_closed' USING ERRCODE='23514';
  END IF;
  IF NEW.event='assigned' THEN
    IF EXISTS (
      SELECT 1 FROM run_cycle_assignments a
      WHERE a.workspace=NEW.workspace AND a.project=NEW.project AND a.run=NEW.run
        AND a.event='assigned'
        AND NOT EXISTS (SELECT 1 FROM run_cycle_assignments v
                        WHERE v.workspace=a.workspace AND v.project=a.project AND v.run=a.run
                          AND v.event='revoked' AND v.revoked_assignment=a.seq)
    ) THEN
      RAISE EXCEPTION 'run_cycle_assigned' USING ERRCODE='23505';
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM run_cycle_assignments a
      WHERE a.workspace=NEW.workspace AND a.project=NEW.project AND a.run=NEW.run
        AND a.seq=NEW.revoked_assignment AND a.event='assigned'
        AND NOT EXISTS (SELECT 1 FROM run_cycle_assignments v
                        WHERE v.workspace=a.workspace AND v.project=a.project AND v.run=a.run
                          AND v.event='revoked' AND v.revoked_assignment=a.seq)
    ) THEN
      RAISE EXCEPTION 'assignment_not_current' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER rca_open_cycle BEFORE INSERT ON run_cycle_assignments
  FOR EACH ROW EXECUTE FUNCTION enforce_open_cycle();
CREATE TRIGGER immutable_rca BEFORE UPDATE OR DELETE ON run_cycle_assignments
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

**Run Start (`POST P/runs`)** — one transaction (existing endpoint, extended):
```
BEGIN;  -- READ COMMITTED (pgx default)
1. SELECT status, archived FROM tasks WHERE (workspace,project,id)=:task FOR SHARE      -- step 1
   missing -> 404 task.not_found
   not (archived=false AND status IN ('open','in_progress','ready_for_qa','in_qa'))
     -> 422 task.run_ineligible (reason) / 409 task.terminal (cancelled)
2. if cycle supplied:                                                                   -- step 3 (step 2 skipped)
     SELECT status, task FROM test_cycles WHERE (workspace,project,id)=:cycle FOR UPDATE
     missing -> 404 cycle.not_found
     task <> :task -> 422 cycle.task_mismatch
     status NOT IN ('planned','active') -> 409 cycle.closed
3. validate version published/immutable (existing), timeout override permitted (422 run.override_denied)
4. INSERT runs(task, timeout_seconds, ...) + projection PENDING_START
5. if cycle supplied: INSERT run_cycle_assignments(event='assigned')  -- trigger FOR SHARE on same cycle row
6. audit run.start; COMMIT; dispatch Temporal (existing REJECT_DUPLICATE)
```

**Assign (POST `P/runs/{run}/cycle`)** — one transaction:
```
BEGIN;  -- READ COMMITTED (pgx default)
1. SELECT status, archived FROM tasks t JOIN runs r ON r.workspace=t.workspace AND r.project=t.project AND r.task=t.id
     WHERE r.workspace=$1 AND r.project=$2 AND r.id=:run FOR SHARE OF t          -- step 1 (Task lock)
   missing -> 404 run.not_found; cancelled/archived -> 409 task.terminal / task.archived
2. pg_advisory_xact_lock(hashtextextended('torveth:run_cycle:' || :run, 0))       -- step 2
3. SELECT status, task FROM test_cycles WHERE (workspace,project,id)=:cycle FOR UPDATE  -- step 3
   missing -> 404 cycle.not_found; status NOT IN ('planned','active') -> 409 cycle.closed
4. cycle.task = run.task (else 422 cycle.task_mismatch)
5. SELECT assigned_seq, test_cycle FROM run_current_cycle WHERE run=:run
   - none: INSERT assigned -> 201
   - current = :cycle: idempotent 200 (no event)
   - current <> :cycle and replace is not true: 409 run.cycle_assigned
   - replace: lock source cycle FOR UPDATE too (source+destination already sorted ascending id:
              the statement in step 3 must select BOTH ids with ORDER BY id FOR UPDATE)
              INSERT revoked (revoked_assignment = current.assigned_seq, test_cycle = source)
              INSERT assigned (destination)
              -- both inserts in this one transaction; trigger re-checks both cycles are open
6. audit run.cycle_assign / run.cycle_reassign; COMMIT;
```
For `replace:true` the single step-3 statement is `SELECT ... FROM test_cycles WHERE id = ANY($1) ORDER BY id FOR UPDATE` with `$1 = {source_id, destination_id}` so the ascending-id order is applied before either row is locked.

**Revoke (POST `P/runs/{run}/cycle/revoke`)** — steps 1, 2, 3 (lock the current cycle row; read current assignment first, then lock that cycle), then `INSERT revoked` referencing the current assignment; `cycle_closed` → 409; no current → 409 `run.no_cycle`; already revoked → 409 `assignment.already_revoked`.

**Complete Cycle (POST `P/cycles/{cycle}/complete`)** — one transaction:
```
BEGIN;
1. SELECT task FROM test_cycles WHERE (workspace,project,id)=:cycle            -- plain read (no lock)
   missing -> 404 cycle.not_found
   SELECT 1 FROM tasks WHERE (workspace,project,id)=:task FOR SHARE           -- step 1 (Task lock)
2. SELECT status FROM test_cycles WHERE (workspace,project,id)=:cycle FOR UPDATE  -- step 3 (Cycle lock)
   if status = 'completed' -> idempotent 200; if status <> 'active' -> 409 cycle.not_active
3. SELECT r.id FROM run_current_cycle c JOIN runs r USING (workspace,project,id)
   JOIN projections p ON p.run = r.id
   WHERE c.test_cycle=:cycle AND p.state NOT IN ('COMPLETED','FAILED','CANCELLED')
   -- every member Run is checked AFTER the cycle lock is held; an assign that committed
   -- before this statement is visible; an assign blocked on the lock waits and then fails
   -- the trigger check because status becomes 'completed'
   if any -> 409 cycle.runs_active (body lists blocking run ids)
4. if unresolved failures exist and acknowledge_unresolved is not true -> 409 cycle.acknowledgement_required
5. UPDATE test_cycles SET status='completed', completed_at=now(), completed_by=:actor,
     completion_summary=:summary WHERE ... AND status='active'
6. audit cycle.complete; COMMIT;
```
**Cancel / activate Cycle** — same Task `FOR SHARE` → Cycle row `FOR UPDATE` order; `UPDATE ... SET status=...`; trigger then rejects any subsequent assign/revoke on that cycle (`cycle_closed`).

**Concurrency scenario matrix (READ COMMITTED; each row is an automated Phase 1 test):**

| # | Transaction A | Transaction B | Serialization point | Outcome |
|---|---|---|---|---|
| 1 | Assign Run to Cycle C | Complete C | C row lock (step 3) | A first → B sees member Run → 409 `cycle.runs_active`; B first → A sees C completed → 409 `cycle.closed` |
| 2 | Reassign Run from C1 to C2 | Complete C1 | C1 row lock (ascending order) | A first → B 409 `cycle.runs_active`; B first → A 409 `cycle.closed` (source closed) |
| 3 | Reassign Run from C1 to C2 | Complete C2 | C2 row lock | A first → B 409 `cycle.runs_active`; B first → A 409 `cycle.closed` (destination closed) |
| 4 | Reassign Run to C2 | Reassign same Run to C3 | Run advisory lock (step 2) | serialized: second sees current = C2 → 409 `run.cycle_assigned` unless it supplies `replace:true` and names C2 |
| 5 | Reassign Run to C2 | Reassign another Run to C1 (opposite pair) | Cycle rows ascending id | no deadlock; both succeed or fail per their own state |
| 6 | Run start with cycle C | Complete C | C row lock (step 3) | start first → membership inserted → complete 409 `cycle.runs_active`; complete first → start 409 `cycle.closed` |
| 7 | Run start | Task transition to `qa_complete`/`cancelled`/archive | Task row (step 1: SHARE vs UPDATE) | serialized: transition first → start re-reads and rejects 422/409; start first → transition proceeds after commit |
| 8 | Assign Run to Cycle | Task transition to `cancelled`/archive | Task row (step 1: SHARE vs UPDATE) | serialized: transition first → assign re-reads and rejects 409 `task.terminal`/`task.archived` |
| 9 | Revoke Run from C | Complete C | C row lock | revoke first → membership removed → complete sees no member → may complete; complete first → revoke 409 `cycle.closed` |
| 10 | Assign Run to C (second assignment, no replace) | Assign same Run to C2 | Run advisory lock (step 2) | second sees current assignment → 409 `run.cycle_assigned` |
| 11 | Revoke same assignment twice | — | Run advisory lock + `rca_one_revocation` | second 409 `assignment.already_revoked` |
| 12 | Cancel C | Assign Run to C | C row lock | cancel first → assign 409 `cycle.closed`; assign first → cancel succeeds (cancel allowed while active) |

**Error mapping:** trigger exceptions `cycle_closed` → 409 `cycle.closed`; `run_cycle_assigned` → 409 `run.cycle_assigned`; `assignment_not_current` → 409 `assignment.already_revoked`; unique violation `rca_one_revocation` → 409 `assignment.already_revoked`.

### 3.3 Run extensions (`017`)

```sql
ALTER TABLE runs ADD COLUMN task uuid;
ALTER TABLE runs ADD COLUMN timeout_seconds int CHECK(timeout_seconds BETWEEN 1 AND 86400);
ALTER TABLE runs ADD CONSTRAINT runs_task_fk FOREIGN KEY(workspace, project, task)
  REFERENCES tasks(workspace, project, id);
```
Removed from v1.0: `runs.test_cycle` and `runs.retry_policy` (PD-RS-3/7). **Correction (v1.2.2, A-2):** `runs.cancel_reason` is **removed** — `runs` carries the existing `pinned` trigger (`reject_change()`, `003_runs.sql` **[Verified]**) that rejects every UPDATE, so a `cancel_reason` column could never be written. The cancellation reason is recorded in the append-only `run_events.report` row (`{"cancel_reason": "...", "actor": ...}`) and surfaced in the projection; `runs.timeout_seconds` and `runs.task` are set at INSERT only. New runs **require** `task`; existing rows are grandfathered with `task=NULL`.

## 4. Test Case, Test Suite (`018`)

```sql
CREATE TABLE test_cases (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  key text NOT NULL CHECK(length(key) BETWEEN 1 AND 64),
  title text NOT NULL,
  archived boolean NOT NULL DEFAULT false,
  origin text NOT NULL DEFAULT 'manual' CHECK(origin IN ('manual','generated')),
  evidence_policy text NOT NULL DEFAULT 'recommended'
    CHECK(evidence_policy IN ('required','recommended','not_required')),
  created_by uuid NOT NULL REFERENCES principals(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  UNIQUE(workspace, project, key),
  FOREIGN KEY(workspace, project) REFERENCES projects(workspace, id)
);

CREATE TABLE test_case_versions (            -- identity + content only; NO review state on this row
  workspace uuid NOT NULL, project uuid NOT NULL,
  test_case uuid NOT NULL, version int NOT NULL CHECK(version >= 1),
  content jsonb NOT NULL,               -- spec-v1/test-suite-v1 compatible payload
  digest text NOT NULL,
  created_by uuid NOT NULL REFERENCES principals(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, test_case, version),
  FOREIGN KEY(workspace, project, test_case) REFERENCES test_cases(workspace, project, id)
);
CREATE TRIGGER immutable_tcv BEFORE UPDATE OR DELETE ON test_case_versions
  FOR EACH ROW EXECUTE FUNCTION reject_change();

CREATE TABLE case_review_events (             -- append-only review history per concrete version
  workspace uuid NOT NULL, project uuid NOT NULL,
  test_case uuid NOT NULL, version int NOT NULL,
  seq int NOT NULL CHECK(seq >= 1),
  action text NOT NULL CHECK(action IN ('submit_review','approve','reject','deprecate','archive')),
  reason text NOT NULL DEFAULT '',
  actor uuid NOT NULL REFERENCES principals(id),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, test_case, version, seq),
  FOREIGN KEY(workspace, project, test_case, version)
    REFERENCES test_case_versions(workspace, project, test_case, version),
  CHECK(action <> 'reject' OR length(reason) >= 1)
);
CREATE TRIGGER immutable_cre BEFORE UPDATE OR DELETE ON case_review_events
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

**Immutability vs review (ADR-013):** version rows hold identity + content only, frozen from creation; review actions are separate append-only events. No review field is stored on the version row.

- **Effective review state** is derived from the highest-`seq` event; default `draft`. Mapping: `submit_review→in_review`, `approve→approved`, `reject→rejected`, `deprecate→deprecated`, `archive→archived`. One tested derivation function is shared by API, suite resolution, run-start snapshotting and metrics.
- **Approval applies to a concrete version** (PD-TV-1); the parent `test_cases` row carries identity, archive flag, origin and evidence policy only.
- **Rejecting** appends a `reject` event with mandatory reason; content and prior events are unchanged. A rejected version is never re-opened or re-submitted — editing creates a new Draft version.
- **`latest_approved`** = `max(version)` whose effective review state is `approved` (PD-TV-3); one tested resolver, also used by the dry-run resolution endpoint.
- **Review transition matrix (Test Case and Suite — identical; P0-4):**

| Current effective state | Action | Next effective state | Capability | Preconditions / notes |
|---|---|---|---|---|
| draft | `submit_review` | in_review | `case.edit` | Only the **Current Draft version**; actor human |
| in_review | `approve` | approved | `case.approve` | actor human (QA Reviewer default) |
| in_review | `reject` | rejected | `case.approve` | reason required (CHECK) |
| in_review | `archive` | archived | `case.approve` | withdraw a submitted version |
| approved | `deprecate` | deprecated | `case.approve` | stops future `latest_approved` resolution; historical runs keep it |
| approved | `archive` | archived | `case.approve` | |
| rejected | `archive` | archived | `case.approve` | rejected can **never** return to draft or be approved |
| deprecated | `archive` | archived | `case.approve` | |
| draft | `archive` | archived | `case.edit` | discard an unsubmitted draft |
| archived | — | — | — | terminal |
| approved | `reject` | **not allowed** (422 `case.invalid_review_transition`) | — | an approved version is deprecated/archived, never rejected |
| rejected | `approve`, `submit_review` | **not allowed** (422) | — | edit creates a new draft version |

- **Serialized review transaction (P0-4):**
```
BEGIN;
1. SELECT 1 FROM test_case_versions WHERE (workspace,project,test_case,version)=:v FOR UPDATE  -- exclusive row lock
   (missing -> 404). Every review action locks the same version row, so concurrent reviewers serialize.
2. derive effective state from highest seq event; compare with request.expected_status
   - mismatch -> 409 case.review_conflict (body carries current effective_status)
3. validate action against the matrix above
   - invalid -> 422 case.invalid_review_transition
4. allocate seq := COALESCE(MAX(seq),0)+1 for (test_case, version)  -- PK guarantees uniqueness; lock serializes
5. INSERT case_review_events(...)
6. audit case.version.<action>; COMMIT;
```
  - Idempotency: `Idempotency-Key` replay returns the stored response (200) — the key table records the response; the same key with a different body → 409 `idempotency.conflict`. Without a key, repeating the *same* action when the current effective state already equals its target and the latest event is that same action by the same actor returns 200 with the current state (state-idempotent); any other conflicting action → 409 `case.review_conflict` (concurrent) or 422 `case.invalid_review_transition` (statically invalid).
  - Suites use the identical model via `suite_review_events` (same columns/CHECKs/trigger, PK `(workspace, project, test_suite, version, seq)`, FK to `test_suite_versions(workspace, project, test_suite, version)` which has `UNIQUE(workspace, project, test_suite, version)`).
  - Generated cases (`origin='generated'`) enter as draft versions and are never silently promoted.

```sql
CREATE TABLE test_suites (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  key text NOT NULL, name text NOT NULL,
  archived boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES principals(id), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id), UNIQUE(workspace, project, key),
  FOREIGN KEY(workspace, project) REFERENCES projects(workspace, id)
);
CREATE TABLE test_suite_versions (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  test_suite uuid NOT NULL, version int NOT NULL CHECK(version >= 1),
  members jsonb NOT NULL,   -- ordered [{test_case, case_version: int|null, policy: 'pinned'|'latest_approved'}]
  digest text NOT NULL,
  created_by uuid NOT NULL REFERENCES principals(id), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id), UNIQUE(workspace, project, test_suite, version),
  FOREIGN KEY(workspace, project, test_suite) REFERENCES test_suites(workspace, project, id)
);
CREATE TRIGGER immutable_tsv BEFORE UPDATE OR DELETE ON test_suite_versions
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```
- **Run-start resolution snapshot** (PD-TV-5/6, ADR-007): at Run start every suite member resolves to a concrete `(test_case, version)` and the resolved list — together with the case's `evidence_policy` at that moment — is persisted in `runs.plan`. Later edits cannot change historical Run contents. A suite member with `latest_approved` and no approved version is a **run-start resolution error** (422 `run.suite_unresolvable`), never silently skipped.
- **Version API derived fields (P1-7):** the version row's immutable columns are exactly `(workspace, project, test_case, version, content, digest, created_by, created_at)`. Response fields `effective_status`, `reviewer` (actor of the latest `approve` event when effective state is `approved`, else null), `approved_at` (occurred_at of that event), `is_latest_approved`, `is_current_draft` are **derived at read time** from review events — never columns.

## 5. Test Execution and Test Attempt (`018`)

```sql
CREATE TABLE test_executions (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run uuid NOT NULL, test_case uuid NOT NULL, test_case_version int NOT NULL,
  evidence_policy text NOT NULL CHECK(evidence_policy IN ('required','recommended','not_required')), -- pinned at run start
  lifecycle text NOT NULL DEFAULT 'in_progress' CHECK(lifecycle IN ('in_progress','finalized')),
  final_outcome text CHECK(final_outcome IN ('passed','failed','blocked','skipped','inconclusive','error')),
  final_attempt uuid,
  finalized_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  UNIQUE(workspace, project, run, test_case, test_case_version),  -- one logical Execution per Case Version per Run
  FOREIGN KEY(workspace, project, run) REFERENCES runs(workspace, project, id),
  FOREIGN KEY(workspace, project, test_case, test_case_version)
    REFERENCES test_case_versions(workspace, project, test_case, version),
  CHECK(lifecycle <> 'in_progress' OR final_outcome IS NULL),   -- no final outcome while in progress
  CHECK((lifecycle='finalized') = (finalized_at IS NOT NULL))
  -- PD-FC-1 (OPEN): whether final_outcome must be NOT NULL when finalized is NOT constrained here.
  -- The constraint is added by the migration that ratifies PD-FC-1 (see §5.5).
);
```

**Execution identity (ratified Product decision P0-2):** one logical Test Execution per concrete Test Case Version within one Run — `UNIQUE(workspace, project, run, test_case, test_case_version)`. Multiple suite memberships resolving to the same `(test_case, version)` deduplicate to one execution. The same case at two different versions in one Run creates two executions (run-start warns). **Execution + attempt 1 are created in one transaction** at execution begin — an execution with zero attempts never exists (P0-9).

```sql
CREATE TABLE test_attempts (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  test_execution uuid NOT NULL, attempt_no int NOT NULL CHECK(attempt_no >= 1),
  status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','completed','cancelled')),
  outcome text CHECK(outcome IN ('passed','failed','blocked','skipped','inconclusive','error')),
  error_kind text CHECK(error_kind IN ('infrastructure','environment','tooling')),
  retry_reason text,
  execution_method text NOT NULL DEFAULT 'automated' CHECK(execution_method IN ('manual','automated')),
  actor_type text NOT NULL CHECK(actor_type IN ('human','agent','system')),
  actor_principal uuid REFERENCES principals(id), actor_agent uuid,
  context jsonb NOT NULL DEFAULT '{}',
  evidence_policy text NOT NULL CHECK(evidence_policy IN ('required','recommended','not_required')),
  evidence_complete boolean,                 -- set at completion (historical completeness)
  evidence_override_by uuid REFERENCES principals(id),
  evidence_override_reason text,
  started_at timestamptz, ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  UNIQUE(workspace, project, test_execution, attempt_no),
  UNIQUE(workspace, project, test_execution, id),   -- composite FK target for test_executions.final_attempt
  FOREIGN KEY(workspace, project, test_execution) REFERENCES test_executions(workspace, project, id),
  FOREIGN KEY(workspace, actor_agent) REFERENCES agents(workspace, id),
  CHECK((status='completed') = (outcome IS NOT NULL)),
  CHECK((status='completed') = (ended_at IS NOT NULL)),
  CHECK((status='completed') = (evidence_complete IS NOT NULL)),
  CHECK((outcome='error') = (error_kind IS NOT NULL)),
  CHECK((evidence_override_by IS NULL) = (evidence_override_reason IS NULL)),
  CHECK(evidence_override_by IS NULL OR status='completed'),
  CHECK (
    (actor_type='human' AND actor_principal IS NOT NULL AND actor_agent IS NULL) OR
    (actor_type='agent' AND actor_principal IS NULL AND actor_agent IS NOT NULL) OR
    (actor_type='system' AND actor_principal IS NULL AND actor_agent IS NULL)
  )
);
CREATE UNIQUE INDEX one_active_attempt ON test_attempts(workspace, project, test_execution)
  WHERE status IN ('queued','running');     -- at most one active Attempt per Execution (P1-1)
ALTER TABLE test_executions ADD CONSTRAINT test_executions_final_attempt_fk
  FOREIGN KEY(workspace, project, id, final_attempt)
  REFERENCES test_attempts(workspace, project, test_execution, id);
```

**Attempt lifecycle:** `queued → running → completed`; `queued|running → cancelled`. Terminal attempts are frozen by `guard_attempt_update()` (rejects any change when `OLD.status IN ('completed','cancelled')`; whitelists only `status, started_at, outcome, error_kind, ended_at, context, evidence_complete, evidence_override_by, evidence_override_reason` while in progress; rejects DELETE). `attempt_no` is allocated under a `FOR UPDATE` lock on the execution row (`COALESCE(MAX(attempt_no),0)+1`); the partial unique index `one_active_attempt` guarantees at most one active attempt even if application code is wrong.

### 5.1 Finality model (ADR-015) — replaces `latest_completed_attempt_wins`

- **Latest completed Attempt** — highest `attempt_no` with `status='completed'`; exposed with `latest_completed_outcome` (informational).
- **Latest active Attempt** — highest `attempt_no` with `status IN ('queued','running')`, or NULL.
- **Finalized outcome** — `test_executions.final_outcome`, set exactly once per finalization.

**The single finality rule (deterministic, tested; the all-cancelled branch is PD-FC-1, §5.5):**
```
on attempt terminal transition (complete/cancel), inside the same transaction, holding FOR UPDATE on the execution row:
  if EXISTS(attempt IN ('queued','running')):   lifecycle := 'in_progress'; final_outcome stays NULL
  else:                                         lifecycle := 'finalized'
    final_attempt := highest attempt_no with status='completed'   -- may be NULL
    if final_attempt IS NOT NULL:
        final_outcome := outcome(final_attempt)
        finalized_at := now()
    else:  -- every attempt cancelled, none completed: PD-FC-1 (OPEN)
        branch NOT implemented or constrained until Product ratifies (see §5.5)
```
Once finalized, a **new retry** is permitted: the create-attempt transaction (under the same execution lock) sets `lifecycle='in_progress'`, clears `final_outcome/final_attempt/finalized_at`, inserts `attempt_no+1` queued. Prior finalization survives in attempt rows + audit. API responses always carry `lifecycle`, `final_outcome`, `latest_completed_attempt/outcome`, `latest_active_attempt` explicitly.

**Outcome semantics:** `failed` = product Fail; `error` = infrastructure/tooling with mandatory `error_kind` (never counted as product Fail); `inconclusive` distinct from both; `skipped` is not a Failure classification.

### 5.2 Retry transaction (P1-1)

`POST P/test-executions/{execution}/attempts`:
```
BEGIN;
1. SELECT lifecycle FROM test_executions WHERE (workspace,project,id)=:e FOR UPDATE   -- serializes retries
   (missing -> 404)
2. if an attempt with status IN ('queued','running') exists -> 409 attempt.active_exists (body: active_attempt)
3. attempt_no := COALESCE(MAX(attempt_no),0)+1
4. if lifecycle='finalized': UPDATE test_executions SET lifecycle='in_progress',
     final_outcome=NULL, final_attempt=NULL, finalized_at=NULL
5. INSERT test_attempts(status='queued', attempt_no, retry_reason, execution_method, actor, context)
6. audit attempt.retry; store idempotency response; COMMIT;
7. after commit, the existing dispatch/reconcile loop starts the execution job in Temporal
   (workflow id derived from attempt id, REJECT_DUPLICATE). A Temporal start failure never
   rolls back the attempt row: the attempt stays 'queued' and reconcile retries the start.
```
- Idempotency-Key scope: `(workspace, key)` — same key + identical body returns the stored 201 response (200 on replay); same key + different body → 409 `idempotency.conflict`. Without a key, a repeated request while an attempt is active → 409 `attempt.active_exists`; after completion, a new retry creates `n+1` (explicit user action).
- `UNIQUE(test_execution, attempt_no)` remains the last-line guard; the `FOR UPDATE` lock is what makes allocation deterministic.
- Temporal is never the source of truth: the attempt row commits first; orchestration start is retried from the committed row.

### 5.3 Timeout, cancellation, orchestration failure, runner loss (P0-9)

| Event | Attempt records created/changed | Execution records | Run/projection records | Failure record |
|---|---|---|---|---|
| 1. Run timeout before any Attempt starts | none (no execution exists — execution and attempt 1 are created atomically) | none | projection `FAILED`, `run_events` row `{"reason":"run_timeout"}`, audit `run.timeout` | none |
| 2. Run timeout while an Attempt is active | active attempt → `status='cancelled'`, no outcome (never a synthetic outcome) | finality rule runs: prior completed attempt → its outcome; none → PD-FC-1 branch | projection `FAILED` + `run_events` `run_timeout` | none auto-created (cancellation is not an observed outcome) |
| 3. Run timeout after some Executions finalized, others not | active attempts cancelled; finalized executions untouched | unfinalized finalize per rule; finalized keep `final_outcome` | as case 2 | none |
| 4. Runner becomes unavailable (job lease expiry → `OUTCOME_UNKNOWN`) | active attempt → `status='completed', outcome='error', error_kind='infrastructure'` + system rationale (a diagnosable infra error) | finality rule | job `OUTCOME_UNKNOWN` (existing); reconcile | Failure **may** be auto-created with `runner_tool_failure`, `confirmed=false` (diagnosable error, §8) |
| 5. Temporal orchestration failure (activity retries exhausted / workflow failure) | active attempts cancelled (no outcome) | finality rule | projection `FAILED`, `run_events` `{"reason":"orchestration_failure"}` | none |
| 6. User cancels Run | active attempts cancelled (no outcome) | finality rule | existing `cancel.go` path: projection `CANCELLING→CANCELLED`, `run_events` `{"reason":"cancelled_by_user","cancel_reason":...}` | none |

- **No synthetic Attempt is ever created** to represent a Run-level timeout/cancel/orchestration failure.
- A Run-level problem is recorded on the **Run** (projection state + `run_events`), never as a Test Execution outcome or a Test Failure classification.
- Run detail exposes `terminal_reason ∈ {cancelled_by_user, run_timeout, orchestration_failure, null}` derived from `run_events`; `runs` itself is never updated.

### 5.4 Cancellation (existing behavior retained)

`internal/control/cancel.go` **[Verified]** keeps: idempotent re-cancel; queued jobs → `CANCELLED`; running jobs → `OUTCOME_UNKNOWN`; `run_events` row; projection `CANCELLING`; Temporal cancel; terminal `CANCELLED` by reconcile. New: active attempts cancelled in the same transaction; pending Manual Activities and Approvals marked cancelled with actor/timestamp/reason (visible in the timeline).

### 5.5 PD-FC-1 — all-cancelled executions: **OPEN Product decision**

When every attempt of an execution was cancelled and none completed, there is no observed test result. **No option is ratified.** The schema in §5 deliberately constrains only what all options share (`in_progress ⇒ final_outcome IS NULL`; `finalized ⇔ finalized_at IS NOT NULL`). The `final_outcome NOT NULL when finalized` CHECK, the finality branch, and its tests are **not** frozen.

| | **A. Finalize as `inconclusive`** | **B. Finalize with no outcome + finalization reason** | **C. Never finalize** |
|---|---|---|---|
| Domain semantics | Execution has a result of "no determination" | Execution is finalized without an observed result | Execution stays open until a non-cancelled attempt occurs |
| Required DDL | Add `CHECK(lifecycle='finalized' → final_outcome IS NOT NULL)` | Add `finalization_reason text` (`completed_attempt` \| `all_cancelled`); `final_outcome` NULL allowed iff reason=`all_cancelled`; CHECK `(final_outcome IS NOT NULL) = (finalization_reason='completed_attempt')` | None beyond v1.2.2; run-completion/cycle-completion gates must ignore all-cancelled executions |
| API response | `lifecycle:"finalized", final_outcome:"inconclusive"` | `lifecycle:"finalized", final_outcome:null, finalization_reason:"all_cancelled", finalized_without_result:true` | `lifecycle:"in_progress", final_outcome:null, latest_active_attempt:null` forever |
| Frontend (S5) | Renders "Inconclusive" finalized outcome | Third response shape: "Finalized — no result (all attempts cancelled)" | Execution never leaves "in progress"; needs an explanatory state; run may never complete |
| Retry | Allowed; re-opens execution | Allowed; re-opens execution | Allowed; normal |
| Metrics | Excluded from M5/M7/M8 (no completed attempt); M6 denominator = completed attempts only — unaffected | Same — unaffected (definitions require ≥1 completed attempt) | Same — unaffected; but "valid execution" (≥1 completed attempt) definitions already exclude them |
| Risk / trade-off | Presents an unobserved execution with a value from the outcome vocabulary | Cleanest epistemically; third API shape every consumer must handle | Blocks Run completion unless run-completion semantics are changed; stuck states |

**Backend recommendation: A — Proposed — Not Ratified by Product.** Decision record: `backend-v1.2.2-open-product-decisions.md` §1.

**Phase 2 parts blocked by PD-FC-1 (and only these):**
1. the all-cancelled branch of the finality function;
2. the `final_outcome`-when-finalized CHECK (and for option B the `finalization_reason` column);
3. the all-cancelled API response shape;
4. the all-cancelled test cases;
5. (option C only) the Run-completion/Cycle-completion gate change for all-cancelled executions.

**Not blocked:** everything else in Phase 2 (versions, review events, execution identity, attempt lifecycle, retry, finalization for executions with ≥1 completed attempt) and Phases 1, 3, 4, 5, 6.

## 6. Manual Test Activity and Submissions (`019`) — P0-7

```sql
CREATE TABLE manual_activities (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run uuid NOT NULL, node text NOT NULL,
  test_execution uuid,                     -- bound when the activity executes a persisted Test Case
  assignee_principal uuid REFERENCES principals(id),
  assigned_role text CHECK(assigned_role IN ('qa_operator','qa_reviewer')),
  status text NOT NULL DEFAULT 'assigned' CHECK(status IN ('assigned','in_progress','submitted','cancelled')),
  due_at timestamptz,
  submission_count int NOT NULL DEFAULT 0,
  cancelled_by uuid REFERENCES principals(id), cancelled_at timestamptz, cancel_reason text,
  created_by uuid NOT NULL REFERENCES principals(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  UNIQUE(workspace, project, run, node),
  FOREIGN KEY(workspace, project, run) REFERENCES runs(workspace, project, id),
  FOREIGN KEY(workspace, project, test_execution) REFERENCES test_executions(workspace, project, id),
  CHECK((assignee_principal IS NULL) <> (assigned_role IS NULL)),   -- exactly one assignment target (A-7 fix)
  CHECK((status='cancelled') = (cancelled_at IS NOT NULL))
);

CREATE TABLE manual_activity_submissions (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  activity uuid NOT NULL,
  submission_no int NOT NULL CHECK(submission_no >= 1),
  attempt uuid,                            -- the Attempt this submission records (NULL only when unbound)
  test_execution uuid,
  steps jsonb NOT NULL DEFAULT '[]',       -- [{step_no, expected, actual}]
  outcome text NOT NULL CHECK(outcome IN ('passed','failed','blocked','skipped','inconclusive')),
  notes text NOT NULL DEFAULT '',
  evidence_ids jsonb NOT NULL DEFAULT '[]',
  evidence_complete boolean NOT NULL,
  evidence_override_by uuid REFERENCES principals(id),
  evidence_override_reason text,
  submitted_by uuid NOT NULL REFERENCES principals(id),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  UNIQUE(workspace, project, activity, submission_no),
  UNIQUE(workspace, project, attempt),     -- one submission per Attempt; NULLs are distinct
  FOREIGN KEY(workspace, project, activity) REFERENCES manual_activities(workspace, project, id),
  FOREIGN KEY(workspace, project, attempt) REFERENCES test_attempts(workspace, project, id),
  FOREIGN KEY(workspace, project, test_execution) REFERENCES test_executions(workspace, project, id),
  CHECK((attempt IS NULL) = (test_execution IS NULL)),
  CHECK((evidence_override_by IS NULL) = (evidence_override_reason IS NULL))
);
CREATE TRIGGER immutable_mas BEFORE UPDATE OR DELETE ON manual_activity_submissions
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

**Cardinality (normative):**
- Manual Activity 1 ── 0..n Submissions (each with a distinct `submission_no`, allocated under a `FOR UPDATE` lock on the activity row).
- When the activity is bound to a Test Execution: **every submission belongs to exactly one Attempt**; the submission transaction creates a new manual Attempt (`attempt_no = max+1` under the execution lock, `execution_method='manual'`, `actor_type='human'`, `actor_principal = submitted_by`), completes it with the submission's outcome/evidence fields, and sets `submission.attempt`. `submission_no == attempt_no` in this case.
- **Resubmission = new Attempt + new Submission**; earlier submissions and attempts are never overwritten or deleted. The activity status becomes `submitted` on the first submission and stays `submitted` (latest submission = highest `submission_no`).
- A single Attempt can receive at most one submission (`UNIQUE(workspace, project, attempt)`); there is no update/revision of a submission.
- When the activity is not bound to an execution (`test_execution IS NULL`): submission creates no Attempt; `submission_no` still increments; `attempt`/`test_execution` are NULL.
- Submission and Attempt transitions are audited (`activity.submit`, `attempt.complete`); concurrent submits serialize on the activity row and produce consecutive submissions (or an Idempotency-Key replay returns the first).
- Evidence: the submission references evidence ids (`scope_kind='manual_activity'`, `scope_id=activity`); the created attempt's evidence is linked at `scope_kind='attempt'`; `evidence_complete` is computed from the pinned `test_execution.evidence_policy` (or the activity's case policy when unbound) at submission time; an override requires `evidence.override` + reason (audited).
- A Manual Activity completes without any approval decision (Domain Model 5.7); Approval gates remain the existing Temporal Update path (`decide.go`).

## 7. Evidence (`019`) — P0-8 canonical storage

**Canonical model (normative):** Evidence metadata lives in `evidence`; binary content lives in `evidence_parts` (512 KiB parts). **Legacy `artifacts`/`artifact_objects` are a separate legacy subsystem and are never written by the new Evidence system.** Verified legacy facts at `e7f7846`: `artifacts(job NOT NULL REFERENCES jobs, kind IN ('log','report','screenshot'), size_bytes 1..524288, digest, expires_at default now()+7 days, UNIQUE(job,kind))` with `immutable_artifact` `reject_change` trigger; `artifact_objects(content 1..524288)`; `artifacts.go:19` rejects > 524288 and writes screenshot/report/log per job. **[Verified]** They cannot represent project-scoped, multi-part, non-expiring evidence — hence the dedicated tables. No migration converts legacy artifacts into evidence (coexistence only; an adapter is out of scope). Legacy rows keep their own 7-day TTL.

```sql
CREATE TABLE evidence_uploads (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  declared_digest text NOT NULL CHECK(declared_digest ~ '^sha256:[0-9a-f]{64}$'),
  size_bytes int NOT NULL CHECK(size_bytes BETWEEN 1 AND 67108864),
  chunk_size int NOT NULL DEFAULT 524288 CHECK(chunk_size = 524288),
  chunks_total int NOT NULL CHECK(chunks_total BETWEEN 1 AND 128),
  kind text NOT NULL CHECK(kind IN ('screenshot','video','api_request','api_response','log',
                                    'browser_metadata','device_metadata','performance','note',
                                    'accessibility','security_repro','file')),
  media_type text NOT NULL,
  scope_kind text NOT NULL CHECK(scope_kind IN ('attempt','execution','manual_activity','failure','defect','qa_decision','run')),
  scope_id uuid NOT NULL,
  actor_type text NOT NULL CHECK(actor_type IN ('human','agent','system')),
  actor_principal uuid REFERENCES principals(id), actor_agent uuid,
  received_chunks int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','committed','aborted','expired')),
  closed_at timestamptz,
  close_reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',   -- orphan-session GC only
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, actor_agent) REFERENCES agents(workspace, id),
  CHECK(chunks_total = ceil(size_bytes::numeric / 524288)),
  CHECK(received_chunks BETWEEN 0 AND chunks_total),
  CHECK(status <> 'committed' OR received_chunks = chunks_total),
  CHECK((status='open') = (closed_at IS NULL)),
  CHECK(status <> 'aborted' OR length(close_reason) >= 1),
  CHECK (
    (actor_type='human' AND actor_principal IS NOT NULL AND actor_agent IS NULL) OR
    (actor_type='agent' AND actor_principal IS NULL AND actor_agent IS NOT NULL) OR
    (actor_type='system' AND actor_principal IS NULL AND actor_agent IS NULL)
  )
);

CREATE TABLE evidence_upload_parts (       -- staging; deleted on commit/abort/GC
  workspace uuid NOT NULL, project uuid NOT NULL, upload uuid NOT NULL,
  part int NOT NULL CHECK(part BETWEEN 1 AND 128),
  content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 524288),
  part_digest text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, upload, part),
  FOREIGN KEY(workspace, project, upload) REFERENCES evidence_uploads(workspace, project, id) ON DELETE CASCADE
);

CREATE TABLE evidence (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  upload uuid NOT NULL,                    -- provenance: the committed upload session
  kind text NOT NULL CHECK(kind IN ('screenshot','video','api_request','api_response','log',
                                    'browser_metadata','device_metadata','performance','note',
                                    'accessibility','security_repro','file')),
  source text NOT NULL DEFAULT 'upload' CHECK(source IN ('upload','runner','agent','manual')),
  media_type text NOT NULL,
  digest text NOT NULL CHECK(digest ~ '^sha256:[0-9a-f]{64}$'),
  size_bytes int NOT NULL CHECK(size_bytes BETWEEN 1 AND 67108864),
  part_count int NOT NULL CHECK(part_count BETWEEN 1 AND 128),
  scope_kind text NOT NULL CHECK(scope_kind IN ('attempt','execution','manual_activity','failure','defect','qa_decision','run')),
  scope_id uuid NOT NULL,
  actor_type text NOT NULL CHECK(actor_type IN ('human','agent','system')),
  actor_principal uuid REFERENCES principals(id), actor_agent uuid,
  retention_state text NOT NULL DEFAULT 'active' CHECK(retention_state IN ('active','expired','deleted')),
  retention_changed_by uuid REFERENCES principals(id),
  retention_changed_at timestamptz,
  retention_reason text NOT NULL DEFAULT '',
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, project, upload) REFERENCES evidence_uploads(workspace, project, id),
  FOREIGN KEY(workspace, actor_agent) REFERENCES agents(workspace, id),
  CHECK(part_count = ceil(size_bytes::numeric / 524288)),
  CHECK((retention_state='active') = (retention_changed_at IS NULL))
);
CREATE INDEX evidence_scope ON evidence(workspace, project, scope_kind, scope_id);
CREATE INDEX evidence_upload ON evidence(workspace, project, upload);

CREATE TABLE evidence_parts (
  workspace uuid NOT NULL, project uuid NOT NULL, evidence uuid NOT NULL,
  part int NOT NULL CHECK(part BETWEEN 1 AND 128),
  content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 524288),
  PRIMARY KEY(workspace, project, evidence, part),
  FOREIGN KEY(workspace, project, evidence) REFERENCES evidence(workspace, project, id) ON DELETE CASCADE
);

CREATE FUNCTION permit_evidence_retention_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.workspace <> OLD.workspace OR NEW.project <> OLD.project OR NEW.id <> OLD.id
     OR NEW.upload <> OLD.upload OR NEW.kind <> OLD.kind OR NEW.source <> OLD.source
     OR NEW.media_type <> OLD.media_type OR NEW.digest <> OLD.digest
     OR NEW.size_bytes <> OLD.size_bytes OR NEW.part_count <> OLD.part_count
     OR NEW.scope_kind <> OLD.scope_kind OR NEW.scope_id <> OLD.scope_id
     OR NEW.actor_type <> OLD.actor_type OR NEW.actor_principal IS DISTINCT FROM OLD.actor_principal
     OR NEW.actor_agent IS DISTINCT FROM OLD.actor_agent OR NEW.occurred_at <> OLD.occurred_at
     OR NEW.retention_state = 'active' THEN
    RAISE EXCEPTION 'immutable record';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER immutable_evidence BEFORE UPDATE ON evidence
  FOR EACH ROW EXECUTE FUNCTION permit_evidence_retention_update();
CREATE TRIGGER no_delete_evidence BEFORE DELETE ON evidence
  FOR EACH ROW EXECUTE FUNCTION reject_change();

CREATE FUNCTION guard_evidence_part_delete() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s text;
BEGIN
  SELECT retention_state INTO s FROM evidence
   WHERE workspace=OLD.workspace AND project=OLD.project AND id=OLD.evidence;
  IF s = 'active' THEN RAISE EXCEPTION 'immutable record'; END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER evidence_parts_delete_guard BEFORE DELETE ON evidence_parts
  FOR EACH ROW EXECUTE FUNCTION guard_evidence_part_delete();
CREATE TRIGGER evidence_parts_immutable BEFORE UPDATE ON evidence_parts
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

**Part numbering and ordering:** part `n` (1-based) holds bytes `[(n-1)·524288, min(n·524288, size_bytes))`; `part_count = ceil(size_bytes / 524288)`; every part except the last is exactly 524288 bytes; the last is 1..524288 bytes. Chunk upload `PUT .../chunks/{n}` maps **1:1 to part n**; the client sends exactly `chunk_size` bytes for non-final chunks and the remainder for the final chunk (a full 524288-byte final chunk is allowed).

**Digest:** `sha256:<lowercase hex>` over the concatenated canonical bytes; `declared_digest` is verified at completion against the assembled bytes and against every part digest (`part_digest = sha256(part bytes)`).

**Scope-to-authorization resolver (v1.2.3 R6; one reusable algorithm `authorizeEvidenceScope(actor, workspace, project, scope_kind, scope_id)`):**

| Scope kind | Required capability (human bearer) | Target ownership validation (same transaction) | Agent execution path |
|---|---|---|---|
| `attempt` | `run.start` | `test_attempts` row exists in `(workspace, project)`; its execution → run belongs to the project | server-side runner/agent actor (`actor_type='agent'`, authenticated by the existing mTLS gateway/server dispatcher) |
| `execution` | `run.start` | `test_executions` row exists in `(workspace, project)` | server-side agent actor |
| `run` | `run.start` | `runs` row exists in `(workspace, project)` | server-side agent actor |
| `manual_activity` | `activity.submit` | `manual_activities` row exists in `(workspace, project)`; caller is the assignee or holds `activity.submit` | — |
| `failure` | `failure.classify` | `failures` row exists in `(workspace, project)` | server-side agent actor (`failure.propose` path) |
| `defect` | `defect.manage` | `defects` row exists in `(workspace, project)` | — |
| `qa_decision` | `qa.decide` | `qa_decisions` row exists in `(workspace, project)` (pre-decision evidence is uploaded against `run`/`execution`/`attempt`/`failure`/`defect` scope and referenced by id in the decision body) | — |

Resolver algorithm (identical for initialize and complete):
1. **Identity:** human bearer → principal; agent → server-side authenticated agent (no bearer token can set `actor_type='agent'`; client-supplied actor fields → 422 `actor.forbidden_field`).
2. **Capability:** human callers must hold the scope's required capability (`requireCapability`); agent paths bypass the human capability table but must be authenticated by the server-side execution mechanism.
3. **Target ownership:** look up the target row by `(workspace, project, scope_id)` with `FOR KEY SHARE`; missing → 404 `evidence.scope_not_found` (no cross-tenant disclosure); the path's `(workspace, project)` must equal the target's.
4. **Precision:** a scope broader than the target the caller is acting on → 422 `evidence.scope_too_broad` with `suggested_scope`.
5. **Session binding:** the upload session records `scope_kind`, `scope_id`, `actor_type`, `actor_principal`/`actor_agent`. Scope is immutable on the session; there is no scope-change endpoint (abort and re-initialize).
6. **Revocation between initialize and complete:** completion re-runs steps 1–4 for the **initiating actor** (same principal or agent) and requires the capability still held; if revoked → 403 `grant.missing`, the session stays open until abort or expiry. A different actor cannot complete another actor's session (403 `evidence.upload_owner`).
7. **Initialize and completion require the same authorization rule**; "final attachment" is the completion (commit) transaction.

**Upload session state machine (v1.2.3 R2):** `open → committed` (complete, atomic) · `open → aborted` (explicit abort) · `open → expired` (24h orphan GC). `committed`, `aborted` and `expired` are terminal; committed evidence is immutable.

```
open --complete(digest ok)--> committed     (one tx: evidence + evidence_parts + session committed + staging deleted)
open --POST .../abort-------> aborted       (one tx: session aborted + staging deleted; idempotent)
open --24h GC---------------> expired       (staging deleted; no evidence row)
```

**Chunk protocol (per part, 1:1 with chunk `n`):**
- `PUT .../chunks/{n}` locks the upload row `FOR UPDATE` (serializes concurrent chunk writes for one session). Session must be `open` else 409 `evidence.upload_closed`. `n` in 1..`chunks_total` else 422 `evidence.chunk_out_of_range`. Body length must equal the expected part length (524288 for non-final parts; `size_bytes − (chunks_total−1)·524288` for the final part) else 422 `evidence.chunk_size_invalid`. Out-of-order (`n > 1` and part `n−1` absent) → 409 `evidence.chunk_out_of_order`.
- Optional `X-Chunk-Digest: sha256:<hex>` header is verified against the body before storing; mismatch → 422 `evidence.chunk_digest_mismatch` (nothing stored).
- If part `n` is absent: store it (`part_digest = sha256(bytes)`), increment `received_chunks`, 200 `{part, part_digest, received_chunks}`.
- If part `n` exists with the **same** digest: 200 idempotent, no change.
- If part `n` exists with a **different** digest: 409 `evidence.chunk_conflict`; the client must explicitly replace it with `PUT .../chunks/{n}?replace=true` (overwrites content + digest, 200) or abort and re-initialize. Replacement is allowed only while the session is `open`.
- **Complete:** locks the upload row `FOR UPDATE`; requires `status='open'` and all `chunks_total` parts present (else 409 `evidence.chunks_missing` with the missing part list); verifies every stored `part_digest` and the whole `sha256(concatenated bytes) == declared_digest` (mismatch → 422 `evidence.digest_mismatch`; the session stays `open` so the client can replace specific chunks with `?replace=true` or abort); then inserts `evidence` + copies `evidence_parts` + sets session `committed`/`closed_at` + deletes staging rows in one transaction. Replay of complete on a committed session returns the same evidence (200).
- **Abort:** `POST .../abort` with `{"reason"}` (required) — same scope authorization as initialize and the same initiating actor; `open → aborted` + staging rows deleted in one transaction; idempotent 200 on an already-aborted session; committed → 409 `evidence.upload_closed`; expired → 409 `evidence.upload_closed`. Audit `evidence.upload_abort`.
- **Recovery:** `GET P/evidence/uploads/{id}` returns `status`, `chunks_total`, `size_bytes`, and received parts with `part_digest`; after a client disconnect or server restart the client resumes by re-PUTting missing parts, replacing bad parts (`?replace=true`), or aborting. Staging state is in PostgreSQL, so a restart loses nothing. Orphan GC sets `expired`, deletes staging rows and never touches `evidence`.
- **Commit atomicity:** evidence row, parts and session state commit together or not at all; an evidence row is never visible without all its parts. A concurrent complete is serialized on the upload row; the loser sees `committed` and returns the stored evidence (200).

**Direct small-file path (resolves the 1 MiB vs 512 KiB inconsistency):** `POST P/evidence` accepts inline base64 content of **at most 512 KiB (524288 bytes)**, persisted as a single part (part 1) of a single-chunk session created and committed in the same transaction. Content > 512 KiB **must** use the upload session. There is exactly one canonical representation (parts), one digest rule, and no server-side re-chunking. The 1 MiB JSON body limit of the HTTP layer is unrelated to the evidence limit.

**Retention:** no automatic expiry. `retention_state` is `active` until an authorized retention action sets it to `expired` (policy-driven sweep or `POST .../expire`) or `deleted` (legal/administrative deletion); `evidence_parts` are removed in the same transaction (the delete guard requires the parent to be non-active); the `evidence` row, provenance and audit remain forever. `retention_changed_by/at/reason` are recorded and audited (`evidence.expire` / `evidence.delete`). Historical completeness (`attempt.evidence_complete`) is never recomputed from availability. Scope precision is enforced by the Go resolver (§0); broader-than-known scope → 422 with the suggested scope.

## 8. Failure and classification (`020`)

```sql
CREATE TABLE failures (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run uuid NOT NULL,
  attempt uuid, node text,
  classification text NOT NULL DEFAULT 'inconclusive'
    CHECK(classification IN ('product_failure','test_definition_failure','test_data_setup_failure',
                             'environment_dependency_failure','runner_tool_failure','inconclusive')),
  confirmed boolean NOT NULL DEFAULT false,
  created_by_type text NOT NULL CHECK(created_by_type IN ('human','agent','system')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, project, run) REFERENCES runs(workspace, project, id),
  FOREIGN KEY(workspace, project, attempt) REFERENCES test_attempts(workspace, project, id),
  CHECK(attempt IS NOT NULL OR node IS NOT NULL)
  -- `confirmed` mirrors the latest confirmed entry (kind IN ('confirmation','reclassification'));
  -- it is NOT derived from the classification value (a human may confirm 'inconclusive').
);

CREATE TABLE failure_classifications (
  workspace uuid NOT NULL, project uuid NOT NULL,
  failure uuid NOT NULL, seq int NOT NULL CHECK(seq >= 1),
  classification text NOT NULL CHECK(classification IN ('product_failure','test_definition_failure','test_data_setup_failure',
                                                        'environment_dependency_failure','runner_tool_failure','inconclusive')),
  rationale text NOT NULL DEFAULT '',
  evidence jsonb NOT NULL DEFAULT '[]',
  kind text NOT NULL CHECK(kind IN ('proposal','confirmation','reclassification')),
  actor_type text NOT NULL CHECK(actor_type IN ('human','agent','system')),
  actor_principal uuid REFERENCES principals(id), actor_agent uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, failure, seq),
  FOREIGN KEY(workspace, project, failure) REFERENCES failures(workspace, project, id),
  FOREIGN KEY(workspace, actor_agent) REFERENCES agents(workspace, id),
  CHECK(kind <> 'proposal' OR actor_type IN ('agent','system')),
  CHECK(kind NOT IN ('confirmation','reclassification') OR actor_type='human'),
  CHECK(kind <> 'reclassification' OR length(rationale) >= 1),
  CHECK (
    (actor_type='human' AND actor_principal IS NOT NULL AND actor_agent IS NULL) OR
    (actor_type='agent' AND actor_principal IS NULL AND actor_agent IS NOT NULL) OR
    (actor_type='system' AND actor_principal IS NULL AND actor_agent IS NULL)
  )
);
CREATE TRIGGER immutable_fc BEFORE UPDATE OR DELETE ON failure_classifications
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

**Creation rules (PD-FD-2/3/4, ADR-014):**
- `outcome='failed'` completed attempt → a Failure **may** be created automatically with initial classification **`inconclusive`**, `confirmed=false` — never `product_failure`.
- `outcome='error'` completed attempt → a Failure is created **only when a diagnosable problem is recorded** (`error_kind` + initial classification `runner_tool_failure` or `environment_dependency_failure` + rationale, actor `system`/`agent`).
- `inconclusive` / `blocked` → never auto-creates a Failure; explicit creation with rationale + evidence only.
- `skipped` is not representable as a Failure.
- No automatic Defect creation (PD-FD-5).
- **Classification transaction:** lock the failure row `FOR UPDATE`; allocate `seq = COALESCE(MAX(seq),0)+1`; insert; update `failures.classification`/`confirmed` to mirror the latest confirmed entry (`kind IN ('confirmation','reclassification')`); audit. Agent rows are always `kind='proposal'`; the API never lets a client set `actor_type`/`kind` (server derives them).
- Outcome and Classification remain separate types; classifications never change outcomes or outcome-based metrics.

## 9. Defect (`020`) — P1-8

```sql
CREATE TABLE defects (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  key text NOT NULL,
  title text NOT NULL, description text NOT NULL DEFAULT '',
  severity text NOT NULL DEFAULT 'major'
    CHECK(severity IN ('trivial','minor','major','critical','blocker')),
  status text NOT NULL DEFAULT 'open'
    CHECK(status IN ('open','confirmed','in_progress','resolved','closed','rejected','deferred')),
  resolution text,
  confirmed_by uuid REFERENCES principals(id), confirmed_at timestamptz,
  created_by uuid NOT NULL REFERENCES principals(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id), UNIQUE(workspace, project, key),
  FOREIGN KEY(workspace, project) REFERENCES projects(workspace, id)
);

CREATE TABLE defect_links (
  workspace uuid NOT NULL, project uuid NOT NULL,
  defect uuid NOT NULL,
  target_kind text NOT NULL CHECK(target_kind IN ('failure','attempt','test_case','task','run')),
  target uuid NOT NULL,
  created_by uuid NOT NULL REFERENCES principals(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, defect, target_kind, target),
  FOREIGN KEY(workspace, project, defect) REFERENCES defects(workspace, project, id)
);
CREATE TRIGGER immutable_dl BEFORE UPDATE OR DELETE ON defect_links
  FOR EACH ROW EXECUTE FUNCTION reject_change();

CREATE TABLE defect_confirmation_history (
  workspace uuid NOT NULL, project uuid NOT NULL,
  defect uuid NOT NULL, seq int NOT NULL CHECK(seq >= 1),
  action text NOT NULL CHECK(action IN ('confirm','unconfirm_reject','unconfirm_defer','reopen')),
  reason text NOT NULL DEFAULT '',
  actor uuid NOT NULL REFERENCES principals(id),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, defect, seq),
  FOREIGN KEY(workspace, project, defect) REFERENCES defects(workspace, project, id),
  CHECK(action = 'confirm' OR length(reason) >= 1)
);
CREATE TRIGGER immutable_dch BEFORE UPDATE OR DELETE ON defect_confirmation_history
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

**Defect transition matrix (canonical per-edge authorization — v1.2.3 R3; capability is a property of the exact edge, never derived from the destination status alone):**

| # | From | To | Capability | Actor | Precondition / required reason | Confirmation-history append | Audit | Allowed next states |
|---|---|---|---|---|---|---|---|---|
| 1 | (none) | open | `defect.manage` | Human | create with title; Idempotency-Key honored | none | `defect.create` | confirmed, rejected, deferred |
| 2 | open | confirmed | `defect.confirm` | Human | — | `confirm` | `defect.confirm` | in_progress, rejected, deferred |
| 3 | open | rejected | `defect.confirm` | Human | reason required | `unconfirm_reject` | `defect.reject` | open |
| 4 | open | deferred | `defect.confirm` | Human | reason required | `unconfirm_defer` | `defect.defer` | open |
| 5 | confirmed | in_progress | `defect.manage` | Human | — | none | `defect.transition` | resolved, deferred |
| 6 | confirmed | rejected | `defect.confirm` | Human | reason required | `unconfirm_reject` | `defect.reject` | open |
| 7 | confirmed | deferred | `defect.confirm` | Human | reason required | `unconfirm_defer` | `defect.defer` | open |
| 8 | in_progress | resolved | `defect.manage` | Human | `resolution` required | none | `defect.resolve` | closed, in_progress |
| 9 | in_progress | deferred | `defect.manage` | Human | reason required | none (confirmation stays effective — deferral after work started is not an un-confirm) | `defect.defer` | open |
| 10 | resolved | closed | `defect.manage` | Human | — | none | `defect.close` | open |
| 11 | resolved | in_progress | `defect.manage` | Human | reason required (verification failed) | none | `defect.reopen` | resolved, deferred |
| 12 | rejected | open | `defect.confirm` | Human | reason required | `reopen` | `defect.reopen` | confirmed, rejected, deferred |
| 13 | deferred | open | `defect.confirm` | Human | reason required | `reopen` | `defect.reopen` | confirmed, rejected, deferred |
| 14 | closed | open | `defect.confirm` | Human | reason required | `reopen` | `defect.reopen` | confirmed, in_progress, rejected, deferred |

No other edge is valid (e.g. `open→in_progress`, `rejected→confirmed`, `deferred→confirmed`, `in_progress→closed` are 422 `defect.invalid_transition`). No DELETE or archive.

**Idempotency and concurrency (per edge):** the transition transaction locks the defect row `FOR UPDATE`; the request carries the defect's current `status` as `expected_status` (optimistic concurrency; mismatch → 409 `defect.conflict`; concurrent transition by another actor → 409 `defect.conflict`); the confirmation-history `seq` is allocated under the defect-row lock. A repeat of the exact same transition when the defect is already in the target state returns 200 idempotent (no new history row); repeating `open→confirmed` on a confirmed defect by the same actor → 200, by a different actor → 409 `defect.already_confirmed`; Idempotency-Key replay returns the stored response. Every transition is validated by the shared transition validator (ADR-008). Creator may confirm own defect when holding `defect.confirm`; default matrix gives QA Operator manage-only and QA Reviewer confirm-only.

**Effective confirmation and Defect Yield semantics (P1-8, P0-11):** a Defect is **effectively confirmed at time T** iff the latest `defect_confirmation_history` event for the defect with `occurred_at ≤ T` (ordered by `seq`) is `confirm` and no later `unconfirm_*` event has occurred by T. Workflow transitions `confirmed→in_progress→resolved→closed` do not change confirmation; `confirmed→rejected|deferred` append `unconfirm_*` (no longer effectively confirmed); a `reopen` after `closed` leaves the confirmation effective; a reopened-then-rejected defect is no longer effectively confirmed. **Defect Yield (M9) numerator** = distinct defects effectively confirmed **at the report snapshot time** (`generated_at`) whose links resolve into the report scope; a defect confirmed then rejected/deferred is excluded; a defect re-confirmed later counts in later snapshots only. **Denominator** = distinct Test Case Versions with ≥1 valid execution (≥1 completed attempt) in scope. Snapshot semantics: an immutable report is a time cut — later confirmation changes never alter an existing snapshot.

## 10. QA Decision and Waiver (`020`)

```sql
CREATE TABLE qa_decision_drafts (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  task uuid, test_cycle uuid,
  value text NOT NULL CHECK(value IN ('pass','conditional_pass','fail','blocked','not_assessed')),
  rationale text NOT NULL DEFAULT '', evidence jsonb NOT NULL DEFAULT '[]',
  related jsonb NOT NULL DEFAULT '{"failures":[],"defects":[],"waivers":[]}',
  recommended_by_agent uuid, recommended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, project, task) REFERENCES tasks(workspace, project, id),
  FOREIGN KEY(workspace, project, test_cycle) REFERENCES test_cycles(workspace, project, id),
  FOREIGN KEY(workspace, recommended_by_agent) REFERENCES agents(workspace, id),
  CHECK((task IS NULL) <> (test_cycle IS NULL))
);
CREATE TRIGGER immutable_qadd BEFORE UPDATE OR DELETE ON qa_decision_drafts
  FOR EACH ROW EXECUTE FUNCTION reject_change();

CREATE TABLE qa_decisions (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  target_kind text NOT NULL CHECK(target_kind IN ('task','test_cycle')),
  target_id uuid NOT NULL,
  task uuid, test_cycle uuid,
  decision_seq int NOT NULL CHECK(decision_seq >= 1),   -- per-target monotonic sequence (P0-6)
  value text NOT NULL CHECK(value IN ('pass','conditional_pass','fail','blocked','not_assessed')),
  rationale text NOT NULL DEFAULT '', evidence jsonb NOT NULL DEFAULT '[]',
  related jsonb NOT NULL DEFAULT '{"failures":[],"defects":[],"waivers":[]}',
  draft uuid,
  decided_by uuid NOT NULL REFERENCES principals(id),
  decided_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  UNIQUE(workspace, project, target_kind, target_id, decision_seq),
  UNIQUE(workspace, project, id, target_kind, target_id),   -- composite FK target (incl. target)
  FOREIGN KEY(workspace, project, task) REFERENCES tasks(workspace, project, id),
  FOREIGN KEY(workspace, project, test_cycle) REFERENCES test_cycles(workspace, project, id),
  FOREIGN KEY(workspace, project, draft) REFERENCES qa_decision_drafts(workspace, project, id),
  CHECK((target_kind='task' AND task=target_id AND test_cycle IS NULL) OR
        (target_kind='test_cycle' AND test_cycle=target_id AND task IS NULL))
);
CREATE TRIGGER immutable_qad BEFORE UPDATE OR DELETE ON qa_decisions
  FOR EACH ROW EXECUTE FUNCTION reject_change();

CREATE TABLE qa_decision_supersessions (
  workspace uuid NOT NULL, project uuid NOT NULL,
  target_kind text NOT NULL CHECK(target_kind IN ('task','test_cycle')),
  target_id uuid NOT NULL,
  supersession_seq int NOT NULL CHECK(supersession_seq >= 1),   -- = superseded.decision_seq
  superseding uuid NOT NULL, superseded uuid NOT NULL,
  reason text NOT NULL CHECK(length(reason) BETWEEN 1 AND 2000),
  decided_by uuid NOT NULL REFERENCES principals(id),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, superseding),          -- a decision supersedes at most one
  UNIQUE(workspace, project, superseded),                -- a decision is superseded at most once
  UNIQUE(workspace, project, target_kind, target_id, supersession_seq),
  FOREIGN KEY(workspace, project, superseding, target_kind, target_id)
    REFERENCES qa_decisions(workspace, project, id, target_kind, target_id),
  FOREIGN KEY(workspace, project, superseded, target_kind, target_id)
    REFERENCES qa_decisions(workspace, project, id, target_kind, target_id),
  CHECK(superseding <> superseded)
);
CREATE FUNCTION guard_supersession() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s int; d int;
BEGIN
  SELECT decision_seq INTO s FROM qa_decisions WHERE workspace=NEW.workspace AND project=NEW.project AND id=NEW.superseded;
  SELECT decision_seq INTO d FROM qa_decisions WHERE workspace=NEW.workspace AND project=NEW.project AND id=NEW.superseding;
  IF s IS NULL OR d IS NULL OR d <> s + 1 OR NEW.supersession_seq <> s THEN
    RAISE EXCEPTION 'invalid_supersession' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER qads_guard BEFORE INSERT ON qa_decision_supersessions
  FOR EACH ROW EXECUTE FUNCTION guard_supersession();
CREATE TRIGGER immutable_qads BEFORE UPDATE OR DELETE ON qa_decision_supersessions
  FOR EACH ROW EXECUTE FUNCTION reject_change();

CREATE VIEW qa_current_decisions AS
SELECT d.* FROM qa_decisions d
WHERE NOT EXISTS (SELECT 1 FROM qa_decision_supersessions s
                  WHERE s.workspace=d.workspace AND s.project=d.project AND s.superseded=d.id);
```

**Supersession transaction (P0-6):**
```
BEGIN;
1. lock the target row: SELECT 1 FROM tasks|test_cycles WHERE (workspace,project,id)=:target FOR UPDATE
   (validates scope + serializes concurrent decisions on the same target)
2. current := SELECT * FROM qa_current_decisions WHERE target_kind=:k AND target_id=:t
   decision_seq := COALESCE(current.decision_seq, 0) + 1
3. if current exists:
     request MUST carry supersedes=current.id and a non-empty reason
       - supersedes missing            -> 409 decision.supersession_required
       - supersedes <> current.id      -> 409 decision.supersession_conflict
     (if no current exists and supersedes is supplied -> 409 decision.supersession_conflict)
4. INSERT qa_decisions(decision_seq, target_kind, target_id, task/test_cycle, ...)
5. if superseding: INSERT qa_decision_supersessions(target_kind, target_id, supersession_seq=current.decision_seq,
     superseding=new.id, superseded=current.id, reason)
     -- composite FKs enforce same workspace/project/target; CHECK forbids self; trigger enforces
     -- decision_seq = superseded.decision_seq + 1 and supersession_seq; UNIQUE(superseded) forbids
     -- double supersession / branching; PK(superseding) forbids one decision superseding two
6. audit qa.decide; COMMIT;
```
- **Ordering** is `decision_seq` / `supersession_seq` — never `decided_at` (timestamps may tie).
- **No cycles are possible:** a superseding decision is always newly created with `decision_seq = superseded.decision_seq + 1`; chains are strictly linear and acyclic. Concurrent decisions serialize on the target row lock: the loser sees the winner as current and either names it explicitly or receives 409 `decision.supersession_conflict`.
- **Four distinct operations (R5):** (1) **Agent recommendation** — `POST P/qa-decisions/recommend`, capability `decision.propose` (Agent-only; server-side execution path; no bearer token), creates an immutable `qa_decision_drafts` row with `recommended_by_agent`; (2) **Human acceptance of a recommendation** — `accept_draft` on `POST P/qa-decisions` links the draft to the confirmed decision (`qa_decisions.draft`), it is not itself a decision; (3) **Human confirmation of the final QA Decision** — `POST P/qa-decisions`, capability `qa.decide` (human only), creates the immutable `qa_decisions` row; (4) **Supersession** — a new `POST P/qa-decisions` with `supersedes` = current decision id and mandatory `reason`, inserting the append-only `qa_decision_supersessions` row. Final records carry no `recommended_by` (PD-QD-4); no `policy_snapshot` (PD-QD-5). Drafts are immutable; `confirmed` iff referenced by a decision's `draft`.

### Waiver

```sql
CREATE TABLE waivers (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  scope_kind text NOT NULL CHECK(scope_kind IN ('task','test_cycle')),
  task uuid, test_cycle uuid,
  rationale text NOT NULL CHECK(length(rationale) >= 1),
  risk text NOT NULL CHECK(length(risk) >= 1),
  linked_kind text CHECK(linked_kind IN ('failure','defect','policy_exception')),
  linked_id uuid,
  conditions text NOT NULL DEFAULT '',
  valid_until timestamptz,
  status text NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','approved','revoked','expired')),
  requested_by uuid NOT NULL REFERENCES principals(id), requested_at timestamptz NOT NULL DEFAULT now(),
  approved_by uuid REFERENCES principals(id), approved_at timestamptz,
  revoked_by uuid REFERENCES principals(id), revoked_at timestamptz, revoke_reason text,
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, project, task) REFERENCES tasks(workspace, project, id),
  FOREIGN KEY(workspace, project, test_cycle) REFERENCES test_cycles(workspace, project, id),
  CHECK((scope_kind='task') = (task IS NOT NULL)),
  CHECK((scope_kind='test_cycle') = (test_cycle IS NOT NULL)),
  CHECK((linked_kind IN ('failure','defect') AND linked_id IS NOT NULL)
     OR (linked_kind = 'policy_exception' AND linked_id IS NULL)
     OR (linked_kind IS NULL AND linked_id IS NULL)),
  CHECK(status <> 'approved' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
  CHECK(status <> 'revoked' OR (revoked_by IS NOT NULL AND revoked_at IS NOT NULL AND revoke_reason IS NOT NULL)),
  CHECK(status <> 'expired' OR (approved_at IS NOT NULL AND valid_until IS NOT NULL))
);
```
- Lifecycle: `requested→approved`; `requested→revoked` (requester or approver cancels); `approved→revoked`; `approved→expired` (Section 4.F): expiry is derived lazily on read (`effective_status='expired'` when `status='approved'` and `valid_until < now()`); a background sweep updates `status='expired'` with `actor_type='system'` and audit `waiver.expire`. There is no client expiry mutation endpoint. Expired/revoked waivers remain in history and never justify a current exception.
- Authorization: request = `waiver.request`; approve = `waiver.approve` (human only); revoke = `waiver.revoke` (approver-self, or Owner/Admin).
- Waivers never modify the original Failure, Defect or Attempt — asserted by `TestWaiverNeverMutatesTargets`.

## 11. Agent Team (`021`)

```sql
CREATE TABLE agent_teams (
  workspace uuid NOT NULL REFERENCES workspaces,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL, description text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES principals(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, id), UNIQUE(workspace, name)
);
CREATE TABLE agent_team_versions (
  workspace uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
  team uuid NOT NULL, version int NOT NULL CHECK(version >= 1),
  members jsonb NOT NULL,
  digest text NOT NULL,
  created_by uuid NOT NULL REFERENCES principals(id), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, id), UNIQUE(workspace, team, version),
  FOREIGN KEY(workspace, team) REFERENCES agent_teams(workspace, id)
);
CREATE TRIGGER immutable_atv BEFORE UPDATE OR DELETE ON agent_team_versions
  FOR EACH ROW EXECUTE FUNCTION reject_change();
ALTER TABLE versions ADD COLUMN team_pins jsonb NOT NULL DEFAULT '{}'::jsonb;
```
Workspace-scoped registry; versioned immutable compositions; publish-time pinning into `versions.team_pins`; effective authority = intersection of team snapshot authority, workflow configuration and effective capability grants (PD-AT-5). Team references resolve at publish; later edits never change a published version or a historical Run.

## 12. Permissions: capability grants (`017`) — P0-3

```sql
CREATE TABLE member_grants (
  workspace uuid NOT NULL, principal uuid NOT NULL,
  grant_name text NOT NULL,
  effect text NOT NULL CHECK(effect IN ('grant','revoke')),
  set_by uuid NOT NULL REFERENCES principals(id),
  set_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL DEFAULT '',
  PRIMARY KEY(workspace, principal, grant_name),
  FOREIGN KEY(workspace, principal) REFERENCES members(workspace, actor)
);
```

**Resolution rule (one tested function `effectiveCapabilities(role, grants)`):**
1. Storage role `admin` → Workspace Admin defaults (all capabilities); `owner` → Workspace Owner defaults (all); `editor` → union of Workflow Builder and QA Operator defaults; `viewer` → Stakeholder/Viewer defaults (`workspace.read` only); `removed` → none.
2. Apply explicit rows for the member: `effect='grant'` adds, `effect='revoke'` removes. An explicit row always wins over the default (grant over absent default; revoke over present default).
3. Workspace Owner and Workspace Admin **always** hold every capability — a `revoke` row for them is rejected (422 `grant.not_revocable`); only Owner/Admin may write `member_grants` (`workspace.grants`); every write is audited (`member.grant` / `member.revoke`).
4. **Authorization is capability-first:** `requireCapability(cap)` resolves membership + effective capabilities; `members.role` is never checked as an alternative path. Existing pre-v1.2.2 endpoints keep their current role wrapper until their phase migrates them (Phase 1 adds the capability check to every new endpoint; existing endpoints are unchanged — no new endpoint may use a role check).

### 12.1 Canonical Capability Registry (authoritative for Backend, Frontend and UX)

Identifiers are byte-identical across ADRs, Domain Design, API Contracts, Execution Design, Integration Design, Implementation Plan, and the UX handoff. Actor type: **H** = human via API, **A** = server-side agent path only (no human token may invoke). Grantable: all capabilities are explicitly grantable/revocable by Owner/Admin for non-Owner/Admin members (Owner/Admin always hold all).

| ID | Resource | Action | Scope | Description | Default roles (Owner, Admin always) | Actor | Endpoints / operations |
|---|---|---|---|---|---|---|---|
| `workspace.read` | Workspace | read | Workspace/Project | Read workspace/project data | all six roles | H | all GETs |
| `workspace.members` | Workspace | membership | Workspace | add/change/remove member roles | Owner, Admin | H | `PUT W/members/{actor}`, `GET W/members` |
| `workspace.grants` | Workspace | grant administration | Workspace | grant/revoke capabilities | Owner, Admin | H | `POST W/members/{actor}/grants` |
| `workspace.principals` | Workspace | principal provisioning | Workspace | provision/disable principals | Owner, Admin | H | `POST W/members` (provision), `PUT W/principals/{id}` |
| `workspace.audit` | Workspace | audit read | Workspace | read audit log | Owner, Admin | H | `GET W/audit` |
| `task.manage` | Task/Cycle | manage | Project | create/edit/transition/reopen/archive Task; create/activate/complete/cancel Cycle; assign/revoke/reassign Run to Cycle | Workflow Builder, QA Operator | H | §1, §2, §3 |
| `requirement.manage` | Requirement inventory | manage | Project | create/declare/supersede a Requirement inventory | Workflow Builder, QA Operator | H | `POST/GET P/requirement-inventories` |
| `workflow.edit` | Workflow | create/edit | Project | create/edit workflow drafts | Workflow Builder | H | existing draft endpoints |
| `workflow.publish` | Workflow | publish | Project | publish immutable versions | Workflow Builder | H | existing publish path |
| `run.start` | Run | start | Project | start a Run; create a Test Attempt (retry) | Workflow Builder, QA Operator | H | `POST P/runs`, `POST .../attempts` |
| `run.cancel` | Run | cancel | Project | cancel a Run | Workflow Builder, QA Operator | H | `POST P/runs/{run}/cancel` |
| `case.edit` | Test Case/Suite | edit | Project | create/edit draft versions; submit for review; archive a draft | Workflow Builder, QA Operator | H | §4 |
| `case.approve` | Test Case/Suite | review | Project | approve / reject / deprecate / archive a concrete version | QA Reviewer | H | §4 review actions |
| `activity.assign` | Manual Activity | assign | Project | assign/cancel Manual Activity | Workflow Builder, QA Operator | H | §6 |
| `activity.submit` | Manual Activity | submit | Project | submit a Manual Activity (assignee must hold it) | Workflow Builder, QA Operator, QA Reviewer | H | `POST .../submit` |
| `evidence.override` | Evidence policy | override | Project | override `evidence_incomplete` with reason | QA Reviewer | H | submission / attempt completion |
| `evidence.retention` | Evidence | retention | Project | expire or delete Evidence binary | Owner, Admin | H | `POST P/evidence/{id}/expire`, `POST P/evidence/{id}/delete` |
| `failure.propose` | Failure | propose classification | Project | agent classification proposal | **none** (agent path only) | A | `POST P/failures/{failure}/classifications` (agent path) |
| `decision.propose` | QA Decision | propose recommendation | Project | agent recommendation draft for a QA Decision (never a final decision) | **none** (agent path only) | A | `POST P/qa-decisions/recommend` (server-side agent path) |
| `failure.classify` | Failure | confirm/reclassify | Project | human confirmation or reclassification | QA Reviewer | H | `POST P/failures/{failure}/classifications` |
| `defect.manage` | Defect | manage | Project | create/edit/link; edges 5, 8, 9, 10, 11 of the Defect transition matrix (confirmed→in_progress, in_progress→resolved, in_progress→deferred, resolved→closed, resolved→in_progress) | Workflow Builder, QA Operator | H | §9 |
| `defect.confirm` | Defect | confirm | Project | edges 2, 3, 4, 6, 7, 12, 13, 14 of the Defect transition matrix (confirm, reject/defer from open or confirmed, reopen to open) | QA Reviewer | H | §9 |
| `qa.decide` | QA Decision | decide | Project | confirm/supersede a final QA Decision (reason mandatory when superseding) | QA Reviewer | H | §10 |
| `waiver.request` | Waiver | request | Project | request a Waiver | Workflow Builder, QA Operator, QA Reviewer | H | §11 |
| `waiver.approve` | Waiver | approve | Project | approve a Waiver | QA Reviewer | H | §11 |
| `waiver.revoke` | Waiver | revoke | Project | revoke a Waiver (approver-self, or Owner/Admin) | QA Reviewer (approver-self) | H | §11 |
| `team.manage` | Agent Team | manage | Workspace | create/edit/approve team versions | Workflow Builder | H | §12 |
| `integration.manage` | Integration | configure/refresh/link | Workspace | configure integrations, manual refresh, link existing external issue | **Owner, Admin only** | H | Integration Design |
| `report.generate` | QA Report | generate | Project | preview and generate report snapshots | QA Reviewer | H | §13 |
| `report.export` | QA Report | export | Project | export a snapshot (P1) | QA Reviewer | H | `GET P/reports/{id}/export` (P1) |

**Reconciliation notes (v1.2.3):** `decision.propose` is the Agent-only capability for QA Decision recommendations (R5) — it is distinct from `failure.propose` (Failure classification proposals) and from `qa.decide` (human confirmation/supersession); `qa.decide` is canonical (absorbs the old `decision.confirm`); `failure.classify` (human) and `failure.propose` (agent-only) stay distinct; `evidence.override` is its own capability (never `case.approve`); `workspace.principals` and `report.generate` are now in the registry with explicit defaults; `evidence.retention`, `requirement.manage`, `workspace.audit`, `report.export` are added because v1.2.1 referenced their operations without an identifier. No other capability identifiers are used anywhere in the package.

### 12.2 Six-role default matrix (no blank or implicit cells)

| Capability | Workspace Owner | Workspace Admin | Workflow Builder | QA Operator | QA Reviewer | Stakeholder/Viewer |
|---|---|---|---|---|---|---|
| `workspace.read` | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `workspace.members` | ✔ | ✔ | — | — | — | — |
| `workspace.grants` | ✔ | ✔ | — | — | — | — |
| `workspace.principals` | ✔ | ✔ | — | — | — | — |
| `workspace.audit` | ✔ | ✔ | — | — | — | — |
| `task.manage` | ✔ | ✔ | ✔ | ✔ | — | — |
| `requirement.manage` | ✔ | ✔ | ✔ | ✔ | — | — |
| `workflow.edit` | ✔ | ✔ | ✔ | — | — | — |
| `workflow.publish` | ✔ | ✔ | ✔ | — | — | — |
| `run.start` | ✔ | ✔ | ✔ | ✔ | — | — |
| `run.cancel` | ✔ | ✔ | ✔ | ✔ | — | — |
| `case.edit` | ✔ | ✔ | ✔ | ✔ | — | — |
| `case.approve` | ✔ | ✔ | — | — | ✔ | — |
| `activity.assign` | ✔ | ✔ | ✔ | ✔ | — | — |
| `activity.submit` | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| `evidence.override` | ✔ | ✔ | — | — | ✔ | — |
| `evidence.retention` | ✔ | ✔ | — | — | — | — |
| `failure.propose` | — (agent path only) | — (agent path only) | — (agent path only) | — (agent path only) | — (agent path only) | — (agent path only) |
| `decision.propose` | — (agent path only) | — (agent path only) | — (agent path only) | — (agent path only) | — (agent path only) | — (agent path only) |
| `failure.classify` | ✔ | ✔ | — | — | ✔ | — |
| `defect.manage` | ✔ | ✔ | ✔ | ✔ | — | — |
| `defect.confirm` | ✔ | ✔ | — | — | ✔ | — |
| `qa.decide` | ✔ | ✔ | — | — | ✔ | — |
| `waiver.request` | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| `waiver.approve` | ✔ | ✔ | — | — | ✔ | — |
| `waiver.revoke` | ✔ | ✔ | — | — | ✔ (approver-self) | — |
| `team.manage` | ✔ | ✔ | ✔ | — | — | — |
| `integration.manage` | ✔ | ✔ | — | — | — | — |
| `report.generate` | ✔ | ✔ | — | — | ✔ | — |
| `report.export` | ✔ | ✔ | — | — | ✔ | — |

Every capability has exactly one default set and one administration rule (Owner/Admin grant or revoke for non-Owner/Admin members; audited). No generic policy engine. `defect.manage` = QA Operator+/Workflow Builder+ and `defect.confirm` = QA Reviewer+ (ADR-005, unchanged).

## 13. QA Report snapshots and metrics (`021`) — P0-10, P0-11, P1-12

### 13.1 Requirement inventory (P0-10; immutability per v1.2.3 R7)

```sql
CREATE TABLE requirement_inventories (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  source_kind text NOT NULL CHECK(source_kind IN ('import','tracker','manual_declaration')),
  source_ref text NOT NULL DEFAULT '',
  source_version text NOT NULL CHECK(length(source_version) >= 1),
  scope jsonb NOT NULL DEFAULT '{}',
  scope_key text NOT NULL CHECK(scope_key ~ '^sha256:[0-9a-f]{64}$'),   -- sha256(canonical_json(scope))
  declared_complete boolean NOT NULL,                                   -- explicit human declaration (requirement.manage)
  declared_by uuid NOT NULL REFERENCES principals(id),
  declared_at timestamptz NOT NULL DEFAULT now(),
  item_count int NOT NULL CHECK(item_count >= 0),
  digest text NOT NULL CHECK(digest ~ '^sha256:[0-9a-f]{64}$'),        -- sha256(canonical_json(identity + items))
  state text NOT NULL DEFAULT 'active' CHECK(state IN ('active','superseded','invalidated')),
  superseded_by uuid,
  state_reason text NOT NULL DEFAULT '',
  state_changed_by uuid REFERENCES principals(id),
  state_changed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, project) REFERENCES projects(workspace, id),
  FOREIGN KEY(workspace, project, superseded_by) REFERENCES requirement_inventories(workspace, project, id),
  CHECK(superseded_by IS NULL OR superseded_by <> id),
  CHECK(state <> 'superseded' OR superseded_by IS NOT NULL),
  CHECK(state = 'active' OR (state_changed_at IS NOT NULL AND state_changed_by IS NOT NULL)),
  CHECK(state = 'active' OR length(state_reason) >= 1)
);
CREATE UNIQUE INDEX requirement_inventories_one_active
  ON requirement_inventories(workspace, project, source_kind, source_ref, scope_key) WHERE state = 'active';

CREATE TABLE requirement_inventory_items (
  workspace uuid NOT NULL, project uuid NOT NULL,
  inventory uuid NOT NULL,
  req_key text NOT NULL,                    -- normalized canonical key: lower(trim(source)) || ':' || lower(trim(external_id))
  source text NOT NULL, external_id text NOT NULL,
  title text NOT NULL DEFAULT '',
  testable boolean NOT NULL DEFAULT true,
  PRIMARY KEY(workspace, project, inventory, req_key),
  UNIQUE(workspace, project, inventory, source, external_id),
  FOREIGN KEY(workspace, project, inventory) REFERENCES requirement_inventories(workspace, project, id)
);

-- R7: inventory identity, content, digest, item_count and declaration are immutable;
-- only active -> superseded|invalidated is permitted.
CREATE FUNCTION guard_requirement_inventory_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.workspace <> OLD.workspace OR NEW.project <> OLD.project OR NEW.id <> OLD.id
     OR NEW.name <> OLD.name OR NEW.source_kind <> OLD.source_kind
     OR NEW.source_ref <> OLD.source_ref OR NEW.source_version <> OLD.source_version
     OR NEW.scope::text <> OLD.scope::text OR NEW.scope_key <> OLD.scope_key
     OR NEW.declared_complete <> OLD.declared_complete OR NEW.declared_by <> OLD.declared_by
     OR NEW.declared_at <> OLD.declared_at OR NEW.item_count <> OLD.item_count
     OR NEW.digest <> OLD.digest OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'immutable record';
  END IF;
  IF OLD.state <> 'active' THEN RAISE EXCEPTION 'immutable record'; END IF;
  IF NEW.state NOT IN ('superseded','invalidated') THEN RAISE EXCEPTION 'invalid state transition'; END IF;
  IF NEW.state = 'superseded' AND NEW.superseded_by IS NULL THEN RAISE EXCEPTION 'superseded_by required'; END IF;
  IF NEW.state = 'invalidated' AND NEW.superseded_by IS NOT NULL THEN RAISE EXCEPTION 'invalidated has no successor'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER requirement_inventory_guard BEFORE UPDATE ON requirement_inventories
  FOR EACH ROW EXECUTE FUNCTION guard_requirement_inventory_update();
CREATE TRIGGER requirement_inventory_no_delete BEFORE DELETE ON requirement_inventories
  FOR EACH ROW EXECUTE FUNCTION reject_change();

CREATE FUNCTION guard_requirement_item_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s text;
BEGIN
  SELECT state INTO s FROM requirement_inventories
   WHERE workspace=NEW.workspace AND project=NEW.project AND id=NEW.inventory;
  IF s IS DISTINCT FROM 'active' THEN RAISE EXCEPTION 'immutable record'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER requirement_item_insert_guard BEFORE INSERT ON requirement_inventory_items
  FOR EACH ROW EXECUTE FUNCTION guard_requirement_item_insert();
CREATE TRIGGER immutable_rii BEFORE UPDATE OR DELETE ON requirement_inventory_items
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```
- **Complete inventory** = an inventory with `state='active'`, `declared_complete=true` (an explicit human declaration by `requirement.manage`), `item_count > 0`, a non-empty `source_version` and `digest`, and a `scope` covering the report scope. Completeness is **never inferred** from the existence of requirement links.
- **Canonicalization and digest (R7):** `canonical_json(x)` = JSON with object keys sorted lexicographically, no insignificant whitespace, arrays in documented order; items are sorted by `req_key`; `scope_key = sha256(canonical_json(scope))`; `digest = sha256(canonical_json({source_kind, source_ref, source_version, scope_key, declared_complete, items:[{req_key, source, external_id, title, testable}]}))`; `item_count` = number of deduplicated items. The server computes `scope_key`, `item_count` and `digest` at creation; client-supplied values are rejected (422 `requirement.digest_forbidden`). Both are immutable once written.
- **Dedup:** `req_key` is the normalized `(source, external_id)`; import rejects/merges duplicates by that key; Test Case `content.requirement_links` entries are normalized to the same key and multiple links to one requirement count once.
- **Immutability (R7):** inventory identity, content, declaration, `item_count` and `digest` are frozen at insert; `requirement_inventory_items` are append-only at creation (insert allowed only while the parent is `active`) and never updated or deleted. **No historical inventory content can change after a report referenced it** — the report stores `inventory:{id, source_version, digest, declared_complete, item_count}` in `provenance`.
- **Supersession / replacement:** a new inventory for the same `(source_kind, source_ref, scope_key)` is created in one transaction: lock the old active row `FOR UPDATE`; insert the new inventory + items; `UPDATE` the old row to `state='superseded'`, `superseded_by=new.id`, `state_reason`, `state_changed_by/at`. The partial unique index allows at most one active inventory per tuple; a concurrent creator gets 409 `requirement.inventory_conflict`. The old row keeps its original content forever.
- **Invalidation:** `POST .../invalidate` with `{"reason"}` (required) — lock the row `FOR UPDATE`; `active → invalidated`, `state_reason`, `state_changed_by/at`; audit `requirement.inventory.invalidate`; invalidated inventories remain readable but are never used for M1/M2.
- **Stale/unavailable:** an inventory is stale when `source_version` differs from the declared current source version or it has been superseded/invalidated. **M1/M2:** computed only against an active complete inventory covering the scope; otherwise `value:"N/A", insufficient_data:true, reason:"requirement_inventory_incomplete"` (or `"requirement_inventory_stale"` / `"requirement_inventory_missing"`). Zero items with `declared_complete=true` → denominator 0 → N/A. Partial links never form the denominator.

### 13.2 Report scope, preview, immutable snapshot (P0-11, P1-12)

**Scope object:** `{"task"?: id, "test_cycle"?: id, "runs"?: [id], "date_range"?: {"from","to"}, "environments"?: [id], "workflows"?: [id]}` — all ids must belong to the project; `test_cycle.task` must equal `task` when both are present; explicit `runs` must be within the project and match the other filters; `date_range` bounds the `finalized_at`/`generated_at` window. Validation errors → 422 `report.scope_invalid` (with the offending field).

```sql
CREATE TABLE qa_reports (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  report_type text NOT NULL CHECK(report_type IN ('executive_summary','detailed_qa','coverage_traceability','defect_failure','run_cycle_comparison')),
  schema_version text NOT NULL DEFAULT 'report-v1',
  scope jsonb NOT NULL,
  sections jsonb NOT NULL,
  snapshot jsonb NOT NULL,
  provenance jsonb NOT NULL,
  metrics_version text NOT NULL,
  calc_version text NOT NULL,
  data_as_of timestamptz NOT NULL,
  generated_by uuid NOT NULL REFERENCES principals(id),
  generated_at timestamptz NOT NULL DEFAULT now(),
  snapshot_digest text NOT NULL,
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, project) REFERENCES projects(workspace, id)
);
CREATE TRIGGER immutable_qar BEFORE UPDATE OR DELETE ON qa_reports
  FOR EACH ROW EXECUTE FUNCTION reject_change();

CREATE TABLE report_jobs (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  requested_by uuid NOT NULL REFERENCES principals(id),
  report_type text NOT NULL,
  scope jsonb NOT NULL, sections jsonb NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','completed','failed')),
  report uuid, error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz, finished_at timestamptz,
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, project, report) REFERENCES qa_reports(workspace, project, id),
  CHECK((status='completed') = (report IS NOT NULL)),
  CHECK((status='failed') = (error IS NOT NULL))
);
```
- **Preview:** `POST P/reports/preview` — read-only, requires `report.generate`; executes in one `REPEATABLE READ READ ONLY` transaction (single consistent snapshot) and returns the computed metrics/sections with `data_as_of`, `calc_version`, `schema_version`, and the inventory completeness flags. Nothing is persisted; audit `report.preview`.
- **Final snapshot:** `POST P/reports` — requires `report.generate`; same `REPEATABLE READ` computation; the result is written as an immutable `qa_reports` row with `provenance` = `{calc_version, metrics_version, schema_version, domain_migration, inventory:{id,source_version,digest,declared_complete}, counts:{runs,executions,attempts,evidence,defects}, snapshot_digest}` and `snapshot_digest = sha256(canonical_json(snapshot))`. Later changes never affect it (time-cut semantics; `data_as_of = generated_at`).
- **Large datasets / async:** synchronous when the scope estimate (counted in the same transaction) is ≤ 20,000 finalized executions and ≤ 200 Runs (returns 201 with the snapshot); above the threshold `POST P/reports` inserts a `report_jobs` row and returns 202 `{job_id}`; the control worker computes the snapshot and links `report_jobs.report`; `GET P/reports/jobs/{id}` returns status and `report_id` when complete. Both paths produce the identical immutable snapshot shape.
- **Retrieval/export:** `GET P/reports` (paginated), `GET P/reports/{id}` returns the stored snapshot (never recomputed). Export is P1 (`report.export`).
- **Metrics definitions** (all **Draft / Pending Product Sign-off**; `calc_version = metrics-draft-N`; every envelope `{metric, value, numerator, denominator, unit, scope, exclusions, time_window, calc_version, insufficient_data, reason?}`; N/A when denominator 0 or required data absent — never 0):

| # | Metric | Numerator / denominator (unit) | Finality & window | Key exclusions / rules |
|---|---|---|---|---|
| M1 | Requirement Design Coverage | requirements in complete inventory with ≥1 linked Test Case / testable requirements in inventory ×100 (requirement) | snapshot as of `data_as_of` | requires complete inventory else N/A; non-testable excluded; dedup by `req_key` |
| M2 | Requirement Execution Coverage | requirements with ≥1 valid execution / testable requirements in complete inventory ×100 (requirement) | executions with ≥1 completed attempt; window on execution `created_at` within scope | requires complete inventory else N/A |
| M3 | Test Case Traceability | latest-approved Test Case versions with ≥1 requirement link / latest-approved versions in scope ×100 (version) | as of `data_as_of` | archived cases excluded; links deduped by `req_key` |
| M4 | Test Execution Rate | Test Case Versions with ≥1 valid execution / eligible Test Case Versions in scope ×100 (version) | valid execution = ≥1 completed attempt | archived/deprecated-only excluded |
| M5 | Pass Rate | finalized executions with `final_outcome='passed'` / finalized executions with `final_outcome IN ('passed','failed')` ×100 (**finalized Test Execution**) | finalized only; window on `finalized_at` | `error`, `inconclusive`, `blocked`, `skipped` excluded; active/re-opened excluded; Error never product Fail |
| M6 | Evidence Completeness | completed attempts with pinned policy `required` and `evidence_complete=true` / completed attempts with pinned policy `required` ×100 (attempt) | historical at attempt completion; window on `ended_at` | policy ≠ required excluded; overrides counted complete with override count reported; current binary availability never used |
| M7 | Retry Recovery Rate | finalized executions with ≥1 completed `failed` attempt and ≥1 later completed attempt whose `final_outcome='passed'` / finalized executions with ≥1 completed `failed` attempt and ≥1 later completed attempt ×100 (finalized execution) | finalized only; window on `finalized_at` | final outcome decides: Failed→Passed→Failed not recovered; `error` attempts ignored as outcomes; never counts execution as recovered if final ≠ passed |
| M8 | Flaky Test Rate | Test Case Versions with both a finalized `passed` and a finalized `failed` execution / Test Case Versions with ≥2 comparable finalized executions ×100 (Test Case Version) | finalized only; window on `finalized_at` | comparable = same `(test_case, version)`; only `passed`/`failed` are comparable; active/re-opened excluded |
| M9 | Defect Yield | distinct Defects effectively confirmed at snapshot time, linked into scope / distinct Test Case Versions with ≥1 valid execution ×100 (defect per version) | effective confirmation as of `data_as_of` | unconfirmed excluded; confirmed-then-rejected/deferred excluded; unique count; snapshot time-cut |

## 14. Audit extension (`017`)

```sql
ALTER TABLE audit ADD COLUMN actor_type text NOT NULL DEFAULT 'human'
  CHECK(actor_type IN ('human','agent','system'));
ALTER TABLE audit ADD COLUMN actor_agent uuid;
ALTER TABLE audit ADD CONSTRAINT audit_actor_agent_fk
  FOREIGN KEY(workspace, actor_agent) REFERENCES agents(workspace, id);
INSERT INTO principals(name, token_hash, disabled)
  VALUES ('torveth-system', decode(repeat('00', 32), 'hex'), true)
  ON CONFLICT (name) DO NOTHING;
```
Existing rows backfill `'human'` (conservative default). `audit.actor` is a nullable FK to `principals` **[Verified]**; for human rows it is the acting principal; for agent/system rows it records the initiating principal when a request context exists, otherwise the provisioned **`torveth-system`** principal (seeded above with `disabled=true` and a token hash no token can match — it can never authenticate; system/agent rows are written only by server-side paths; client-supplied actor attribution fields are rejected 422 `actor.forbidden_field`). The API anti-spoofing rule is in API Contracts §0.

## 15. Idempotency (`017`)

```sql
CREATE TABLE idempotency_keys (
  workspace uuid NOT NULL REFERENCES workspaces,
  key text NOT NULL CHECK(length(key) BETWEEN 1 AND 200),
  method text NOT NULL, path text NOT NULL,
  request_hash text NOT NULL,
  response_status int NOT NULL,
  response_body jsonb NOT NULL,
  resource_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  PRIMARY KEY(workspace, key)
);
```
Scope `(workspace, key)`; same key + same method/path/request hash → stored response (200 replay); same key + different request → 409 `idempotency.conflict`. Keys expire after 7 days.

## 16. Invariant → enforcement table (database and transaction design review)

| Invariant | DB constraint | Transaction / lock | Losing request | Test |
|---|---|---|---|---|
| Zero-or-one current Cycle per Run | `enforce_open_cycle` trigger + unique index `rca_one_revocation` | run advisory lock then cycle row lock | 409 `run.cycle_assigned` | concurrent assign ×2 |
| Closed Cycle cannot gain/lose membership | `enforce_open_cycle` trigger (`FOR SHARE` on cycle row) | global order §3.2: Task `FOR SHARE` → run advisory → cycle `FOR UPDATE` (ascending id); completion Task `FOR SHARE` → cycle `FOR UPDATE` | 409 `cycle.closed` | assign vs complete; revoke vs complete; start vs complete |
| Cycle completion only when all member Runs terminal | — (cross-table) | completion locks cycle `FOR UPDATE`, checks `run_current_cycle` ⋈ `projections` after lock | 409 `cycle.runs_active` | assign vs complete; reassign vs complete |
| Reassignment atomic | — | one transaction; inserts revoke then assign; both or neither | — | concurrent reassign ×2 |
| Run start eligibility vs Task status | FK to tasks; CHECKs on tasks | global order step 1: run start `FOR SHARE` on task row; transitions `FOR UPDATE` | 422 `task.run_ineligible` / 409 `task.terminal` | start vs transition-to-qa_complete |
| One Execution per (Run, Case Version) | `UNIQUE(workspace, project, run, test_case, test_case_version)` | execution-ensure transaction | 200 idempotent (returns existing) | concurrent ensure |
| At most one active Attempt | partial unique index `one_active_attempt` | execution row `FOR UPDATE` | 409 `attempt.active_exists` | concurrent retry ×2 |
| Attempt numbering | `UNIQUE(workspace, project, test_execution, attempt_no)` | execution row `FOR UPDATE` | loser sees active → 409 | concurrent retry ×2 |
| Terminal Attempt immutable | `guard_attempt_update` trigger | — | 409 `attempt.terminal` | update after complete |
| Review serialization | PK `(…, version, seq)` | version row `FOR UPDATE` | 409 `case.review_conflict` | concurrent approve vs reject |
| Version content immutable | `immutable_tcv`/`immutable_tsv` | — | 422 | update attempt |
| Evidence binary immutable while active | `evidence_parts_delete_guard`, `evidence_parts_immutable` | retention tx sets state first | 409 `evidence.not_retention_eligible` | delete active part |
| Evidence digest/size | CHECKs on upload/evidence/parts | completion transaction | 422 `evidence.digest_mismatch` | corrupt upload |
| Decision supersession linear | composite FKs (same workspace/project/target), `UNIQUE(superseded)`, PK(superseding), `guard_supersession` | target row `FOR UPDATE` | 409 `decision.supersession_conflict` | concurrent decisions; cross-target rejected by FK |
| Decision ordering | `decision_seq`/`supersession_seq` UNIQUE | target row lock | — | equal timestamps |
| Defect confirmation history | PK `(…, seq)`, `immutable_dch` | defect row `FOR UPDATE` | 409 `defect.conflict` | concurrent transitions |
| Failure classification history | PK `(…, seq)`, `immutable_fc` | failure row `FOR UPDATE` | 409 `failure.conflict` | concurrent classify |
| Capability grant/revocation | PK `(workspace, principal, grant_name)` | `member_grants` row upsert; `workspace.grants` check | 403 / 422 `grant.not_revocable` | grant vs revoke race |
| Report snapshot immutable | `immutable_qar` | REPEATABLE READ computation | — | update attempt |
| Integration one active config | partial unique index `WHERE enabled` | insert/enable tx | 409 `integration.active_exists` | enable second |
| Integration poll dedup | `UNIQUE(workspace, integration, dedup_key)` + inflight partial index | job insert `ON CONFLICT DO NOTHING RETURNING` | 200 existing job | duplicate tick |
| Idempotency replay | PK `(workspace, key)` | insert-on-first-write | 409 `idempotency.conflict` | same key different body |

## 17. Composite FK / referenced-column verification table (static check, P0/P1 §13)

| Referencing FK | Referenced table (PK/UNIQUE) | Valid |
|---|---|---|
| `tasks(workspace, project)` → `projects(workspace, id)` | `projects` PK `(workspace, id)` | ✔ |
| `test_cycles(workspace, project, task)` → `tasks(workspace, project, id)` | `tasks` PK | ✔ |
| `run_cycle_assignments(workspace, project, run)` → `runs(workspace, project, id)` | `runs` PK | ✔ |
| `run_cycle_assignments(workspace, project, test_cycle)` → `test_cycles(workspace, project, id)` | `test_cycles` PK | ✔ |
| `run_cycle_assignments(workspace, project, run, test_cycle, revoked_assignment)` → self `(workspace, project, run, test_cycle, seq)` | `UNIQUE(workspace, project, run, test_cycle, seq)` | ✔ |
| `runs(workspace, project, task)` → `tasks(workspace, project, id)` | `tasks` PK | ✔ |
| `test_case_versions(workspace, project, test_case)` → `test_cases(workspace, project, id)` | PK | ✔ |
| `case_review_events(workspace, project, test_case, version)` → `test_case_versions(workspace, project, test_case, version)` | PK | ✔ |
| `test_suite_versions(workspace, project, test_suite)` → `test_suites(workspace, project, id)` | PK | ✔ |
| `suite_review_events(workspace, project, test_suite, version)` → `test_suite_versions(workspace, project, test_suite, version)` | UNIQUE | ✔ |
| `test_executions(workspace, project, run)` → `runs(workspace, project, id)` | PK | ✔ |
| `test_executions(workspace, project, test_case, test_case_version)` → `test_case_versions(workspace, project, test_case, version)` | PK | ✔ |
| `test_executions(workspace, project, id, final_attempt)` → `test_attempts(workspace, project, test_execution, id)` | UNIQUE | ✔ |
| `test_attempts(workspace, project, test_execution)` → `test_executions(workspace, project, id)` | PK | ✔ |
| `manual_activities(workspace, project, run)` / `(…, test_execution)` | `runs` PK / `test_executions` PK | ✔ |
| `manual_activity_submissions(workspace, project, activity)` / `(…, attempt)` / `(…, test_execution)` | PKs | ✔ |
| `evidence_upload_parts(workspace, project, upload)` → `evidence_uploads(workspace, project, id)` | PK | ✔ |
| `evidence(workspace, project, upload)` → `evidence_uploads(workspace, project, id)` | PK | ✔ |
| `evidence_parts(workspace, project, evidence)` → `evidence(workspace, project, id)` | PK | ✔ |
| `failures(workspace, project, run)` / `(…, attempt)` | `runs` PK / `test_attempts` PK | ✔ |
| `failure_classifications(workspace, project, failure)` → `failures(workspace, project, id)` | PK | ✔ |
| `defect_links(workspace, project, defect)` → `defects(workspace, project, id)` | PK | ✔ |
| `defect_confirmation_history(workspace, project, defect)` → `defects(workspace, project, id)` | PK | ✔ |
| `qa_decisions(workspace, project, task/test_cycle/draft)` | PKs | ✔ |
| `qa_decision_supersessions(workspace, project, superseding/superseded, target_kind, target_id)` → `qa_decisions(workspace, project, id, target_kind, target_id)` | UNIQUE | ✔ |
| `agent_team_versions(workspace, team)` → `agent_teams(workspace, id)` | PK | ✔ |
| `member_grants(workspace, principal)` → `members(workspace, actor)` | PK | ✔ |
| `requirement_inventory_items(workspace, project, inventory)` → `requirement_inventories(workspace, project, id)` | PK | ✔ |
| `report_jobs(workspace, project, report)` → `qa_reports(workspace, project, id)` | PK | ✔ |
| `integrations(workspace, credential)` → `credentials(workspace, id)` | PK (`009_intelligence.sql` **[Verified]**) | ✔ |
| `task_external_mappings(workspace, integration, provider)` → `integrations(workspace, id, provider)` | UNIQUE | ✔ |
| `defect_external_mappings(workspace, integration, provider)` → `integrations(workspace, id, provider)` | UNIQUE | ✔ |
| `integration_jobs(workspace, integration)` → `integrations(workspace, id)` | PK | ✔ |
| `audit(workspace, actor_agent)` → `agents(workspace, id)` | PK | ✔ |

## 18. Backfill and retention summary

- Existing `runs`: `task=NULL` grandfathered; new runs require Task. `timeout_seconds=NULL` (no timeout). No other historical row is touched.
- `audit.actor_type` backfill `'human'`; `torveth-system` principal seeded (`disabled=true`).
- Existing typed step outputs (`test-suite-v1`, `step_outputs` in `014`) are not auto-promoted into `test_cases`; promotion is an explicit "propose as draft" action.
- Legacy `artifacts`/`artifact_objects` are untouched and remain governed by their own 7-day TTL and immutability trigger; new `evidence` rows never inherit that TTL.
- Nothing in the product domain is hard-deleted: archive/status only; Evidence binary expiry/deletion preserves metadata and audit; historical completeness is stored at finalization.
