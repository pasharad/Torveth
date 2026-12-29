# Backend Domain Design — Torveth
**Status:** Backend assignment — v1.2.1 (Final Product Corrections applied; awaiting Product implementation-readiness approval)
**Date:** 2026-12-29
**Inputs:** Domain Model Specification v1.0, PRD v1.0, Backend Agent Brief v1.0, Backend Architecture Review (Required Revision v1.1)
**Repository evidence base:** `origin/main` @ `e7f7846` (recon @ `906a7f7`)
**Product decisions incorporated:** all decisions in Review §2 are treated as authoritative and binding on this design; where referenced they are cited as `PD-RC-n`, `PD-TL-n`, `PD-RS-n`, `PD-TV-n`, `PD-FD-n`, `PD-EV-n`, `PD-AT-n`, `PD-QD-n`.

## 0. Design principles

1. **Extend, don't replace.** New tables reference existing `workspaces`, `projects`, `runs`, `versions`, `members`, `principals`, `agents`. No existing table is dropped or loosened.
2. **Immutability via triggers**, exactly as `versions`, `runs`, `audit` are protected today (`reject_change()` in `migrations/002_registry.sql`, `003_runs.sql`).
3. **PostgreSQL is the system of record** for all product entities; Temporal remains orchestration-only (ADR-002).
4. **Append-only event tables** instead of mutating supposedly immutable rows (Run–Cycle assignment events, QA Decision supersession events) — no mutable "revoked"/"superseded" flags on append-only records (PD-RC-7/8, PD-QD-6, ADR-003).
5. **Composite-key discipline.** Every table with PK `(workspace, project, id)` is referenced with the matching three-column FK; workspace-scoped registry tables (`agents`, `agent_teams`) are referenced with `(workspace, id)`.
6. **Forward-only checksummed migrations** in the existing `internal/control/migrations/NNN_name.sql` convention (single transaction under lock, `migrate.go`).

**Canonical actor representation** (used in every new table that records who acted):

```sql
-- actor columns (pattern; repeated per table)
actor_type       text NOT NULL CHECK(actor_type IN ('human','agent','system')),
actor_principal  uuid REFERENCES principals(id),          -- required iff actor_type='human'
actor_agent      uuid,                                    -- required iff actor_type='agent'
-- composite FK to the existing workspace-scoped registry (migrations/013_agents.sql):
FOREIGN KEY(workspace, actor_agent) REFERENCES agents(workspace, id),
-- explicit, non-tautological consistency constraint:
CHECK (
  (actor_type='human'  AND actor_principal IS NOT NULL AND actor_agent IS NULL) OR
  (actor_type='agent'   AND actor_principal IS NULL     AND actor_agent IS NOT NULL) OR
  (actor_type='system'  AND actor_principal IS NULL     AND actor_agent IS NULL)
)
```

This is compatible with existing tables: humans are `principals` (`migrations/001_identity.sql`), AI agents are `agents` (workspace-scoped, `migrations/013_agents.sql`), and `system` covers code-driven actions (reconcile, schedulers) with both references NULL. No other nullable-pair ambiguity is permitted.

**Polymorphic-reference integrity strategy** (used for `evidence.scope_id`, `defect_links.target`, `waivers.linked_id`, and nowhere else): the `scope_kind`/`target_kind` is a CHECK-constrained enum, and the target UUID is validated in the same transaction, in one Go resolver (`internal/control` service layer) that locks the target row (`SELECT ... FOR KEY SHARE`) against the concrete table implied by the kind, plus verifies the target's `(workspace, project)` matches the referencing row. This is the documented strategy; it does not rely on SQL-only enforcement and does not use tautological CHECKs.

## 1. Migrations (canonical identifiers — used identically in `backend-implementation-plan.md`)

| Migration | Contents |
|---|---|
| `017_tasks_cycles.sql` | `tasks`, `test_cycles`, `run_cycle_assignments`, `runs` extensions (`task`, `timeout_seconds`), audit actor columns |
| `018_test_assets.sql` | `test_cases`, `test_case_versions`, `case_review_events`, `test_suites`, `test_suite_versions`, `suite_review_events`, `test_executions`, `test_attempts` |
| `019_manual_evidence.sql` | `manual_activities`, `manual_activity_submissions`, `evidence`, `evidence_uploads`, `evidence_parts` |
| `020_quality.sql` | `failures`, `failure_classifications`, `defects`, `defect_links`, `defect_confirmation_history`, `qa_decision_drafts`, `qa_decisions`, `qa_decision_supersessions`, `waivers` |
| `021_teams_reports_grants.sql` | `agent_teams`, `agent_team_versions`, `versions.team_pins`, `member_grants`, `qa_reports` |
| `022_integrations.sql` | `integrations`, `integration_jobs`, `task_external_mappings`, `task_external_changes`, `defect_external_mappings` (P1) |

