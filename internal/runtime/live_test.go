//go:build interop && integration

package runtime

import (
	"context"
	"net"
	"os/exec"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"go.temporal.io/sdk/client"
	"go.temporal.io/sdk/testsuite"
	"go.temporal.io/sdk/worker"
	"go.temporal.io/sdk/workflow"
	"torveth/examples"
	pb "torveth/gen/platform/runtime/v1"
	"torveth/internal/fixture"
)

func TestLiveTemporalTriage(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Minute)
	defer cancel()
	path, _ := exec.LookPath("temporal")
	server, err := testsuite.StartDevServer(ctx, testsuite.DevServerOptions{ExistingPath: path})
	require.NoError(t, err)
	defer server.Stop()
	c := server.Client()
	pythonPort := startTriage(t, ctx)
	_, goPort, err := net.SplitHostPort(goWorker(t))
	require.NoError(t, err)
	for _, tc := range []struct{ name, port string }{{"legacy", pythonPort}, {"eino", goPort}, {"langgraph", pythonPort}} {
		t.Run(tc.name, func(t *testing.T) {
			var route *fixture.Route
			if tc.name != "legacy" {
				selected, err := fixture.ResolveRoute(tc.name)
				require.NoError(t, err)
				route = selected
			}
			checkLiveRoute(t, ctx, c, route, tc.port)
		})
	}
}

func checkLiveRoute(t *testing.T, ctx context.Context, c client.Client, route *fixture.Route, port string) {
	w := worker.New(c, route.Queue(), worker.Options{})
	conn, err := fixture.RegisterRuntime(w, port, route)
	require.NoError(t, err)
	defer conn.Close()
	require.NoError(t, w.Start())
	defer w.Stop()
	in, err := fixture.PrepareDAG(strings.NewReader(examples.APIQA), "unavailable")
	require.NoError(t, err)
	in.Route = route
	run, err := c.ExecuteWorkflow(ctx, client.StartWorkflowOptions{ID: "runtime-demo-" + route.Queue(), TaskQueue: route.Queue()}, fixture.RunDAGV2, in)
	require.NoError(t, err)
	value, err := c.QueryWorkflow(ctx, run.GetID(), run.GetRunID(), fixture.StatusQuery)
	require.NoError(t, err)
	var before, after fixture.DAGReport
	require.NoError(t, value.Get(&before))
	require.Equal(t, "WAITING_APPROVAL", before.State)
	require.Equal(t, route, before.Route)
	gate := before.Nodes["review"].Approval
	update, err := c.UpdateWorkflow(ctx, client.UpdateWorkflowOptions{
		WorkflowID: run.GetID(), RunID: run.GetRunID(), UpdateID: gate.ID, UpdateName: fixture.Update,
		WaitForStage: client.WorkflowUpdateStageCompleted, Args: []any{fixture.Decision{ID: gate.ID, Action: "approve"}},
	})
	require.NoError(t, err)
	require.NoError(t, update.Get(ctx, nil))
	require.NoError(t, run.Get(ctx, &after))
	require.Equal(t, route, after.Route)
	require.Equal(t, "FAIL", after.Nodes["report"].Evidence.Verdict)
	require.Equal(t, "Expected HTTP 200, received 503.", after.Nodes["report"].Summary)
	id := after.Nodes["triage"].ExecutionID
	require.Equal(t, run.GetRunID()+"/triage/1", id)
	result, err := pb.NewRuntimeWorkerClient(conn).GetExecution(ctx, &pb.ExecutionRef{WorkspaceId: "demo", ExecutionId: id})
	require.NoError(t, err)
	require.Equal(t, pb.State_STATE_SUCCEEDED, result.State)
	require.EqualValues(t, 2, result.LastSequence)
	replayer := worker.NewWorkflowReplayer()
	replayer.RegisterWorkflow(fixture.RunDAGV2)
	require.NoError(t, replayer.ReplayWorkflowExecution(ctx, c.WorkflowService(), nil, "default", workflow.Execution{ID: run.GetID(), RunID: run.GetRunID()}))
}
