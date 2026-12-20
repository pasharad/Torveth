package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"os"
	"time"

	"go.temporal.io/api/enums/v1"
	"go.temporal.io/sdk/client"
	"go.temporal.io/sdk/log"
	"go.temporal.io/sdk/worker"
	"torveth/internal/fixture"
)

func fixtureCommand(args []string) error {
	cmd := args[0]
	lengths := map[string]int{"worker": 1, "start": 3, "run": 4, "status": 2, "cancel": 2, "approval": 2, "approve": 3, "reject": 3, "result": 2}
	if lengths[cmd] != len(args) {
		return errors.New("fixture: worker | start ID SCENARIO | run ID SCENARIO WORKFLOW.json | status|cancel|approval|result ID | approve|reject ID APPROVAL_ID")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	c, err := client.DialContext(ctx, client.Options{HostPort: "127.0.0.1:7233", Logger: log.NewStructuredLogger(slog.Default())})
	if err != nil {
		return err
	}
	defer c.Close()
	if cmd == "worker" {
		w := worker.New(c, fixture.Queue, worker.Options{})
		w.RegisterWorkflow(fixture.RunV1)
		w.RegisterWorkflow(fixture.RunDAGV1)
		w.RegisterActivity(fixture.CheckV1)
		return w.Run(worker.InterruptCh())
	}
	id := args[1]
	if id == "" {
		return errors.New("missing workflow ID")
	}
	out := json.NewEncoder(os.Stdout)
	out.SetIndent("", "  ")
	switch cmd {
	case "start", "run":
		var entry, in any
		if cmd == "run" {
			f, openErr := os.Open(args[3])
			if openErr != nil {
				return openErr
			}
			defer f.Close()
			entry = fixture.RunDAGV1
			in, err = fixture.PrepareDAG(f, args[2])
		} else {
			entry = fixture.RunV1
			in, err = fixture.Prepare(args[2])
		}
		if err != nil {
			return err
		}
		run, err := c.ExecuteWorkflow(ctx, client.StartWorkflowOptions{ID: id, TaskQueue: fixture.Queue,
			WorkflowIDReusePolicy: enums.WORKFLOW_ID_REUSE_POLICY_REJECT_DUPLICATE, WorkflowExecutionErrorWhenAlreadyStarted: true}, entry, in)
		if err != nil {
			return err
		}
		return out.Encode(map[string]string{"id": id, "run": run.GetRunID()})
	case "cancel":
		return c.CancelWorkflow(ctx, id, "")
	case "approval", "status":
		query := fixture.Query
		if cmd == "status" {
			query = fixture.StatusQuery
		}
		v, err := c.QueryWorkflow(ctx, id, "", query)
		if err != nil {
			return err
		}
		var a json.RawMessage
		if err := v.Get(&a); err != nil {
			return err
		}
		return out.Encode(a)
	case "approve", "reject":
		h, err := c.UpdateWorkflow(ctx, client.UpdateWorkflowOptions{WorkflowID: id, UpdateName: fixture.Update,
			UpdateID: args[2] + "/" + cmd, WaitForStage: client.WorkflowUpdateStageCompleted,
			Args: []any{fixture.Decision{ID: args[2], Action: cmd}}})
		if err != nil {
			return err
		}
		return h.Get(ctx, nil)
	default:
		var report json.RawMessage
		if err := c.GetWorkflow(ctx, id, "").Get(ctx, &report); err != nil {
			return err
		}
		return out.Encode(report)
	}
}