Sequencing respects the existing convention: sequential `NNN_` names, one transaction each, forward-only, checksums enforced by `internal/control/migrate.go`. **Numbering basis (corrected per Product P0-1):** the latest existing migration at `origin/main` @ `e7f7846` is **`016_admin_step_types.sql`** — not `015_workflow_templates.sql` — so new migrations start at `017`. No existing migration is modified; no migration is applied or written in this milestone — these are the committed identifiers for the implementation plan.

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
  resumed_status text  CHECK(resumed_status IN ('open','in_progress','ready_for_qa','in_qa'))
    CHECK((status='on_hold') = (resumed_status IS NOT NULL)),   -- PD-TL-4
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
  FOREIGN KEY(workspace, project) REFERENCES projects(workspace, id)
);
CREATE INDEX tasks_status ON tasks(workspace, project, status) WHERE NOT archived;
CREATE INDEX tasks_search ON tasks USING gin(to_tsvector('simple', title || ' ' || key));
```

**Identity/ownership:** Project. **Archive:** `archived=true` + audit; archived tasks are read-only, excluded from lists by default, never deleted (unarchive restores the pre-archive status; see transitions). **Idempotency:** creation accepts `Idempotency-Key`. **Task exists independently of Runs** (no execution-side FK into `tasks` other than from `runs.task`).

### Task transition matrix (exact — replaces v1.0's undefined `previous`; PD-TL-5)

| From | To | Notes |
|---|---|---|
| draft | open | initial activation |
| open | in_progress, on_hold, cancelled | `resumed_status` set to `open` when entering on_hold |
| in_progress | ready_for_qa, on_hold, cancelled | `resumed_status='in_progress'` |
| ready_for_qa | in_qa, on_hold, cancelled | `resumed_status='ready_for_qa'` |
| in_qa | qa_complete, on_hold, cancelled | `resumed_status='in_qa'` |
| on_hold | `<resumed_status>`, cancelled | resume restores the stored status (PD-TL-4) |
| qa_complete | in_progress | **explicit reopen only** (PD-TL-3) |
| cancelled | — | terminal |
| any non-cancelled status | (archive flag) | orthogonal; unarchive restores the pre-archive status (stored at archive time in `updated` row audit; the pre-archive status is recorded in the audit entry because `status` itself is unchanged by archiving) |

The matrix is enforced by one table-driven Go validator (`internal/control` transition package, unit-tested) — never per-endpoint ad-hoc checks (ADR-008).

**Run-start gate (PD-TL-2/3):** a Run may start only when the Task status is one of `open, in_progress, ready_for_qa, in_qa` **and** `archived=false`. Draft, On Hold, Cancelled, archived, and QA Complete (without reopen) are rejected server-side with 422 `task.run_ineligible`.

## 3. Test Cycle (`017`) and Run–Cycle assignment events

```sql
CREATE TABLE test_cycles (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK(length(name) BETWEEN 1 AND 200),
  purpose text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'planned' CHECK(status IN ('planned','active','completed','cancelled')),
  completion_summary jsonb,
  created_by uuid NOT NULL REFERENCES principals(id),
  completed_at timestamptz, cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, project) REFERENCES projects(workspace, id)
);
CREATE INDEX test_cycles_task ON test_cycles(workspace, project, task);
-- (task column: test_cycles.task uuid NOT NULL, composite FK below)
```

Full column set includes `task uuid NOT NULL` with `FOREIGN KEY(workspace, project, task) REFERENCES tasks(workspace, project, id)` (omitted above only for brevity of the index snippet; it is part of `017`).

Lifecycle: `planned→active`; `active→completed`; `planned|active→cancelled`. Completion is **rejected while any currently-assigned Run is non-terminal** (PD-RC-6, checked in the completion transaction). Completing a Cycle never mutates or locks its Runs.

### Run–Cycle assignment: fully specified append-only event model (PD-RC-1…8, ADR-003)

```sql
CREATE TABLE run_cycle_assignments (
  workspace uuid NOT NULL, project uuid NOT NULL,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run uuid NOT NULL,
  test_cycle uuid NOT NULL,
  event text NOT NULL CHECK(event IN ('assigned','revoked')),   -- PD-RC-8: two event kinds, no mutable flag
  revoked_assignment uuid,                  -- revocation references the exact assignment event being revoked (Review v1.2 §4)
  reason text NOT NULL DEFAULT '',
  actor_type text NOT NULL CHECK(actor_type IN ('human','agent','system')),
  actor_principal uuid REFERENCES principals(id),
  actor_agent uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(run, seq),
  FOREIGN KEY(workspace, project, run) REFERENCES runs(workspace, project, id),
  FOREIGN KEY(workspace, project, test_cycle) REFERENCES test_cycles(workspace, project, id),
  FOREIGN KEY(run, revoked_assignment) REFERENCES run_cycle_assignments(run, seq),
  FOREIGN KEY(workspace, actor_agent) REFERENCES agents(workspace, id),
  CHECK((event='revoked') = (revoked_assignment IS NOT NULL)),   -- only revocations carry a target
  CHECK (
    (actor_type='human' AND actor_principal IS NOT NULL AND actor_agent IS NULL) OR
    (actor_type='agent' AND actor_principal IS NULL AND actor_agent IS NOT NULL) OR
    (actor_type='system' AND actor_principal IS NULL AND actor_agent IS NULL)
  )
);
CREATE TRIGGER immutable_rca BEFORE UPDATE OR DELETE ON run_cycle_assignments
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

Semantics:
- **No `runs.test_cycle` column exists** (resolves Review §4.1). Membership never mutates the immutable `runs` row (PD-RC-7). Assignment at run creation is an `assigned` event inserted in the same transaction as the run.
- **Current Cycle of a Run** — deterministic derivation: the run's latest `assigned` event that is not referenced by any later `revoked` event. Exactly one Cycle at a time (PD-RC-3). Queryable via view:
```sql
CREATE VIEW run_current_cycle AS
SELECT a.run, a.test_cycle FROM run_cycle_assignments a
WHERE a.event='assigned'
  AND NOT EXISTS (SELECT 1 FROM run_cycle_assignments v
                  WHERE v.run=a.run AND v.event='revoked' AND v.revoked_assignment=a.seq)
  AND a.seq = (SELECT max(x.seq) FROM run_cycle_assignments x WHERE x.run=a.run);
```
- **Each revocation references the exact assignment event being revoked** (`revoked_assignment`, NOT NULL iff `event='revoked'`, self-FK on `(workspace, project, run, seq)`). A single assignment can be revoked at most once — validated inside the assignment transaction (second revocation → 409 `assignment.already_revoked`).
- **Terminal Runs may be assigned** (PD-RC-2) — no run-state restriction on assignment.
- **Cycle eligibility (PD-RC-5 + Review v1.2 §4):** assignment to a completed or cancelled Cycle is rejected (409 `cycle.closed`), and **revocation/reassignment away from a completed or cancelled Cycle is likewise rejected** — a closed Cycle's membership is frozen at completion/cancellation, so it can neither receive nor lose membership through reassignment. Runs that must be regrouped must be revoked while the Cycle is still `planned`/`active`. This keeps completion summaries stable and derivable. (Both legs of a reassignment are therefore subject to the open-Cycle rule.)
- **Concurrency and atomicity (Review v1.2 §4):** every membership operation (`assign`, `revoke`, reassign) takes a per-run transaction advisory lock (`pg_advisory_xact_lock`) before reading/writing events, so simultaneous assignments of one Run to multiple Cycles serialize: the second transaction observes the first's committed `assigned` event and returns 409 `run.cycle_assigned` (or, with `replace:true`, atomically performs its own revoke+assign). **Reassignment is one transaction**: insert `revoked(previous assignment)` + insert `assigned(new cycle)`, both or neither.
- **Historical membership remains available**: an assignment is effective from its `occurred_at` until the `occurred_at` of the `revoked` event referencing it — the full append-only stream reconstructs membership at any time; cycle summaries and history views read the stream, never a mutated row.

### Run extensions (`017`)

```sql
ALTER TABLE runs ADD COLUMN task uuid;
ALTER TABLE runs ADD COLUMN timeout_seconds int CHECK(timeout_seconds BETWEEN 1 AND 86400);
ALTER TABLE runs ADD COLUMN cancel_reason text;
ALTER TABLE runs ADD CONSTRAINT runs_task_fk FOREIGN KEY(workspace, project, task)
  REFERENCES tasks(workspace, project, id);
```

Removed from v1.0: `runs.test_cycle` (event model replaces it) and `runs.retry_policy` (PD-RS-3/7 — no automatic new-Run retry in v1). `runs` remains immutable via its existing trigger; `cancel_reason` is written by the existing sanctioned CANCELLING update path (`internal/control/cancel.go`) exactly like the state column today. New runs **require** `task`; existing rows are grandfathered with `task=NULL` (backfill note §13).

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
  content jsonb NOT NULL,               -- spec-v1/test-suite-v1 compatible payload (internal/steps/schemas/)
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
  actor uuid NOT NULL REFERENCES principals(id),
  reason text NOT NULL DEFAULT '',
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, test_case, version, seq),
  FOREIGN KEY(workspace, project, test_case, version)
    REFERENCES test_case_versions(workspace, project, test_case, version)
);
CREATE TRIGGER immutable_cre BEFORE UPDATE OR DELETE ON case_review_events
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

**Immutability vs review (Review v1.2 §1, ADR-007/013):** version rows hold immutable identity + content from creation (trigger-frozen); **review actions are separate append-only events**. This resolves the conflict between immutable versions and mutable `status`/reviewer columns — no review field is stored on the version row.

