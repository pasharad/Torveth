package fixture_test

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"go.temporal.io/sdk/activity"
	"go.temporal.io/sdk/client"
	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/testsuite"
	"torveth/examples"
	"torveth/internal/fixture"
	"torveth/internal/steps"
)

const v4RunID = "run-v4-1"

type persistRecorder struct {
	mu      sync.Mutex
	outputs map[string]fixture.StepPersistInput
	err     error
}

func (p *persistRecorder) persist(_ context.Context, in fixture.StepPersistInput) (fixture.StepPersistResult, error) {
	if err := steps.Validate(in.Schema, in.Output); err != nil {
		return fixture.StepPersistResult{}, err
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.outputs == nil {
		p.outputs = make(map[string]fixture.StepPersistInput)
	}
	if prev, ok := p.outputs[in.Node]; ok {
		// Idempotent replay must see identical bytes.
		if string(prev.Output) != string(in.Output) || prev.Schema != in.Schema {
			return fixture.StepPersistResult{}, fmt.Errorf("conflicting replay for %s", in.Node)
		}
	}
	p.outputs[in.Node] = in
	return fixture.StepPersistResult{Digest: fmt.Sprintf("sha256:%x", sha256.Sum256(in.Output))}, nil
}

func (p *persistRecorder) get(node string) fixture.StepPersistInput {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.outputs[node]
}

func v4Env(t *testing.T, rec *persistRecorder) *testsuite.TestWorkflowEnvironment {
	t.Helper()
	var suite testsuite.WorkflowTestSuite
	env := suite.NewTestWorkflowEnvironment()
	env.SetStartWorkflowOptions(client.StartWorkflowOptions{ID: v4RunID, TaskQueue: fixture.ControlQueue})
	env.RegisterActivity(fixture.CheckV1)
	env.RegisterActivityWithOptions(rec.persist, activity.RegisterOptions{Name: fixture.StepPersistActivity})
	return env
}

func registerTriage(env *testsuite.TestWorkflowEnvironment) {
	env.RegisterActivityWithOptions(func(context.Context, fixture.TriageInput) (string, error) {
		return "triage summary", nil
	}, activity.RegisterOptions{Name: fixture.RegistryActivity})
}

func registerIntel(env *testsuite.TestWorkflowEnvironment, fn func(fixture.IntelligenceInput) (fixture.IntelligenceResult, error)) {
	env.RegisterActivityWithOptions(func(_ context.Context, in fixture.IntelligenceInput) (fixture.IntelligenceResult, error) {
		return fn(in)
	}, activity.RegisterOptions{Name: fixture.IntelligenceActivity})
}

func v4Decide(t *testing.T, env *testsuite.TestWorkflowEnvironment, gate *fixture.Approval, action string) {
	t.Helper()
	require.NotNil(t, gate)
	env.UpdateWorkflow(fixture.Update, gate.ID+"/"+action, &testsuite.TestUpdateCallback{
		OnAccept: func() {}, OnReject: func(err error) { t.Errorf("rejected update: %v", err) },
		OnComplete: func(_ any, err error) { require.NoError(t, err) },
	}, fixture.Decision{ID: gate.ID, Action: action, Actor: "owner", Digest: gate.OutputDigest})
}

func v4Input(t *testing.T, spec *fixture.SpecInput) fixture.DAGInput {
	t.Helper()
	in, err := fixture.PrepareDAG(strings.NewReader(examples.APIQA), "healthy")
	require.NoError(t, err)
	in.Binding = &fixture.Binding{Run: v4RunID, Plan: "plan-1"}
	in.Spec = spec
	return in
}

func TestRunDAGV4TypedFlow(t *testing.T) {
	rec := &persistRecorder{}
	env := v4Env(t, rec)
	registerTriage(env)
	env.RegisterDelayedCallback(func() {
		r := status(t, env)
		require.Equal(t, "WAITING_APPROVAL", r.State)
		require.Equal(t, "SUCCEEDED", r.Nodes["spec"].State)
		require.Equal(t, "SUCCEEDED", r.Nodes["plan"].State)
		// The gate is bound to the exact plan output the reviewer saw.
		gate := r.Nodes["review"].Approval
		require.Equal(t, fmt.Sprintf("sha256:%x", sha256.Sum256(rec.get("plan").Output)), gate.OutputDigest)
		v4Decide(t, env, gate, "approve")
	}, time.Second)
	spec := &fixture.SpecInput{Kind: "requirements", Text: "- users can list orders\n- POST /orders creates an order\n- GET /orders returns orders"}
	env.ExecuteWorkflow(fixture.RunDAGV4, v4Input(t, spec))
	var r fixture.DAGReport
	require.NoError(t, env.GetWorkflowResult(&r))
	require.Equal(t, "COMPLETED", r.State)
	for _, id := range []string{"spec", "knowledge", "plan", "review", "generate", "execute", "triage", "report"} {
		require.Equal(t, "SUCCEEDED", r.Nodes[id].State, id)
		started, err := time.Parse(time.RFC3339Nano, r.Nodes[id].StartedAt)
		require.NoError(t, err, id)
		finished, err := time.Parse(time.RFC3339Nano, r.Nodes[id].FinishedAt)
		require.NoError(t, err, id)
		require.False(t, finished.Before(started), id)
	}
	// Every step produced schema-valid output.
	for _, id := range []string{"spec", "knowledge", "plan", "review", "generate", "execute", "triage", "report"} {
		require.NotEmpty(t, rec.get(id).Output, id)
	}
	// Non-GET operations from the spec are never executed in M3.
	var execOut fixture.ExecutionOutput
	require.NoError(t, json.Unmarshal(rec.get("execute").Output, &execOut))
	require.Equal(t, fixture.VerdictPass, execOut.Verdict)
	require.Equal(t, 1, execOut.Summary.Passed)
	require.Equal(t, 0, execOut.Summary.Failed)
	require.GreaterOrEqual(t, execOut.Summary.NotExecuted, 1)
	for _, c := range execOut.Cases {
		if c.Method != "GET" || c.Path != "/health" {
			require.Equal(t, fixture.StatusNotExecuted, c.Status, "%s %s", c.Method, c.Path)
		}
	}
	// Approved plan carries the resolved decision and the plan digest.
	var approved fixture.ApprovedPlanOutput
	require.NoError(t, json.Unmarshal(rec.get("review").Output, &approved))
	require.Equal(t, "approve", approved.Decision)
	require.NotEmpty(t, approved.PlanDigest)
	// Report counts match execution and cite both inputs.
	var rep fixture.ReportOutput
	require.NoError(t, json.Unmarshal(rec.get("report").Output, &rep))
	require.Equal(t, fixture.VerdictPass, rep.Verdict)
	require.Equal(t, execOut.Summary, rep.Counts)
	require.NotEmpty(t, rep.Sources)
}

func TestRunDAGV4ApprovalRequiresOutputDigest(t *testing.T) {
	rec := &persistRecorder{}
	env := v4Env(t, rec)
	registerTriage(env)
	var gate *fixture.Approval
	rejected := 0
	env.RegisterDelayedCallback(func() {
		r := status(t, env)
		gate = r.Nodes["review"].Approval
		require.NotNil(t, gate)
		require.NotEmpty(t, gate.OutputDigest)
		bad := []fixture.Decision{
			{ID: gate.ID, Action: "approve", Actor: "owner"},
			{ID: gate.ID, Action: "approve", Actor: "owner", Digest: "sha256:" + strings.Repeat("0", 64)},
			{ID: gate.ID, Action: "reject", Actor: "owner", Digest: "sha256:" + strings.Repeat("0", 64)},
		}
		for i, d := range bad {
			env.UpdateWorkflow(fixture.Update, fmt.Sprintf("%s/bad/%d", gate.ID, i), &testsuite.TestUpdateCallback{
				OnAccept: func() { t.Errorf("decision %d without the matching digest was accepted", i) },
				OnReject: func(error) { rejected++ },
			}, d)
		}
	}, time.Second)
	env.RegisterDelayedCallback(func() {
		require.Equal(t, 3, rejected)
		// The gate is still pending and accepts the decision with the digest.
		require.Empty(t, status(t, env).Nodes["review"].Approval.Decision)
		v4Decide(t, env, gate, "approve")
	}, 2*time.Second)
	env.ExecuteWorkflow(fixture.RunDAGV4, v4Input(t, nil))
	var r fixture.DAGReport
	require.NoError(t, env.GetWorkflowResult(&r))
	require.Equal(t, "COMPLETED", r.State)
	require.Equal(t, "SUCCEEDED", r.Nodes["review"].State)
	require.Equal(t, "approve", r.Nodes["review"].Approval.Decision)
}

func TestRunDAGV4RejectSkipsDependents(t *testing.T) {
	rec := &persistRecorder{}
	env := v4Env(t, rec)
	env.RegisterDelayedCallback(func() {
		v4Decide(t, env, status(t, env).Nodes["review"].Approval, "reject")
	}, time.Second)
	env.ExecuteWorkflow(fixture.RunDAGV4, v4Input(t, nil))
	var r fixture.DAGReport
	require.NoError(t, env.GetWorkflowResult(&r))
	require.Equal(t, "COMPLETED", r.State)
	require.Equal(t, "SKIPPED", r.Nodes["review"].State)
	require.Equal(t, "SKIPPED", r.Nodes["generate"].State)
	require.Equal(t, "SKIPPED", r.Nodes["execute"].State)
	require.Equal(t, "SKIPPED", r.Nodes["triage"].State)
	require.Equal(t, "SKIPPED", r.Nodes["report"].State)
	require.Empty(t, rec.get("execute").Output)
	var approved fixture.ApprovedPlanOutput
	require.NoError(t, json.Unmarshal(rec.get("review").Output, &approved))
	require.Equal(t, "reject", approved.Decision)
}

func TestRunDAGV4ConditionSelectsBranch(t *testing.T) {
	rec := &persistRecorder{}
	env := v4Env(t, rec)
	registerTriage(env)
	// unavailable fixture returns 503 against expected 200, so the fail branch is selected.
	in, err := fixture.PrepareDAG(strings.NewReader(examples.Conditional), "unavailable")
	require.NoError(t, err)
	in.Binding = &fixture.Binding{Run: v4RunID, Plan: "plan-1"}
	env.RegisterDelayedCallback(func() {
		v4Decide(t, env, status(t, env).Nodes["review"].Approval, "approve")
	}, time.Second)
	env.ExecuteWorkflow(fixture.RunDAGV4, in)
	var r fixture.DAGReport
	require.NoError(t, env.GetWorkflowResult(&r))
	require.Equal(t, "COMPLETED", r.State)
	require.Equal(t, "SUCCEEDED", r.Nodes["verdict"].State)
	require.Equal(t, "SKIPPED", r.Nodes["passed"].State)
	require.Equal(t, "SUCCEEDED", r.Nodes["failed"].State)
	require.Equal(t, "SUCCEEDED", r.Nodes["combine"].State)
	require.Equal(t, "SUCCEEDED", r.Nodes["report"].State)
	var execOut fixture.ExecutionOutput
	require.NoError(t, json.Unmarshal(rec.get("verdict").Output, &execOut))
	require.Equal(t, fixture.VerdictFail, execOut.Verdict)
	require.Equal(t, fixture.StatusFailed, execOut.Cases[0].Status)
	var combined fixture.AnalysisOutput
	require.NoError(t, json.Unmarshal(rec.get("combine").Output, &combined))
	require.Equal(t, "triage summary", combined.Summary)
}

func TestRunDAGV4IntelOutputValidated(t *testing.T) {
	rec := &persistRecorder{}
	env := v4Env(t, rec)
	in := v4Input(t, nil)
	in.Intelligence = &fixture.IntelligenceRef{Profile: "p", Provider: "offline", Model: "m"}
	validPlan := `{"schema_version":1,"title":"Plan","summary":"One case.","cases":[{"id":"c1","title":"Health","method":"GET","path":"/health","expected_status":200,"priority":"high"}],"risks":[],"citations":[]}`
	registerIntel(env, func(input fixture.IntelligenceInput) (fixture.IntelligenceResult, error) {
		if input.Schema == "" {
			return fixture.IntelligenceResult{}, fmt.Errorf("missing schema for %s", input.Node)
		}
		if input.Binding == nil || input.Binding.Run != v4RunID {
			return fixture.IntelligenceResult{}, fmt.Errorf("missing binding for %s", input.Node)
		}
		out := validPlan
		switch input.Schema {
		case "spec-v1":
			out = `{"schema_version":1,"kind":"fixture","title":"Spec","summary":"Fixture spec.","digest":"sha256:` + strings.Repeat("a", 64) + `","requirements":[],"operations":[{"method":"GET","path":"/health"}]}`
		case "context-v1":
			out = `{"schema_version":1,"query":"q","citations":[]}`
		case "test-suite-v1":
			out = `{"schema_version":1,"summary":"Suite.","cases":[{"id":"tc-1","title":"Health","method":"GET","path":"/health","expected_status":200,"steps":["Send GET /health","Expect HTTP 200"],"priority":"high"}]}`
		case "analysis-v1":
			out = `{"schema_version":1,"verdict":"PASS","summary":"Healthy.","causes":[],"citations":[]}`
		case "report-v1":
			out = `{"schema_version":1,"title":"Report","summary":"Passed.","verdict":"PASS","counts":{"passed":1,"failed":0,"not_executed":0},"findings":[],"sources":[]}`
		}
		return fixture.IntelligenceResult{Agent: "builtin", Digest: "sha256:" + strings.Repeat("b", 64), Provider: "offline", Model: "m", Summary: "model output", Output: json.RawMessage(out)}, nil
	})
	env.RegisterDelayedCallback(func() {
		v4Decide(t, env, status(t, env).Nodes["review"].Approval, "approve")
	}, time.Second)
	env.ExecuteWorkflow(fixture.RunDAGV4, in)
	var r fixture.DAGReport
	require.NoError(t, env.GetWorkflowResult(&r))
	require.Equal(t, "COMPLETED", r.State)
	require.Equal(t, "SUCCEEDED", r.Nodes["plan"].State)
	require.NotNil(t, r.Nodes["plan"].Intelligence)
	require.Equal(t, "SUCCEEDED", r.Nodes["report"].State)
}

func TestRunDAGV4IntelInvalidOutputFailsNode(t *testing.T) {
	rec := &persistRecorder{}
	env := v4Env(t, rec)
	in := v4Input(t, nil)
	in.Intelligence = &fixture.IntelligenceRef{Profile: "p", Provider: "offline", Model: "m"}
	registerIntel(env, func(fixture.IntelligenceInput) (fixture.IntelligenceResult, error) {
		return fixture.IntelligenceResult{
			Agent: "builtin", Digest: "sha256:" + strings.Repeat("b", 64), Provider: "offline", Model: "m", Summary: "bad",
			Output: json.RawMessage(`{"schema_version":1}`),
		}, nil
	})
	env.ExecuteWorkflow(fixture.RunDAGV4, in)
	var appErr *temporal.ApplicationError
	require.ErrorAs(t, env.GetWorkflowError(), &appErr)
	require.Equal(t, "InvalidOutput", appErr.Type())
	r := status(t, env)
	require.Equal(t, "FAILED", r.Nodes["knowledge"].State)
	require.Equal(t, "BLOCKED", r.Nodes["plan"].State)
}

func TestRunDAGV4RequiresBinding(t *testing.T) {
	rec := &persistRecorder{}
	env := v4Env(t, rec)
	in, err := fixture.PrepareDAG(strings.NewReader(examples.APIQA), "healthy")
	require.NoError(t, err)
	env.ExecuteWorkflow(fixture.RunDAGV4, in)
	var appErr *temporal.ApplicationError
	require.ErrorAs(t, env.GetWorkflowError(), &appErr)
	require.Equal(t, "InvalidConfig", appErr.Type())
}

func TestRunDAGV4Cancellation(t *testing.T) {
	rec := &persistRecorder{}
	env := v4Env(t, rec)
	env.RegisterDelayedCallback(env.CancelWorkflow, time.Second)
	env.ExecuteWorkflow(fixture.RunDAGV4, v4Input(t, nil))
	require.True(t, temporal.IsCanceledError(env.GetWorkflowError()))
	r := status(t, env)
	require.Equal(t, "CANCELLED", r.Nodes["review"].State)
	require.Equal(t, "BLOCKED", r.Nodes["generate"].State)
}
