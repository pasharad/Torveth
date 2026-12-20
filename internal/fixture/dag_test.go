package fixture_test

import (
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/mock"
	"github.com/stretchr/testify/require"
	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/testsuite"
	"torveth/examples"
	"torveth/internal/fixture"
	"torveth/internal/graph"
)

func dagInput(t *testing.T) fixture.DAGInput {
	t.Helper()
	in, err := fixture.PrepareDAG(strings.NewReader(examples.APIQA), "unavailable")
	require.NoError(t, err)
	return in
}

func status(t *testing.T, env *testsuite.TestWorkflowEnvironment) fixture.DAGReport {
	t.Helper()
	v, err := env.QueryWorkflow(fixture.StatusQuery)
	require.NoError(t, err)
	var r fixture.DAGReport
	require.NoError(t, v.Get(&r))
	return r
}

func decide(t *testing.T, env *testsuite.TestWorkflowEnvironment, gate *fixture.Approval, action string) {
	t.Helper()
	require.NotNil(t, gate)
	env.UpdateWorkflow(fixture.Update, gate.ID+"/"+action, &testsuite.TestUpdateCallback{
		OnAccept: func() {}, OnReject: func(err error) { t.Errorf("rejected update: %v", err) },
		OnComplete: func(_ any, err error) { require.NoError(t, err) },
	}, fixture.Decision{ID: gate.ID, Action: action})
}

func TestIndependentApprovals(t *testing.T) {
	in := dagInput(t)
	in.Graph.Nodes = append(in.Graph.Nodes,
		graph.Node{ID: "other", Component: "approval@1.0.0"},
		graph.Node{ID: "suite", Component: "generate@1.0.0"},
		graph.Node{ID: "second", Component: "http@1.0.0"})
	in.Graph.Edges = append(in.Graph.Edges,
		graph.Edge{From: "plan", Output: "plan", To: "other", Input: "plan"},
		graph.Edge{From: "other", Output: "approved", To: "suite", Input: "plan"},
		graph.Edge{From: "suite", Output: "tests", To: "second", Input: "tests"})
	var suite testsuite.WorkflowTestSuite
	env := suite.NewTestWorkflowEnvironment()
	env.RegisterActivity(fixture.CheckV1)
	env.RegisterDelayedCallback(func() {
		r := status(t, env)
		require.Equal(t, "WAITING_APPROVAL", r.State)
		require.NotEqual(t, r.Nodes["review"].Approval.ID, r.Nodes["other"].Approval.ID)
		decide(t, env, r.Nodes["review"].Approval, "approve")
	}, time.Second)
	env.RegisterDelayedCallback(func() {
		r := status(t, env)
		require.Equal(t, "SUCCEEDED", r.Nodes["report"].State)
		require.Equal(t, "FAIL", r.Nodes["report"].Evidence.Verdict)
		require.Equal(t, "WAITING_APPROVAL", r.State)
		require.Equal(t, "PENDING", r.Nodes["second"].State)
		decide(t, env, r.Nodes["other"].Approval, "reject")
	}, time.Minute)
	env.ExecuteWorkflow(fixture.RunDAGV1, in)
	var r fixture.DAGReport
	require.NoError(t, env.GetWorkflowResult(&r))
	require.Equal(t, "COMPLETED", r.State)
	require.Equal(t, "SKIPPED", r.Nodes["second"].State)
	require.Nil(t, r.Nodes["second"].Evidence)
}

func TestConcurrentChecks(t *testing.T) {
	in := dagInput(t)
	in.Graph.Nodes = append(in.Graph.Nodes, graph.Node{ID: "parallel", Component: "http@1.0.0"})
	in.Graph.Edges = append(in.Graph.Edges, graph.Edge{From: "generate", Output: "tests", To: "parallel", Input: "tests"})
	var suite testsuite.WorkflowTestSuite
	env := suite.NewTestWorkflowEnvironment()
	env.RegisterActivity(fixture.CheckV1)
	env.OnActivity(fixture.CheckV1, mock.Anything, mock.Anything).After(2 * time.Second).Return(fixture.CheckV1)
	env.RegisterDelayedCallback(func() { decide(t, env, status(t, env).Nodes["review"].Approval, "approve") }, time.Second)
	observed := false
	env.RegisterDelayedCallback(func() {
		r := status(t, env)
		require.Equal(t, "RUNNING", r.Nodes["parallel"].State)
		require.Equal(t, "RUNNING", r.Nodes["execute"].State)
		require.Equal(t, "PENDING", r.Nodes["report"].State)
		observed = true
	}, 2*time.Second)
	env.ExecuteWorkflow(fixture.RunDAGV1, in)
	require.NoError(t, env.GetWorkflowError())
	require.True(t, observed)
	env.AssertActivityNumberOfCalls(t, "CheckV1", 2)
}

func TestDAGCancellation(t *testing.T) {
	var suite testsuite.WorkflowTestSuite
	env := suite.NewTestWorkflowEnvironment()
	env.RegisterDelayedCallback(env.CancelWorkflow, time.Second)
	env.ExecuteWorkflow(fixture.RunDAGV1, dagInput(t))
	require.True(t, temporal.IsCanceledError(env.GetWorkflowError()))
	r := status(t, env)
	require.Equal(t, "CANCELLED", r.Nodes["review"].State)
	require.Equal(t, "BLOCKED", r.Nodes["execute"].State)
}

func TestInvalidActivityResultBlocksReporting(t *testing.T) {
	var suite testsuite.WorkflowTestSuite
	env := suite.NewTestWorkflowEnvironment()
	env.RegisterActivity(fixture.CheckV1)
	env.OnActivity(fixture.CheckV1, mock.Anything, mock.Anything).Return(fixture.Evidence{Actual: 503, Verdict: "PASS", BodyDigest: "invalid"}, nil)
	env.RegisterDelayedCallback(func() { decide(t, env, status(t, env).Nodes["review"].Approval, "approve") }, time.Second)
	env.ExecuteWorkflow(fixture.RunDAGV1, dagInput(t))
	var appErr *temporal.ApplicationError
	require.ErrorAs(t, env.GetWorkflowError(), &appErr)
	require.Equal(t, "InvalidOutput", appErr.Type())
	r := status(t, env)
	require.Equal(t, "FAILED", r.Nodes["execute"].State)
	require.Equal(t, "BLOCKED", r.Nodes["report"].State)
}