- **Effective version status is derived** deterministically from the event stream: the `action` of the highest-`seq` event, defaulting to `draft` when no event exists. Mapping: `submit_review→in_review`, `approve→approved`, `reject→rejected`, `deprecate→deprecated`, `archive→archived`. One tested Go derivation function is shared by API, suite resolution, run-start snapshotting and metrics.
- **Approval applies to a concrete version** (PD-TV-1) — the `approve` event references `(test_case, version)` exactly. The parent `test_cases` row carries only identity, archive flag, origin, and evidence policy (resolves Review §4.6). `test_cases.status` from v1.0 is removed.
- **Rejecting does not modify content or rewrite history**: a `reject` event is appended; all prior events for that version remain in the stream. Effective status takes the latest event by sequence; the historical approval information stays queryable in the event history.
- **Further editing creates a new Draft version** (`version+1` via the version-creation endpoint); the previously approved version keeps its approval events and remains approved and usable (PD-TV-2).
- **`latest_approved` is deterministic** (PD-TV-3): `max(version)` among versions whose effective status is `approved` (latest event = `approve`). One tested resolver function, also used by the dry-run resolution endpoint.
- **Transaction semantics:** each review action runs in one transaction: lock the version row (`SELECT ... FOR SHARE`), re-derive the effective status, validate the transition against the review matrix, insert the event, commit. Concurrent review actions serialize on the row lock; the second sees the first's event and receives 409. Valid review transitions (ADR-008 validator): `draft→submit_review`; `in_review→approve | reject`; `approved→deprecate | archive`; `rejected→archive`; `deprecated→archive`; no action modifies content.
- Generated cases (`origin='generated'`) enter as draft versions and are never silently promoted (Domain Model 5.5).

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

- Suite versions are immutable (PD-TV-4) — identity + members only. **Suite review uses the same append-only event model as cases**: a parallel `suite_review_events` table (identical shape: `(workspace, project, test_suite, version, seq)` PK, same action set, same `reject_change` trigger) shares the single Go derivation function and transition matrix. No review state is stored on the version row.
- **Run-start resolution snapshot** (PD-TV-5/6, ratified ADR-007): when a Run starts, every suite member is resolved to a concrete `(test_case, version)` — pinned versions as-is, `latest_approved` via the deterministic resolver — and the resolved list is persisted inside `runs.plan`. Later edits cannot change historical Run contents.

## 5. Test Execution and Test Attempt (`018`)

```sql
CREATE TABLE test_executions (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run uuid NOT NULL,
  test_case uuid NOT NULL, test_case_version int NOT NULL,
  -- lifecycle + finalized projection, updated only by the sanctioned
  -- attempt-transition transactions (see below):
  lifecycle text NOT NULL DEFAULT 'in_progress'
    CHECK(lifecycle IN ('in_progress','finalized')),
  final_outcome text CHECK(final_outcome IN ('passed','failed','blocked','skipped','inconclusive','error')),
  final_attempt uuid,
  finalized_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, project, run) REFERENCES runs(workspace, project, id),
  FOREIGN KEY(workspace, project, test_case, test_case_version)
    REFERENCES test_case_versions(workspace, project, test_case, version),
  UNIQUE(run, test_case, test_case_version),  -- ratified identity (Product P0-2): one logical
  -- Execution per concrete Test Case Version within a Run. `test_case_version` alone is an
  -- int and cannot identify a version across cases, so the composite (run, test_case,
  -- test_case_version) is the exact relational form of "UNIQUE(run, test_case_version)".
  CHECK((lifecycle='finalized') = (final_outcome IS NOT NULL)),   -- finalized ⇔ outcome present.
  -- NOTE (PD-FC-1, open Product decision P0-3): this CHECK embodies option (a) — all-cancelled
  -- executions finalize as 'inconclusive'. If Product selects option (b) (finalize with no
  -- outcome), this CHECK is RELAXED to allow final_outcome NULL iff no completed attempt
  -- exists; option (c) removes finalization for all-cancelled entirely. The CHECK as written
  -- is the working assumption, explicitly not frozen until PD-FC-1 is ratified.
  CHECK((lifecycle='finalized') = (finalized_at IS NOT NULL))
);
```

**Execution identity (ratified Product decision, P0-2):** one logical Test Execution represents **one specific Test Case Version within one Run** — `UNIQUE(run, test_case, test_case_version)`. Two consequences, made explicit:
- **Multiple Suite memberships resolve to the same logical execution and never duplicate it:** if a Run's resolved plan contains the same `(test_case, version)` more than once (e.g. the case is a member of several pinned suites, or appears twice in one suite), the run-start execution-ensure step **deduplicates by `(test_case, resolved version)`** and creates exactly one `test_executions` row; every suite/suite-member reference points at that single row.
- The same Test Case at **two different versions** within one Run creates two distinct logical executions (the identity is version-scoped, not case-scoped). Run-start flags such a plan with a warning (same case, different pinned versions) so the operator can regroup before the run proceeds; it is not an error.

CREATE TABLE test_attempts (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  test_execution uuid NOT NULL, attempt_no int NOT NULL CHECK(attempt_no >= 1),
  -- lifecycle status, separate from outcome (Review §B):
  status text NOT NULL DEFAULT 'queued'
    CHECK(status IN ('queued','running','completed','cancelled')),
  outcome text CHECK(outcome IN ('passed','failed','blocked','skipped','inconclusive','error')),
  error_kind text CHECK(error_kind IN ('infrastructure','environment','tooling')),
  retry_reason text,
  execution_method text NOT NULL DEFAULT 'automated' CHECK(execution_method IN ('manual','automated')),
  actor_type text NOT NULL CHECK(actor_type IN ('human','agent','system')),
  actor_principal uuid REFERENCES principals(id), actor_agent uuid,
  context jsonb NOT NULL DEFAULT '{}',   -- environment id, runner id, browser/device metadata
  started_at timestamptz, ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  UNIQUE(test_execution, attempt_no),
  FOREIGN KEY(workspace, project, test_execution) REFERENCES test_executions(workspace, project, id),
  FOREIGN KEY(workspace, actor_agent) REFERENCES agents(workspace, id),
  CHECK((status='completed') = (outcome IS NOT NULL)),        -- outcome required exactly when completed
  CHECK((status='completed') = (ended_at IS NOT NULL)),
  CHECK((outcome='error') = (error_kind IS NOT NULL)),       -- Error is always classified infra/tooling
  CHECK (
    (actor_type='human' AND actor_principal IS NOT NULL AND actor_agent IS NULL) OR
    (actor_type='agent' AND actor_principal IS NULL AND actor_agent IS NOT NULL) OR
    (actor_type='system' AND actor_principal IS NULL AND actor_agent IS NULL)
  )
);
CREATE INDEX attempts_execution ON test_attempts(test_execution, attempt_no);
```

**Attempt lifecycle (Review §B; resolves Review §4.5):**
- `queued → running → completed`; `queued|running → cancelled`. Creating/starting requires **no** outcome; `outcome` is NULL until completion (enforced by the CHECK above).
- **Immutability point:** once `status IN ('completed','cancelled')` the row is frozen — trigger `immutable_attempt_final` rejects any UPDATE when `OLD.status` is terminal. While queued/running, only the sanctioned column set (`status, started_at, outcome, error_kind, ended_at, context`) may change; a trigger whitelists those columns.
- Retry inserts `attempt_no+1` under the same Execution and Run (PD-RS-1); nothing is overwritten.
- Full retry history is preserved: retry reason, actor (typed), timestamps, execution method, environment/runner context, evidence references via `evidence(scope_kind='attempt')`.

**Finality model (Review v1.2 §2, ADR-015) — replaces the plain `latest_completed_attempt_wins` projection:**

The concepts, precisely defined:
- **Latest completed Attempt** — highest `attempt_no` among attempts with `status='completed'`. Exposed as `latest_completed_attempt` + `latest_completed_outcome` (informational/historical).
- **Latest active Attempt** — highest `attempt_no` among attempts with `status IN ('queued','running')`, or NULL. Exposed as `latest_active_attempt`.
- **Current Test Execution lifecycle** — `test_executions.lifecycle`: `in_progress` while any attempt is `queued|running`, else `finalized`.
- **Latest completed outcome** — the outcome of the latest completed attempt (may exist while the execution is still in progress; historical information only).
- **Finalized Test Execution outcome** — `test_executions.final_outcome`, set **exactly once**, when the execution finalizes.

**Exact finality conditions:** an Execution becomes `finalized` when its last remaining non-terminal attempt reaches a terminal status and no new attempt is created. Concretely, the sanctioned attempt-transition transaction re-derives state after every attempt `complete`/`cancel`:
1. If any attempt is `queued` or `running` → `lifecycle='in_progress'`, `final_outcome` stays NULL. The previously completed outcome remains visible **only** as `latest_completed_outcome`, never as `final_outcome` — a retry in flight must never let a prior outcome appear final (Review v1.2 §2).
2. If no attempt is `queued` or `running` → `lifecycle='finalized'`. **Cancelled attempts are skipped by the derivation**: a later cancelled attempt never overwrites an earlier completed attempt's outcome — e.g. attempts [1: completed/failed, 2: cancelled] finalize as `failed` from attempt 1.

**The single finality rule (deterministic, tested; the all-cancelled branch is a pending Product decision — see below):**
```
on attempt terminal transition, atomically:
  if EXISTS(attempt IN queued|running):        lifecycle := in_progress;  final_outcome stays NULL
  else:                                        lifecycle := finalized
    final_attempt  := highest attempt_no with status='completed'   -- may be NULL
    if final_attempt IS NOT NULL:
        final_outcome := outcome(final_attempt)
    else:  -- every attempt cancelled, none completed: OPEN PRODUCT DECISION PD-FC-1
        final_outcome := 'inconclusive'   -- working assumption; NOT frozen until Product ratifies
    finalized_at := now()
