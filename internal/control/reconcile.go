package control

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/jackc/pgx/v5"
	"go.temporal.io/api/enums/v1"
	"go.temporal.io/api/serviceerror"
	"go.temporal.io/sdk/temporal"
	"log/slog"
	"time"
	"torveth/internal/fixture"
)

// Serialize transitions per run. Never launch from a missing projection.
func (a *API) Reconcile(ctx context.Context, id string) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	return pgx.BeginFunc(ctx, a.Store.Pool, func(tx pgx.Tx) error {
		var p plan
		var state, rid, digest string
		var old json.RawMessage
		err := tx.QueryRow(ctx, `SELECT plan,digest,state,coalesce(temporal_run,''),report FROM runs JOIN projections ON run=id WHERE id=$1 FOR UPDATE OF projections SKIP LOCKED`, id).Scan(&p, &digest, &state, &rid, &old)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if digest != p.hash() {
			return errors.New("plan digest mismatch")
		}
		next := state
		raw := old
		switch state {
		case "PENDING_START":
			rid, err = a.dispatch(ctx, id, p)
			if err != nil {
				return err
			}
			next = "RUNNING"
		case "RUNNING", "WAITING_APPROVAL", "CANCELLING":
			// A start acknowledgement may have been lost before the projection committed.
			if state == "CANCELLING" && rid == "" {
				_, lookupErr := a.Temporal.DescribeWorkflowExecution(ctx, id, "")
				var absent *serviceerror.NotFound
				if errors.As(lookupErr, &absent) {
					next = "CANCELLED"
					break
				}
				if lookupErr != nil {
					return lookupErr
				}
			}
			desc, err := a.Temporal.DescribeWorkflowExecution(ctx, id, rid)
			if err != nil {
				return err
			}
			switch desc.WorkflowExecutionInfo.Status {
			case enums.WORKFLOW_EXECUTION_STATUS_RUNNING:
				if state == "CANCELLING" {
					if err = a.Temporal.CancelWorkflow(ctx, id, rid); err != nil {
						return err
					}
					break
				}
				result, err := a.Temporal.QueryWorkflow(ctx, id, rid, fixture.StatusQuery)
				if err != nil {
					return err
				}
				var report fixture.DAGReport
				if err = result.Get(&report); err != nil {
					return err
				}
				// The workflow can close between Describe and Query. Only a
				// confirmed terminal status can settle the projection.
				if report.State != "RUNNING" && report.State != "WAITING_APPROVAL" {
					return nil
				}
				next = report.State
				raw, err = json.Marshal(report)
				if err != nil {
					return err
				}
			case enums.WORKFLOW_EXECUTION_STATUS_COMPLETED:
				var report fixture.DAGReport
				if err = a.Temporal.GetWorkflow(ctx, id, rid).Get(ctx, &report); err != nil {
					return err
				}
				next = "COMPLETED"
				raw, err = json.Marshal(report)
				if err != nil {
					return err
				}
			case enums.WORKFLOW_EXECUTION_STATUS_CANCELED:
				next = "CANCELLED"
				raw = nil
			case enums.WORKFLOW_EXECUTION_STATUS_FAILED:
				failure := a.Temporal.GetWorkflow(ctx, id, rid).Get(ctx, nil)
				var workflowErr *temporal.WorkflowExecutionError
				if !errors.As(failure, &workflowErr) {
					return failure
				}
				next = failedState(failure)
				raw = nil
				// Keep the per-node report when the closed workflow can still
				// answer the status query, so failed nodes show their reason.
				if result, qerr := a.Temporal.QueryWorkflow(ctx, id, rid, fixture.StatusQuery); qerr == nil {
					var report fixture.DAGReport
					if result.Get(&report) == nil && report.State == "FAILED" {
						if b, merr := json.Marshal(report); merr == nil {
							raw = b
						}
					}
				}
			default:
				next = "FAILED"
				raw = nil
			}
		default:
			return nil
		}
		_, err = tx.Exec(ctx, `INSERT INTO run_events(run,state,report) SELECT run,$2,$3 FROM projections WHERE run=$1 AND (state<>$2 OR report IS DISTINCT FROM $3::jsonb)`, id, next, raw)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `UPDATE projections SET state=$2,temporal_run=$3,report=$4,updated_at=now() WHERE run=$1`, id, next, rid, raw)
		return err
	})
}

func failedState(err error) string {
	var app *temporal.ApplicationError
	if errors.As(err, &app) && app.Type() == "OUTCOME_UNKNOWN" {
		return "OUTCOME_UNKNOWN"
	}
	return "FAILED"
}

func (a *API) Monitor(ctx context.Context) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	var nextSweep time.Time
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		if time.Now().After(nextSweep) {
			if _, err := a.Store.Exec(ctx, `DELETE FROM artifact_objects o USING artifacts a WHERE a.id=o.artifact AND a.expires_at<=now()`); err != nil {
				slog.Warn("artifact cleanup deferred")
			}
			if _, err := a.Store.Exec(ctx, `DELETE FROM step_output_parts p USING step_outputs o WHERE p.workspace=o.workspace AND p.run=o.run AND p.node=o.node AND o.expires_at<=now()`); err != nil {
				slog.Warn("step output cleanup deferred")
			}
			nextSweep = time.Now().Add(time.Hour)
		}
		if err := a.Store.expireJobs(ctx); err != nil {
			slog.Warn("runner reconciliation deferred")
		}
		rows, err := a.Store.Query(ctx, `SELECT run::text FROM projections WHERE state IN ('PENDING_START','RUNNING','WAITING_APPROVAL','CANCELLING') ORDER BY updated_at LIMIT 100`)
		if err != nil {
			slog.Warn("projection scan failed")
			continue
		}
		ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			continue
		}
		for _, id := range ids {
			if ctx.Err() != nil {
				return
			}
			if err = a.Reconcile(ctx, id); err != nil {
				slog.Warn("reconciliation deferred", "run", id)
				_, _ = a.Store.Exec(ctx, `UPDATE projections SET updated_at=now() WHERE run=$1`, id)
			}
		}
	}
}
