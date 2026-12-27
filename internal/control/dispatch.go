package control

import (
	"context"
	"errors"
	"go.temporal.io/api/enums/v1"
	"go.temporal.io/api/serviceerror"
	"go.temporal.io/sdk/client"
	"torveth/internal/fixture"
)

func (a *API) dispatch(ctx context.Context, id string, p plan) (string, error) {
	workflowFn := fixture.RunDAGV4
	if p.Interpreter == "RunDAGV3" {
		// Runs accepted before the typed-steps milestone keep their interpreter.
		workflowFn = fixture.RunDAGV3
	}
	run, err := a.Temporal.ExecuteWorkflow(ctx, client.StartWorkflowOptions{
		ID: id, TaskQueue: fixture.ControlQueue, WorkflowIDReusePolicy: enums.WORKFLOW_ID_REUSE_POLICY_REJECT_DUPLICATE,
		WorkflowExecutionErrorWhenAlreadyStarted: true,
	}, workflowFn, p.input(id))
	var exists *serviceerror.WorkflowExecutionAlreadyStarted
	if errors.As(err, &exists) && exists.RunId != "" {
		return exists.RunId, nil
	}
	if err != nil {
		return "", err
	}
	return run.GetRunID(), nil
}