```
Once finalized, a **new retry** is still permitted: creating a new attempt moves the execution back to `in_progress` (clearing `final_outcome/final_attempt/finalized_at` in the sanctioned create-attempt transaction) — the prior finalization remains in history via the attempt rows and audit trail, and re-finalization follows the same rule. API responses always carry `lifecycle`, `final_outcome`, `latest_completed_attempt/outcome`, and `latest_active_attempt` explicitly so Frontend never infers finality from attempt ordering (contracts §5).

**PD-FC-1 — all-cancelled executions: OPEN Product decision (Product correction P0-3).** When every attempt of an execution was cancelled and none completed, there is **no observed test result**. Cancellation must not be silently treated as an observed outcome. The working assumption in the rule above (`final_outcome='inconclusive'`) is **not ratified**; the schema and tests do **not** freeze it (see ADR-015). Alternatives with consequences:
- **(a) Finalize as `'inconclusive'`** — consistent vocabulary (an existing outcome value), no new values; execution leaves `in_progress` so run-completion gates don't stall on it; metric impact is nil (M5/M6/M7/M8 denominators require a completed attempt — see final report §5). Risk: presents an unobserved execution as having a "result" of sorts, though `inconclusive` semantically means "no determination".
- **(b) Finalize with no outcome** — would require relaxing the `CHECK((lifecycle='finalized') = (final_outcome IS NOT NULL))` constraint to allow `final_outcome IS NULL` when all attempts are cancelled; API adds an explicit `finalized_without_result: true` marker. Cleanest epistemically, but weakens the finality invariant and forces every consumer to handle a third response shape.
- **(c) Never finalize (`lifecycle='in_progress'` forever)** — no constraint change, but the execution blocks run completion unless run-completion semantics are changed to ignore all-cancelled executions; "stuck" states are bad UX and history shows such executions usually need a manual retry anyway.
Backend recommendation: **(a)**; Product chooses before Phase 2 tests are written.

**Outcome semantics:** `failed` = product Fail; `error` = infrastructure/tooling with mandatory `error_kind` (never counted as product Fail in any metric); `inconclusive` is distinct from both. `skipped` is not a Failure classification (Domain Model 5.9.6).

## 6. Manual Test Activity (`019`)

```sql
CREATE TABLE manual_activities (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run uuid NOT NULL, node text NOT NULL,
  test_execution uuid,                     -- bound when the activity executes a persisted Test Case
  assignee_principal uuid REFERENCES principals(id),
  assigned_role text,
  status text NOT NULL DEFAULT 'assigned' CHECK(status IN ('assigned','in_progress','submitted','cancelled')),
  due_at timestamptz,
  created_by uuid NOT NULL REFERENCES principals(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  UNIQUE(run, node),
  FOREIGN KEY(workspace, project, run) REFERENCES runs(workspace, project, id),
  FOREIGN KEY(workspace, project, test_execution) REFERENCES test_executions(workspace, project, id),
  CHECK((assignee_principal IS NULL) = (assigned_role IS NULL))   -- one assignment target, not both/neither
);

CREATE TABLE manual_activity_submissions (
  workspace uuid NOT NULL, project uuid NOT NULL,
  activity uuid NOT NULL,
  steps jsonb NOT NULL DEFAULT '[]',        -- [{step_no, expected, actual}]
  outcome text NOT NULL CHECK(outcome IN ('passed','failed','blocked','skipped','inconclusive')),
  notes text NOT NULL DEFAULT '',
  evidence_ids jsonb NOT NULL DEFAULT '[]',
  evidence_incomplete boolean NOT NULL DEFAULT false,
  override_reason text,
  submitted_by uuid NOT NULL REFERENCES principals(id),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, activity),
  FOREIGN KEY(workspace, project, activity) REFERENCES manual_activities(workspace, project, id)
);
CREATE TRIGGER immutable_mas BEFORE UPDATE OR DELETE ON manual_activity_submissions
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

- One submission per activity (PK); resubmission is a new attempt on the bound execution, not a row mutation.
- When `test_execution` is set, submission records a manual Attempt (`execution_method='manual'`, `actor_type='human'`) on that execution in the same transaction.
- A Manual Activity completes without any approval decision (Domain Model 5.7); Approval gates remain the existing Temporal Update path (`internal/control/decide.go`) — the two are distinct (invariant 10).

## 7. Evidence (`019`)

