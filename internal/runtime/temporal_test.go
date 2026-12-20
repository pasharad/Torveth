//go:build interop

package runtime

import (
	"context"
	"net"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"go.temporal.io/sdk/activity"
	"go.temporal.io/sdk/testsuite"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/status"
	"torveth/examples"
	pb "torveth/gen/platform/runtime/v1"
	"torveth/internal/fixture"
)

// Simulate a lost response after Python has committed the execution.
type loseReply struct {
	pb.RuntimeWorkerClient
	dispatches, lookups int
}

func (c *loseReply) Execute(ctx context.Context, r *pb.ExecuteRequest, opts ...grpc.CallOption) (*pb.Execution, error) {
	c.dispatches++
	result, err := c.RuntimeWorkerClient.Execute(ctx, r, opts...)
	if err == nil && c.dispatches == 1 {
		return nil, status.Error(codes.Unavailable, "lost response")
	}
	return result, err
}

func (c *loseReply) GetExecution(ctx context.Context, r *pb.ExecutionRef, opts ...grpc.CallOption) (*pb.Execution, error) {
	c.lookups++
	return c.RuntimeWorkerClient.GetExecution(ctx, r, opts...)
}

func startTriage(t *testing.T, ctx context.Context) string {
	t.Helper()
	address, _ := pythonWorker(t, ctx, "--database", filepath.Join(t.TempDir(), "triage.sqlite"))
	_, port, err := net.SplitHostPort(address)
	require.NoError(t, err)
	return port
}

func TestTemporalTriage(t *testing.T) {
	for _, tc := range []struct{ scenario, action, summary, verdict string }{
		{"healthy", "approve", "Expected HTTP 200, received 200.", "PASS"},
		{"unavailable", "approve", "Expected HTTP 200, received 503.", "FAIL"},
		{"unavailable", "reject", "", ""},
	} {
		t.Run(tc.scenario+"/"+tc.action, func(t *testing.T) {
			port := startTriage(t, t.Context())
			conn, err := grpc.NewClient("127.0.0.1:"+port, grpc.WithTransportCredentials(insecure.NewCredentials()))
			require.NoError(t, err)
			defer conn.Close()
			client := &loseReply{RuntimeWorkerClient: pb.NewRuntimeWorkerClient(conn)}
			gateway := fixture.Gateway{Client: client}
			var suite testsuite.WorkflowTestSuite
			env := suite.NewTestWorkflowEnvironment()
			env.RegisterActivity(fixture.CheckV1)
			env.RegisterActivityWithOptions(gateway.Triage, activity.RegisterOptions{Name: fixture.TriageActivity})
			env.RegisterDelayedCallback(func() {
				value, err := env.QueryWorkflow(fixture.StatusQuery)
				require.NoError(t, err)
				var r fixture.DAGReport
				require.NoError(t, value.Get(&r))
				gate := r.Nodes["review"].Approval
				env.UpdateWorkflow(fixture.Update, gate.ID, &testsuite.TestUpdateCallback{
					OnAccept: func() {}, OnReject: func(err error) { t.Error(err) }, OnComplete: func(_ any, err error) { require.NoError(t, err) },
				}, fixture.Decision{ID: gate.ID, Action: tc.action})
			}, time.Second)
			in, err := fixture.PrepareDAG(strings.NewReader(examples.APIQA), tc.scenario)
			require.NoError(t, err)
			env.ExecuteWorkflow(fixture.RunDAGV2, in)
			var out fixture.DAGReport
			require.NoError(t, env.GetWorkflowResult(&out))
			if tc.action == "reject" {
				require.Zero(t, client.dispatches)
				require.Equal(t, "SKIPPED", out.Nodes["triage"].State)
				return
			}
			require.Equal(t, 1, client.dispatches)
			require.Equal(t, 1, client.lookups)
			require.Equal(t, tc.summary, out.Nodes["report"].Summary)
			require.Equal(t, tc.verdict, out.Nodes["report"].Evidence.Verdict)
			require.True(t, strings.HasSuffix(out.Nodes["triage"].ExecutionID, "/triage/1"))
		})
	}
}
