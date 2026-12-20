//go:build integration

package fixture_test

import (
	"context"
	"os/exec"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"go.temporal.io/api/enums/v1"
	"go.temporal.io/sdk/client"
	"go.temporal.io/sdk/testsuite"
	"go.temporal.io/sdk/worker"
	"torveth/internal/fixture"
)

func TestRestartAtApproval(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Minute)
	defer cancel()
	path, _ := exec.LookPath("temporal")
	server, err := testsuite.StartDevServer(ctx, testsuite.DevServerOptions{ExistingPath: path})
	require.NoError(t, err)
	defer server.Stop()
	c := server.Client()
	worker.SetStickyWorkflowCacheSize(0)
	start := func() worker.Worker {
		w := worker.New(c, fixture.Queue, worker.Options{})
		w.RegisterWorkflow(fixture.RunV1)
		w.RegisterActivity(fixture.CheckV1)
		require.NoError(t, w.Start())
		return w
	}
	w := start()
	defer func() {
		if w != nil {
			w.Stop()
		}
	}()
	in, err := fixture.Prepare("unavailable")
	require.NoError(t, err)
	run, err := c.ExecuteWorkflow(ctx, client.StartWorkflowOptions{ID: "restart", TaskQueue: fixture.Queue}, fixture.RunV1, in)
	require.NoError(t, err)
	query := func() fixture.Approval {
		v, err := c.QueryWorkflow(ctx, run.GetID(), run.GetRunID(), fixture.Query)
		require.NoError(t, err)
		var a fixture.Approval
		require.NoError(t, v.Get(&a))
		return a
	}
	gate := query()
	require.NotEmpty(t, gate.ID)
	w.Stop()
	w = nil
	w = start()
	require.Equal(t, gate, query())
	decide := func(id string) error {
		h, err := c.UpdateWorkflow(ctx, client.UpdateWorkflowOptions{WorkflowID: run.GetID(), RunID: run.GetRunID(), UpdateID: id + "/approve", UpdateName: fixture.Update, WaitForStage: client.WorkflowUpdateStageCompleted, Args: []any{fixture.Decision{ID: id, Action: "approve"}}})
		if err != nil {
			return err
		}
		return h.Get(ctx, nil)
	}
	require.ErrorContains(t, decide("stale"), "stale")
	require.NoError(t, decide(gate.ID))
	require.NoError(t, decide(gate.ID))
	var r fixture.Report
	require.NoError(t, run.Get(ctx, &r))
	require.NotNil(t, r.Evidence)
	require.Equal(t, "FAIL", r.Evidence.Verdict)
	require.Equal(t, 503, r.Evidence.Actual)
	history := c.GetWorkflowHistory(ctx, run.GetID(), run.GetRunID(), false, enums.HISTORY_EVENT_FILTER_TYPE_ALL_EVENT)
	scheduled := 0
	for history.HasNext() {
		event, err := history.Next()
		require.NoError(t, err)
		if event.GetActivityTaskScheduledEventAttributes() != nil {
			scheduled++
		}
	}
	require.Equal(t, 1, scheduled)
}