```sql
CREATE TABLE evidence_uploads (          -- upload sessions (protocol in backend-api-contracts.md §7)
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  declared_digest text NOT NULL, size_bytes int NOT NULL,
  kind text NOT NULL, media_type text NOT NULL,
  scope_kind text NOT NULL CHECK(scope_kind IN ('attempt','execution','manual_activity','failure','defect','qa_decision','run')),
  scope_id uuid NOT NULL,
  actor_type text NOT NULL CHECK(actor_type IN ('human','agent','system')),
  actor_principal uuid REFERENCES principals(id), actor_agent uuid,
  chunk_size int NOT NULL CHECK(chunk_size = 524288),   -- fixed at the existing artifact part size (see below)
  received_chunks int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','committed','aborted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',   -- orphan-session GC only
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, actor_agent) REFERENCES agents(workspace, id)
);

CREATE TABLE evidence (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  upload uuid,                            -- provenance; evidence may also wrap an existing artifact
  artifact uuid,                          -- optional link when reusing an existing single-blob artifact
  kind text NOT NULL CHECK(kind IN ('screenshot','video','api_request','api_response','log',
                                    'browser_metadata','device_metadata','performance','note',
                                    'accessibility','security_repro','file')),
  source text NOT NULL DEFAULT 'upload' CHECK(source IN ('upload','runner','agent','manual')),
  media_type text NOT NULL, digest text NOT NULL, size_bytes int NOT NULL CHECK(size_bytes BETWEEN 1 AND 67108864),
  scope_kind text NOT NULL CHECK(scope_kind IN ('attempt','execution','manual_activity','failure','defect','qa_decision','run')),
  scope_id uuid NOT NULL,
  actor_type text NOT NULL CHECK(actor_type IN ('human','agent','system')),
  actor_principal uuid REFERENCES principals(id), actor_agent uuid,
  retention_state text NOT NULL DEFAULT 'active' CHECK(retention_state IN ('active','expired','unavailable')),
  expires_at timestamptz,                 -- NULL = no binary expiry (PD-EV-3)
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, actor_agent) REFERENCES agents(workspace, id)
);
CREATE INDEX evidence_scope ON evidence(workspace, project, scope_kind, scope_id);
CREATE TRIGGER immutable_evidence BEFORE UPDATE OR DELETE ON evidence
  FOR EACH ROW EXECUTE FUNCTION permit_expiry_update();  -- only retention_state may be updated, by the retention sweep

-- Multi-part byte storage for evidence above 512 KiB, following the proven
-- step_output_parts pattern (migrations/014_step_outputs.sql). One provenance
-- row (evidence) + N 512 KiB parts; parts removed on expiry, provenance kept.
CREATE TABLE evidence_parts (
  workspace uuid NOT NULL, project uuid NOT NULL, evidence uuid NOT NULL,
  part int NOT NULL CHECK(part BETWEEN 1 AND 128),        -- 128 × 512 KiB = 64 MiB cap
  content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 524288),
  PRIMARY KEY(workspace, project, evidence, part),
  FOREIGN KEY(workspace, project, evidence) REFERENCES evidence(workspace, project, id) ON DELETE CASCADE
);
```

- **Retention (PD-EV-2/3, revised ADR-004; Review v1.2 §5):** Evidence **never** inherits the generic artifact 7-day TTL (`migrations/008_evidence.sql` default on `artifacts.expires_at`). The evidence insert sets the backing artifact's `expires_at` explicitly from the configured Workspace/Project evidence-retention policy, or to `'infinity'::timestamptz` when no policy is configured. Only the documented retention sweep may update `evidence.retention_state` (trigger `permit_expiry_update` whitelists exactly that column). **The unconfigured behavior is settled: no automatic seven-day expiry.** The only remaining retention decision concerns *configured* policy values, administrative controls, and legal-deletion requirements (final report §6).
- **Storage compatibility boundary (Review v1.2 §5, verified in repository @ `e7f7846`):** the existing evidence byte path is `artifacts` + `artifact_objects` — **one row, one content blob, hard cap 512 KiB (524288 bytes), no multi-part support** (`internal/control/artifacts.go:19` rejects `> 524288`; `migrations/008_evidence.sql` `CHECK(octet_length(content) BETWEEN 1 AND 524288)`; `UNIQUE(job,kind)`). The only proven multi-part pattern in the repo is `step_outputs`/`step_output_parts` (16×512 KiB parts, provenance row survives expiry — `migrations/014_step_outputs.sql`, `internal/control/stepoutputs.go:23` `stepPartSize = 524288`). Therefore: **client-facing upload chunks are fixed at exactly 512 KiB** — within the existing part limit, no gateway subdivision adapter is claimed. Larger evidence uses a dedicated `evidence_parts` table modeled on `step_output_parts` (new DDL below, following the proven in-repo pattern), with one provenance row per evidence object.
- **Total limit:** the 64 MiB cap is retained and is enforceable safely: it is a server-side check on the declared `size_bytes` at session initialization (413 above 64 MiB) plus a parts-count bound — at 512 KiB parts, 64 MiB = 128 parts, within the same order as the existing 16-part step-output pattern and well within Postgres `bytea` per-row limits.
- **Metadata and audit survive binary expiry** (PD-EV-4): expiry removes `artifact_objects` bytes only; the `evidence` row, its audit entry, and provenance remain queryable, and metrics keep counting the outcome with `retention_state='expired'`.
- **Precise scope (PD-EV-8):** the scope set includes `manual_activity` (PD-EV-7). Precision is enforced by the Go resolver at attach time (§0 integrity strategy): broader-than-known scope → 422 with the suggested scope. No tautological SQL CHECK is claimed.
- Evidence-incomplete marking lives on attempts/activities (not evidence): required-evidence missing → outcome recorded with `evidence_incomplete=true`; override requires permission + reason (Domain Model 5.8).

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
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, project, run) REFERENCES runs(workspace, project, id),
  FOREIGN KEY(workspace, project, attempt) REFERENCES test_attempts(workspace, project, id),
  CHECK((attempt IS NOT NULL) OR (node IS NOT NULL))       -- precise scope: attempt XOR run-step node
);

CREATE TABLE failure_classifications (
  workspace uuid NOT NULL, project uuid NOT NULL,
  failure uuid NOT NULL, seq int NOT NULL CHECK(seq >= 1),
  classification text NOT NULL CHECK(classification IN (...same six values...)),
  rationale text NOT NULL DEFAULT '', evidence jsonb NOT NULL DEFAULT '[]',
  actor_type text NOT NULL CHECK(actor_type IN ('human','agent','system')),
  actor_principal uuid REFERENCES principals(id), actor_agent uuid,
  kind text NOT NULL CHECK(kind IN ('proposal','confirmation','reclassification')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(failure, seq),
  FOREIGN KEY(workspace, project, failure) REFERENCES failures(workspace, project, id),
  FOREIGN KEY(workspace, actor_agent) REFERENCES agents(workspace, id)
);
CREATE TRIGGER immutable_fc BEFORE UPDATE OR DELETE ON failure_classifications
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

**Creation rules (PD-FD-2/3/4, corrected per Review v1.2 §3, ADR-014):**
- `outcome='failed'` completed attempt → a Failure **may** be created automatically, with initial classification **`inconclusive`** and `confirmed=false` — **never `product_failure`**. A Failed outcome is an observation; whether it is a product failure vs a test-definition/data/environment/tooling problem is resolved by proposal and human confirmation, never assumed from the outcome. No new classification value is introduced: `inconclusive` is the documented unclassified initial state, using the existing Domain Model 5.9 vocabulary.
- `outcome='error'` completed attempt → a Failure is created **only when a diagnosable problem is recorded** (the executing path supplies `error_kind` plus an initial classification `runner_tool_failure` or `environment_dependency_failure` with rationale). A bare tool error with no diagnosis produces no Failure.
- `inconclusive` → **never auto-creates a Failure**. A human/agent may create one explicitly with rationale and evidence.
- **Metric implications (documented, no new values):** classifications never alter outcome-based metrics — Pass Rate, Retry Recovery and Flakiness count **outcomes**, not classifications; the initial `inconclusive` state has zero effect on any metric numerator/denominator; a Failure's confirmed classification becomes queryable quality data without changing execution-derived metrics.
- **No automatic Defect creation** from any Failure (PD-FD-5); Defect creation/confirmation is a separate human action (§9).
- `skipped` is not representable as a Failure (Domain Model 5.9.6).

Hybrid classification flow: agent rows are `kind='proposal'` (never confirming); authorized humans confirm or reclassify (`kind='confirmation'` / `kind='reclassification'` with reason); full history retained in the append-only table; `failures.classification` mirrors the latest **confirmed** entry (and stays `inconclusive` until one exists). **Test Execution Outcome and Failure Classification remain separate types** — an outcome change never implies a classification change, and a classification never rewrites an outcome.

## 9. Defect (`020`)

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
  PRIMARY KEY(defect, target_kind, target),
  FOREIGN KEY(workspace, project, defect) REFERENCES defects(workspace, project, id)
);
CREATE TRIGGER immutable_dl BEFORE UPDATE OR DELETE ON defect_links
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

