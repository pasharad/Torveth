package control

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"go.temporal.io/sdk/activity"
	"go.temporal.io/sdk/temporal"
	"torveth/internal/fixture"
)

// Check admits one job per logical HTTP node. A retry attaches to the existing
// job. Once handed to a runner it must never be reassigned after a disconnect.
func (d Dispatcher) Check(ctx context.Context, in fixture.JobInput) (fixture.Evidence, error) {
	var zero fixture.Evidence
	deny := temporal.NewNonRetryableApplicationError("execution binding unavailable", "PermissionDenied", nil)
	info := activity.GetInfo(ctx)
	if in.Run != info.WorkflowExecution.ID || !validID(in.Run) || in.Timeout < 1 || in.Timeout > 30 {
		return zero, deny
	}
	var id string
	err := pgx.BeginFunc(ctx, d.Store.Pool, func(tx pgx.Tx) error {
		var p plan
		err := tx.QueryRow(ctx, `SELECT r.plan FROM runs r JOIN projections x ON x.run=r.id
   JOIN versions v ON (v.workspace,v.project,v.id)=(r.workspace,r.project,r.version)
   JOIN trust t ON t.workspace=r.workspace AND t.component=v.component
   WHERE r.id=$1 AND r.digest=$2 AND x.temporal_run=$3 AND t.approved
   AND x.state IN ('RUNNING','WAITING_APPROVAL') FOR SHARE OF x,t`, in.Run, in.Plan, info.WorkflowExecution.RunID).Scan(&p)
		if err != nil {
			return err
		}
		e := p.Execution
		if e == nil || p.hash() != in.Plan || !p.validTarget() || in.Test != (fixture.TestCase{Target: e.Target, Path: e.Path, Method: "GET", Expected: 200}) {
			return deny
		}
		found := false
		for _, n := range p.Graph.Nodes {
			if n.ID == in.Node && n.Component == "http@1.0.0" {
				found = true
			}
		}
		if !found {
			return deny
		}
		_, err = tx.Exec(ctx, `INSERT INTO jobs(workspace,project,run,node,environment,adapter,expires_at)
   SELECT e.workspace,$2,$3,$4,e.id,$6,now()+make_interval(secs => $7)
   FROM environments e JOIN qa_targets t USING(workspace,target)
   WHERE e.workspace=$1 AND e.id=$5 AND e.enabled AND t.binding=$8 AND t.mode=$9 AND $6=ANY(t.adapters)
   ON CONFLICT(run,node) DO NOTHING`, p.Workspace, p.Project, in.Run, in.Node, e.Environment, e.Adapter, in.Timeout, e.Binding, e.Mode)
		if err != nil {
			return err
		}
		return tx.QueryRow(ctx, `SELECT id::text FROM jobs WHERE run=$1 AND node=$2`, in.Run, in.Node).Scan(&id)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return zero, deny
	}
	if err != nil {
		return zero, err
	}
	tick := time.NewTicker(250 * time.Millisecond)
	defer tick.Stop()
	for {
		var state string
		var result *fixture.Evidence
		if err = d.Store.QueryRow(ctx, `SELECT state,result FROM jobs WHERE id=$1`, id).Scan(&state, &result); err != nil {
			return zero, err
		}
		switch state {
		case "COMPLETED":
			if result == nil {
				return zero, deny
			}
			return *result, nil
		case "QUEUED", "RUNNING":
		default:
			return zero, temporal.NewNonRetryableApplicationError(fmt.Sprintf("runner job %s", state), state, nil)
		}
		select {
		case <-ctx.Done():
			return zero, ctx.Err()
		case <-tick.C:
		}
	}
}

// Reconcile terminal runs, revoked bindings and lost workers independently of
// the activity process. No runner acknowledgement means the effect is uncertain.
func (s *Store) expireJobs(ctx context.Context) error {
	_, err := s.Exec(ctx, `UPDATE jobs j SET updated_at=now(),
  state=CASE WHEN j.state='RUNNING' THEN 'OUTCOME_UNKNOWN' WHEN x.state IN ('CANCELLING','CANCELLED') THEN 'CANCELLED' ELSE 'FAILED' END,
  error=CASE WHEN j.state='RUNNING' THEN 'runner outcome unconfirmed' ELSE 'job expired or withdrawn' END
  FROM projections x WHERE j.run=x.run AND j.state IN ('QUEUED','RUNNING') AND (
   j.expires_at<=now() OR x.state NOT IN ('RUNNING','WAITING_APPROVAL') OR
   NOT EXISTS(SELECT 1 FROM environments e WHERE e.workspace=j.workspace AND e.id=j.environment AND e.enabled) OR
   (j.state='RUNNING' AND NOT EXISTS(SELECT 1 FROM runners r WHERE r.workspace=j.workspace AND r.id=j.runner AND r.enabled AND r.last_seen>now()-interval '15 seconds'))
  )`)
	return err
}