- **`defect_links` corrected** (Review §D): one row per (defect, kind, target); no nullable PK columns. The polymorphic target is validated at insert time by the Go resolver (§0) — including that the target belongs to the same `(workspace, project)` — so every link is provably within the correct Project.
- **Confirmation model (PD-FD-6 + Review v1.2 §6, consistent capability identifiers everywhere):**
  - **Create:** any member with `defect.manage` (default: Workspace Owner, Workspace Admin, Workflow Builder, QA Operator — the same identifiers and matrix in ADR-005, contracts §9 and here). Created defects are `status='open'` — recorded but **not** confirmed.
  - **Confirm:** requires `defect.confirm` (default: Workspace Owner, Workspace Admin, QA Reviewer). Confirmation sets `status='confirmed'`, `confirmed_by`, `confirmed_at` in one audited transaction (`defect.confirm` action).
  - **Creator confirming own defect:** permitted by default when the creator holds `defect.confirm` (e.g. an Admin); a workspace may require separation of duties by granting `defect.manage` without `defect.confirm` (the default matrix already does this: QA Operator has manage-only, QA Reviewer confirm-only). No hard four-eyes rule in v1 — separation is a grant-configuration choice, not code.
  - **Revocation/supersession:** confirmation is **append-only history, not a reversible flag.** Un-confirming is modeled as the defect transition `confirmed→rejected` or `deferred` (server-validated, audited, with reason) — the historical confirmation remains queryable in `defect_confirmation_history`. A re-confirmation after `deferred→open` is a new history event. No row is mutated backwards.
  - **History storage:** `defect_confirmation_history` below — one append-only row per confirmation action; `defects.confirmed_at/confirmed_by` mirror the latest effective confirmation.
  - **Defect Yield effect:** the M9 numerator counts unique defects whose confirmation is **effective at report-snapshot time** — `confirmed_at IS NOT NULL` and the confirmation not subsequently revoked by a rejection/deferral transition (derived from `defect_confirmation_history`; a previously confirmed but later rejected/deferred Defect is not counted). Snapshot semantics (P1-6): because `qa_reports.snapshot` is an immutable, time-cut snapshot computed at `generated_at`, "effective at snapshot time" is the natural evaluation point — later confirmation changes affect future reports only, never an already-generated one. The event history is the audit source. Tests cover: unconfirmed defect excluded; confirmed defect counted once regardless of linked failure count; rejected-after-confirm excluded; later re-confirmation after `deferred→open` counted in subsequent snapshots only.
- Transition matrix: `open→confirmed | rejected | deferred`; `confirmed→in_progress→resolved→closed`; `confirmed→rejected | deferred` (the un-confirm path); `deferred→open`. Server-validated (ADR-008).
- A single Defect may explain multiple Failure observations; multiple Defects may link to one Task (Domain Model 5.10). External mappings are integration mappings only (`021`, P1).

```sql
CREATE TABLE defect_confirmation_history (      -- append-only; mirrors failure-classification pattern
  workspace uuid NOT NULL, project uuid NOT NULL,
  defect uuid NOT NULL, seq int NOT NULL CHECK(seq >= 1),
  action text NOT NULL CHECK(action IN ('confirm','unconfirm_reject','unconfirm_defer')),
  actor uuid NOT NULL REFERENCES principals(id),
  reason text NOT NULL DEFAULT '',
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, defect, seq),
  FOREIGN KEY(workspace, project, defect) REFERENCES defects(workspace, project, id)
);
CREATE TRIGGER immutable_dch BEFORE UPDATE OR DELETE ON defect_confirmation_history
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

## 10. QA Decision and Waiver (`020`)

```sql
CREATE TABLE qa_decision_drafts (         -- agent recommendations; NOT decisions (PD-QD-1/3, ADR-006)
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
  CHECK((task IS NULL) <> (test_cycle IS NULL))          -- exactly one scope
);
CREATE TRIGGER immutable_qadd BEFORE UPDATE OR DELETE ON qa_decision_drafts
  FOR EACH ROW EXECUTE FUNCTION reject_change();

CREATE TABLE qa_decisions (              -- final decisions; FULLY immutable (PD-QD-6, resolves Review §4.3)
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  task uuid, test_cycle uuid,
  value text NOT NULL CHECK(value IN ('pass','conditional_pass','fail','blocked','not_assessed')),
  rationale text NOT NULL DEFAULT '', evidence jsonb NOT NULL DEFAULT '[]',
  related jsonb NOT NULL DEFAULT '{"failures":[],"defects":[],"waivers":[]}',
  draft uuid,                             -- link to the accepted recommendation, if any
  decided_by uuid NOT NULL REFERENCES principals(id),    -- human, mandatory (PD-QD-2)
  decided_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, project, task) REFERENCES tasks(workspace, project, id),
  FOREIGN KEY(workspace, project, test_cycle) REFERENCES test_cycles(workspace, project, id),
  FOREIGN KEY(workspace, project, draft) REFERENCES qa_decision_drafts(workspace, project, id),
  CHECK((task IS NULL) <> (test_cycle IS NULL))
);
CREATE TRIGGER immutable_qad BEFORE UPDATE OR DELETE ON qa_decisions
  FOR EACH ROW EXECUTE FUNCTION reject_change();

CREATE TABLE qa_decision_supersessions (  -- append-only; never mutates a decision row (resolves Review §4.3)
  superseding uuid NOT NULL, superseded uuid NOT NULL,
  decided_by uuid NOT NULL REFERENCES principals(id),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(superseding, superseded),
  FOREIGN KEY(workspace, project, superseding) REFERENCES qa_decisions(workspace, project, id),
  FOREIGN KEY(workspace, project, superseded) REFERENCES qa_decisions(workspace, project, id),
  CHECK(superseding <> superseded)
);
```

- Final records carry **no** `recommended_by` (PD-QD-4; resolves Review §4.2): agent attribution lives on the draft and is reachable via `qa_decisions.draft`.
- **No `policy_snapshot`** (PD-QD-5; no Policy entity is introduced).
- Supersession is an event: the current decision per scope = latest `decided_at` decision **not present** in `qa_decision_supersessions.superseded`. History is never erased (Domain Model 5.11).
- Drafts are immutable; an edited recommendation is a new draft row (append). Draft lifecycle state is derived: `confirmed` iff referenced by a decision's `draft`; otherwise `proposed`. Rejection = simply never confirmed (row retained).

### Waiver

```sql
CREATE TABLE waivers (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  scope_kind text NOT NULL CHECK(scope_kind IN ('task','test_cycle')),   -- concrete, no generic task|cycle text
  task uuid, test_cycle uuid,
  rationale text NOT NULL, risk text NOT NULL,
  linked_kind text CHECK(linked_kind IN ('failure','defect','policy_exception')),
  linked_id uuid,                          -- polymorphic; Go-resolver validated (§0); 'policy_exception' = free-text in rationale
  conditions text NOT NULL DEFAULT '',
  valid_until timestamptz,
  status text NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','approved','revoked','expired')),
  requested_by uuid NOT NULL REFERENCES principals(id), requested_at timestamptz NOT NULL DEFAULT now(),
  approved_by uuid REFERENCES principals(id), approved_at timestamptz,
  revoked_by uuid REFERENCES principals(id), revoked_at timestamptz, revoke_reason text,
  PRIMARY KEY(workspace, project, id),
  FOREIGN KEY(workspace, project, task) REFERENCES tasks(workspace, project, id),
  FOREIGN KEY(workspace, project, test_cycle) REFERENCES test_cycles(workspace, project, id),
  CHECK((scope_kind='task') = (task IS NOT NULL)),        -- exactly one scope (Review §D)
  CHECK((scope_kind='test_cycle') = (test_cycle IS NOT NULL)),
  CHECK((linked_kind IS NULL) = (linked_id IS NULL)),
  CHECK(linked_kind <> 'policy_exception' OR linked_id IS NULL)  -- policy exceptions carry no target id
);
```

- Lifecycle (Review §D): `requested→approved`; `requested→revoked` (requester or approver cancels); `approved→revoked`; `approved→expired` evaluated lazily on read (`valid_until` passed) with a scheduled sweep for indexing. Expired/revoked waivers remain in history and no longer justify a current exception (Domain Model 5.12).
- Authorization: request = `waiver.request` (QA Operator+); approve = `waiver.approve` (QA Reviewer+, human only); revoke = approver or Workspace Admin/Owner.
- **Waivers never modify the original Failure, Defect or Attempt** (PD and Review §D): the waiver service layer performs zero writes outside `waivers`/`audit`; this is asserted by a dedicated test (`TestWaiverNeverMutatesTargets`).

## 11. Agent Team (`021`)

```sql
CREATE TABLE agent_teams (               -- Workspace scope, matching the existing registry convention
  workspace uuid NOT NULL REFERENCES workspaces,   -- agents (013) and workflow_templates (015) are workspace-scoped
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL, description text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES principals(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, id), UNIQUE(workspace, name)
);

CREATE TABLE agent_team_versions (       -- immutable composition snapshots (PD-AT-2/3)
  workspace uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
  team uuid NOT NULL, version int NOT NULL CHECK(version >= 1),
  members jsonb NOT NULL,   -- snapshot: [{member_kind:'human'|'agent', member_id,
                            --   role, capability, responsibility, authority:{execute,propose,approve...}}]
  digest text NOT NULL,
  created_by uuid NOT NULL REFERENCES principals(id), created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, id), UNIQUE(workspace, team, version),
  FOREIGN KEY(workspace, team) REFERENCES agent_teams(workspace, id)
);
CREATE TRIGGER immutable_atv BEFORE UPDATE OR DELETE ON agent_team_versions
  FOR EACH ROW EXECUTE FUNCTION reject_change();

ALTER TABLE versions ADD COLUMN team_pins jsonb NOT NULL DEFAULT '{}'::jsonb;
```

- **Scope (resolves Review §4.8):** Workspace-level registry, on repository evidence: existing registry tables `agents` (`migrations/013_agents.sql`), `components` (`002_registry.sql`) and `workflow_templates` (`015_workflow_templates.sql`) are all workspace-scoped, and teams are registries of exactly those member kinds. Endpoints are therefore `W/agent-teams/...` in the API contracts — schema and paths now agree.
- **Versioned, snapshotted composition** (PD-AT-2): editing membership creates `version+1`; existing versions are immutable.
- **Pinned at publish** (PD-AT-3/4): publishing a Workflow resolves team references to concrete `agent_team_versions` and pins them into `versions.team_pins` (the same pattern as `versions.agent_pins` in `013`). A Run executes the pinned snapshot; later team edits cannot silently change a published Workflow's composition. Human members are pinned by `principals.id`, agents by `agents.id` + the per-node pinned `agent_versions` (existing mechanism).
- **Authority enforcement (PD-AT-5):** at action time the server computes the intersection of (a) the member's `authority` in the pinned team snapshot, (b) the Workflow configuration for the node/gate, and (c) Workspace policy (`member_grants`). An agent's effective authority never exceeds any of the three (Brief §10).

## 12. Permissions: capability grants (`021`)

```sql
CREATE TABLE member_grants (
  workspace uuid NOT NULL, principal uuid NOT NULL,
  grant_name text NOT NULL,
  granted_by uuid NOT NULL REFERENCES principals(id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, principal, grant_name),
  FOREIGN KEY(workspace, principal) REFERENCES members(workspace, actor)
);
```

Existing `members.role` (owner/editor/viewer/removed, `migrations/004_members.sql`) remains as storage compatibility, but **product capabilities are evaluated from grants** (ADR-011). Seeding on migration: owner → all grants; editor → Workflow Builder + QA Operator bundles; viewer → none. Approval-type grants are **not** seeded from editor (no silent collapse of distinct product roles, Review §F).

### Canonical Capability Registry (Product correction P0-4)

One registry is authoritative for Backend **and** UX/Frontend. Each row: ID, resource, action, scope, default role grants, API enforcement identifier (`grant_name` value checked by `member_grants`), and UX identifier. **The API enforcement identifier and the UX identifier are the same string** — that is the point of the registry. Reconciliation decisions (no semantic merging — distinct actions stay distinct):

| Canonical ID | Resource | Action | Scope | Default grants (Owner, Admin always) | API enforcement | UX identifier |
|---|---|---|---|---|---|---|
| `workspace.members` | Workspace | member management | Workspace | Owner, Admin | `W/members` mutations | same |
| `workspace.grants` | Workspace | grant administration | Workspace | Owner, Admin | `W/members/{actor}/grants` | same |
| `workspace.read` | Workspace | read | Workspace | all roles | all GETs | same |
| `task.manage` | Task/Cycle | create/edit/transition/reopen/archive | Project | Workflow Builder, QA Operator | Task/Cycle endpoints | same (UX used it) |
| `workflow.edit` | Workflow | create/edit | Project | Workflow Builder | existing workflow endpoints | same (UX used it) |
| `workflow.publish` | Workflow | publish | Project | Workflow Builder | existing publish path | same (UX used it) |
| `run.start` / `run.cancel` | Run | start/cancel | Project | Workflow Builder, QA Operator | run endpoints | same (UX used it) |
| `case.edit` | Test Case/Suite | create/edit/submit-review | Project | Workflow Builder, QA Operator | case/suite endpoints | same |
| `case.approve` | Test Case/Suite | review-event `approve` on a concrete version | Project | QA Reviewer | `POST .../versions/{v}/approve` | same (UX used it) |
| `evidence.override` | Evidence policy | override `evidence_incomplete` | Project | QA Reviewer | submission override path | same |
| `activity.assign` / `activity.submit` | Manual Activity | assign / submit | Project | Workflow Builder, QA Operator (assign); assignee + Operator (submit) | activity endpoints | same |
| `failure.propose` | Failure | agent classification proposal | Project | Workflow Builder, QA Operator | agent/server-side path only | `failure.propose` |
| `failure.classify` | Failure | human confirm/reclassify classification | Project | QA Reviewer | `POST P/failures/{f}/classifications` (human kind) | `failure.classify` (UX used it) — **reconciles** backend v1.2 `failure.confirm` |
| `defect.manage` | Defect | create/edit/link | Project | Workflow Builder, QA Operator | defect CRUD/link | same (UX used it) |
| `defect.confirm` | Defect | establish confirmation | Project | QA Reviewer | `POST P/defects/{d}/confirm` | `defect.confirm` |
| `qa.decide` | QA Decision | confirm a Decision (incl. supersession reason) | Project | QA Reviewer | `POST P/qa-decisions` | `qa.decide` (UX used it) — **reconciles** backend v1.2 `decision.confirm` |
| `waiver.request` / `waiver.approve` / `waiver.revoke` | Waiver | request / approve / revoke (revoke: approver-self or Admin/Owner) | Project | request: Operator+; approve: QA Reviewer; revoke: approver-self | waiver endpoints | same |
| `team.manage` | Agent Team | create/edit/approve versions | Workspace | Workflow Builder | `W/agent-teams` endpoints | same |
| `integration.manage` | Integration | configure/refresh | Workspace | (Admin-only by default) | import/refresh/config endpoints | same (UX used it) |
| `report.generate` | QA Report | generate snapshots | Project | QA Reviewer | report endpoints | same |

**Reconciliation notes (P0-4):**
- `decision.confirm` (backend v1.2) and `qa.decide` (UX) are **the same action** — confirming a QA Decision. Canonical: **`qa.decide`**. Not merged with anything else; Defect confirmation stays the separate `defect.confirm`.
- `failure.confirm`/`failure.classify` — UX's `failure.classify` covers both first confirmation and reclassification, which is exactly the human classification action; backend's separate `failure.propose` (agent-only) remains distinct. Canonical: **`failure.classify`** (human confirm/reclassify) + `failure.propose` (agent-only). Not merged with each other.
- **Case approval** is `case.approve` (review-event `approve` on a concrete version) in both; UX label matches.
- **Defect management/confirmation**, **Manual Activity assignment/submission**, **Waiver request/approve/revoke**, **Agent Team management**, and **Workspace grant administration** were already consistent; they are now registered with explicit IDs (including `evidence.override`, previously an ad-hoc `case.approve` reuse — now its own capability, default QA Reviewer+).
- The same canonical IDs are used by `backend-api-contracts.md` (AuthZ lines), this document's matrix, the UX handoff and Frontend dependency lists. Any future ID change updates the registry first, then all consumers.

### Capability matrix (defaults; a Workspace Owner/Admin may grant any capability to any member)

| Capability | Workspace Owner | Workspace Admin | Workflow Builder | QA Operator | QA Reviewer | Stakeholder/Viewer |
|---|---|---|---|---|---|---|
| membership & access management (`workspace.members`, `workspace.grants`, `workspace.principals`) | ✔ | ✔ | — | — | — | — |
| workspace read | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| task management (`task.manage`) | ✔ | ✔ | — | ✔ | — | — |
| workflow create/edit (`workflow.edit`) | ✔ | ✔ | ✔ | — | — | — |
| workflow publish (`workflow.publish`) | ✔ | ✔ | ✔ | — | — | — |
| run execution (`run.start`) | ✔ | ✔ | ✔ | ✔ | — | — |
| run cancellation (`run.cancel`) | ✔ | ✔ | ✔ | ✔ | — | — |
| manual activity assignment (`activity.assign`) | ✔ | ✔ | ✔ | ✔ | — | — |
| manual activity submission (`activity.submit`) | ✔ | ✔ | ✔ | ✔ | — | — |
| Test Case/Suite create/edit (`case.edit`) | ✔ | ✔ | ✔ | ✔ | — | — |
| Test Case/Suite approval (`case.approve`) | ✔ | ✔ | — | — | ✔ | — |
| evidence-incomplete override (`evidence.override`) | ✔ | ✔ | — | — | ✔ | — |
| failure classification proposal (`failure.propose`) | ✔ | ✔ | ✔ | ✔ | — | — |
| failure classification confirmation (`failure.classify`) | ✔ | ✔ | — | — | ✔ | — |
| defect create/edit/link (`defect.manage`) | ✔ | ✔ | ✔ | ✔ | — | — |
| defect confirmation (`defect.confirm`) | ✔ | ✔ | — | — | ✔ | — |
| QA Decision confirmation (`qa.decide`) | ✔ | ✔ | — | — | ✔ | — |
| waiver request (`waiver.request`) | ✔ | ✔ | ✔ | ✔ | — | — |
| waiver approval (`waiver.approve`) | ✔ | ✔ | — | — | ✔ | — |
| waiver revocation (`waiver.revoke`) | ✔ | ✔ | — | — | approver-self | — |
| integration management (`integration.manage`) | ✔ | ✔ | — | — | — | — |
| team manage (`team.manage`) | ✔ | ✔ | ✔ | — | — | — |

Resolution of the v1.0 contradiction (Review §4.4): `defect.manage` default is **QA Operator+ (and Workflow Builder+)**; `defect.confirm` is **QA Reviewer+**; both administrable only by Workspace Owner/Admin. Every capability has exactly one default owner and one administration rule. No generic policy engine (Review §F).

## 13. QA Report snapshots (`021`)

```sql
CREATE TABLE qa_reports (
  workspace uuid NOT NULL, project uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  report_type text NOT NULL, scope jsonb NOT NULL, sections jsonb NOT NULL,
  snapshot jsonb NOT NULL, metrics_version text NOT NULL,
  generated_by uuid NOT NULL REFERENCES principals(id),
  generated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace, project, id)
);
```

Point-in-time immutable snapshots; metrics computed per `backend-final-report.md` §5 with full numerator/denominator/exclusion metadata and N/A on insufficient data. **Effective-at semantics (P1-6):** a snapshot is a time-cut — every stateful input (confirmations, outcomes, waivers) is evaluated **as of `generated_at`**; later changes (e.g. a Defect confirmed, rejected or deferred after generation) affect subsequent reports only, never an existing snapshot. **Metric versioning (P1-9):** `metrics_version` records the formula tag used — `metrics-draft-N` until Product sign-off; a frozen `calc_version` value is set only after the Phase 5 gate passes.

## 14. Audit extension (`017`)

```sql
ALTER TABLE audit ADD COLUMN actor_type text NOT NULL DEFAULT 'human'
  CHECK(actor_type IN ('human','agent','system'));
ALTER TABLE audit ADD COLUMN actor_agent uuid;
ALTER TABLE audit ADD CONSTRAINT audit_actor_agent_fk
  FOREIGN KEY(workspace, actor_agent) REFERENCES agents(workspace, id);
```

Existing rows backfill `'human'` (conservative default; every historical audit actor is a principal). Agent-attributed actions record `actor_type='agent'` + `actor_agent`; system actions (reconcile, sweeps) record `actor_type='system'` with both references NULL — satisfying existing constraints (`audit.actor` stays NOT NULL FK to `principals` for human rows; for agent/system rows the `actor` column records the *initiating* principal where a request context exists, else the API's existing convention of a dedicated system principal is used — documented in `backend-api-contracts.md` §15).

## 15. Backfill and retention summary

- Existing `runs`: `task=NULL` grandfathered; **new** runs require Task. No other historical row is touched.
- `audit.actor_type` backfill `'human'`.
- Existing typed step outputs (`test-suite-v1` from `test-case-creator` steps, `step_outputs` in `014_step_outputs.sql`) are **not** auto-promoted into `test_cases`; promotion is an explicit "propose as draft" action.
- Evidence: no TTL backfill needed — evidence rows are new; only new inserts get the policy-or-infinity artifact expiry.
- Nothing in the product domain is hard-deleted: archive/status only; evidence binary expiry preserves metadata and audit.
