package fixture_test

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"torveth/internal/fixture"
	"torveth/internal/steps"
)

func mustJSON(t *testing.T, v any) []byte {
	t.Helper()
	raw, err := json.Marshal(v)
	require.NoError(t, err)
	return raw
}

func TestParseSpecFixtureDefaults(t *testing.T) {
	spec, err := fixture.ParseSpec(nil, "healthy", nil)
	require.NoError(t, err)
	require.Equal(t, 1, spec.SchemaVersion)
	require.Equal(t, "fixture", spec.Kind)
	require.Equal(t, []fixture.SpecOperation{{Method: "GET", Path: "/health"}}, spec.Operations)
	require.NotEmpty(t, spec.Digest)
	require.NoError(t, steps.Validate(steps.SchemaForStepType("spec"), mustJSON(t, spec)))

	envSpec, err := fixture.ParseSpec(nil, "external", &fixture.Execution{Target: "orders.local", Path: "/orders"})
	require.NoError(t, err)
	require.Equal(t, []fixture.SpecOperation{{Method: "GET", Path: "/orders"}}, envSpec.Operations)
}

func TestParseSpecRequirements(t *testing.T) {
	text := "- The list endpoint GET /orders returns orders.\n1. Creating uses POST /orders.\n\n* health probe GET /health\n- Duplicate mention of GET /orders\n"
	spec, err := fixture.ParseSpec(&fixture.SpecInput{Kind: "requirements", Text: text}, "healthy", nil)
	require.NoError(t, err)
	require.Equal(t, "requirements", spec.Kind)
	require.Len(t, spec.Requirements, 4)
	require.Equal(t, "The list endpoint GET /orders returns orders.", spec.Requirements[0])
	require.Equal(t, "Creating uses POST /orders.", spec.Requirements[1])
	require.Equal(t, []fixture.SpecOperation{
		{Method: "GET", Path: "/orders"},
		{Method: "POST", Path: "/orders"},
		{Method: "GET", Path: "/health"},
	}, spec.Operations)
	require.NoError(t, steps.Validate("spec-v1", mustJSON(t, spec)))

	// Oversized requirement lines are bounded rather than rejected.
	many := strings.Repeat("- a\n", 300)
	spec, err = fixture.ParseSpec(&fixture.SpecInput{Kind: "requirements", Text: many}, "healthy", nil)
	require.NoError(t, err)
	require.Len(t, spec.Requirements, 200)
}

func TestParseSpecOpenAPI(t *testing.T) {
	doc := `{"openapi":"3.0.3","info":{"title":"Orders API","version":"1.2.0"},"paths":{
		"/orders":{"post":{"operationId":"createOrder","summary":"Create"},"get":{"operationId":"listOrders","summary":"List"}},
		"/health":{"get":{"summary":"Health"}}}}`
	spec, err := fixture.ParseSpec(&fixture.SpecInput{Kind: "openapi", Text: doc}, "healthy", nil)
	require.NoError(t, err)
	require.Equal(t, "openapi", spec.Kind)
	require.Equal(t, "Orders API", spec.Title)
	require.Equal(t, "OpenAPI 3.0.3 with 3 operation(s).", spec.Summary)
	require.Len(t, spec.Requirements, 0)
	require.Equal(t, []fixture.SpecOperation{
		{Method: "GET", Path: "/health", OperationID: "", Summary: "Health"},
		{Method: "GET", Path: "/orders", OperationID: "listOrders", Summary: "List"},
		{Method: "POST", Path: "/orders", OperationID: "createOrder", Summary: "Create"},
	}, spec.Operations)
	require.NoError(t, steps.Validate("spec-v1", mustJSON(t, spec)))

	yamlDoc := "openapi: 3.0.3\ninfo:\n  title: YAML API\npaths:\n  /items/{id}:\n    get:\n      operationId: getItem\n"
	spec, err = fixture.ParseSpec(&fixture.SpecInput{Kind: "openapi", Text: yamlDoc}, "healthy", nil)
	require.NoError(t, err)
	require.Equal(t, "YAML API", spec.Title)
	require.Equal(t, []fixture.SpecOperation{{Method: "GET", Path: "/items/{id}", OperationID: "getItem"}}, spec.Operations)

	for _, bad := range []string{
		"not: openapi",
		"openapi: 3.0.3\ninfo: {title: x}\npaths: {}\n",
		"openapi: 3.0.3\npaths:\n  /bad path:\n    get: {}\n",
		"openapi: 3.0.3\npaths:\n  orders:\n    get: {}\n",
	} {
		_, err := fixture.ParseSpec(&fixture.SpecInput{Kind: "openapi", Text: bad}, "healthy", nil)
		require.Error(t, err, bad)
	}
	// More than 50 operations is refused.
	var paths strings.Builder
	paths.WriteString(`{"openapi":"3.0.3","paths":{`)
	for i := 0; i < 51; i++ {
		if i > 0 {
			paths.WriteString(",")
		}
		paths.WriteString(`"/p` + strings.Repeat("x", 1) + string(rune('a'+i%26)) + string(rune('a'+i/26)) + `":{"get":{}}`)
	}
	paths.WriteString(`}}`)
	_, err = fixture.ParseSpec(&fixture.SpecInput{Kind: "openapi", Text: paths.String()}, "healthy", nil)
	require.Error(t, err)
	require.Contains(t, err.Error(), "50")
}

func TestSpecInputValidate(t *testing.T) {
	require.NoError(t, (*fixture.SpecInput)(nil).Validate())
	require.NoError(t, (&fixture.SpecInput{Kind: "requirements", Text: "x"}).Validate())
	require.Error(t, (&fixture.SpecInput{Kind: "other", Text: "x"}).Validate())
	require.Error(t, (&fixture.SpecInput{Kind: "requirements", Text: ""}).Validate())
	require.Error(t, (&fixture.SpecInput{Kind: "requirements", Text: strings.Repeat("a", fixture.MaxSpecBytes+1)}).Validate())
	require.Error(t, (&fixture.SpecInput{Kind: "requirements", Text: "bad\xffutf8"}).Validate())
	require.Error(t, (&fixture.SpecInput{Kind: "openapi", Text: "hello"}).Validate())
}

func TestBuildExecutionOutputApprovedScope(t *testing.T) {
	approved := fixture.ApprovedTest(nil, "healthy")
	suite := &fixture.TestSuiteOutput{SchemaVersion: 1, Summary: "s", Cases: []fixture.SuiteCase{
		{ID: "tc-1", Title: "Health", Method: "GET", Path: "/health", ExpectedStatus: 200, Steps: []string{"s"}, Priority: "high"},
		{ID: "tc-2", Title: "Create", Method: "POST", Path: "/health", ExpectedStatus: 200, Steps: []string{"s"}, Priority: "medium"},
		{ID: "tc-3", Title: "Other path", Method: "GET", Path: "/admin", ExpectedStatus: 200, Steps: []string{"s"}, Priority: "medium"},
		{ID: "tc-4", Title: "Other expected", Method: "GET", Path: "/health", ExpectedStatus: 404, Steps: []string{"s"}, Priority: "low"},
		{ID: "tc-5", Title: "Duplicate", Method: "GET", Path: "/health", ExpectedStatus: 200, Steps: []string{"s"}, Priority: "low"},
	}}
	pass := fixture.BuildExecutionOutput(nil, "healthy", approved, suite, &fixture.Evidence{Actual: 200, Verdict: "PASS", BodyDigest: "sha256:x"})
	require.Equal(t, "PASS", pass.Verdict)
	require.NotNil(t, pass.Executed)
	require.Equal(t, "tc-1", pass.Executed.ID)
	require.Equal(t, fixture.ExecutionSummary{Passed: 1, Failed: 0, NotExecuted: 4}, pass.Summary)
	require.Equal(t, fixture.StatusPassed, pass.Cases[0].Status)
	for _, c := range pass.Cases[1:] {
		require.Equal(t, fixture.StatusNotExecuted, c.Status, c.ID)
		require.NotEmpty(t, c.Reason, c.ID)
		require.Zero(t, c.ActualStatus, c.ID)
	}
	require.Contains(t, pass.Cases[1].Reason, "only executes GET")
	require.Contains(t, pass.Cases[2].Reason, "outside the approved path /health")
	require.Contains(t, pass.Cases[3].Reason, "differs from the approved expected status 200")
	require.NoError(t, steps.Validate("execution-v1", mustJSON(t, pass)))

	fail := fixture.BuildExecutionOutput(nil, "unavailable", fixture.ApprovedTest(nil, "unavailable"), suite, &fixture.Evidence{Actual: 503, Verdict: "FAIL"})
	require.Equal(t, "FAIL", fail.Verdict)
	require.Equal(t, fixture.StatusFailed, fail.Cases[0].Status)
	require.Equal(t, 503, fail.Cases[0].ActualStatus)
	require.Equal(t, fixture.ExecutionSummary{Passed: 0, Failed: 1, NotExecuted: 4}, fail.Summary)
	require.NoError(t, steps.Validate("execution-v1", mustJSON(t, fail)))
}

func TestBuildExecutionNeverReportsUnexecutedAsPassed(t *testing.T) {
	// The approved request is outside the fixture runner scope.
	outOfScope := fixture.TestCase{Target: "fixture/v1/healthy", Method: "GET", Path: "/orders", Expected: 200}
	suite := &fixture.TestSuiteOutput{SchemaVersion: 1, Summary: "s", Cases: []fixture.SuiteCase{
		{ID: "tc-1", Title: "Orders", Method: "GET", Path: "/orders", ExpectedStatus: 200, Steps: []string{"s"}, Priority: "high"},
	}}
	out := fixture.BuildExecutionOutput(nil, "healthy", outOfScope, suite, nil)
	require.Equal(t, "NOT_EXECUTED", out.Verdict)
	require.Nil(t, out.Executed)
	require.Equal(t, fixture.ExecutionSummary{Passed: 0, Failed: 0, NotExecuted: 1}, out.Summary)
	require.Equal(t, fixture.StatusNotExecuted, out.Cases[0].Status)
	for _, c := range out.Cases {
		require.NotEqual(t, fixture.StatusPassed, c.Status)
	}
	require.NoError(t, steps.Validate("execution-v1", mustJSON(t, out)))

	// A suite that omits the approved request still records it.
	otherSuite := &fixture.TestSuiteOutput{SchemaVersion: 1, Summary: "s", Cases: []fixture.SuiteCase{
		{ID: "tc-1", Title: "Create", Method: "POST", Path: "/health", ExpectedStatus: 200, Steps: []string{"s"}, Priority: "high"},
	}}
	out = fixture.BuildExecutionOutput(nil, "healthy", fixture.ApprovedTest(nil, "healthy"), otherSuite, &fixture.Evidence{Actual: 200, Verdict: "PASS"})
	require.Equal(t, "PASS", out.Verdict)
	require.Len(t, out.Cases, 2)
	require.Equal(t, fixture.StatusNotExecuted, out.Cases[0].Status)
	require.Equal(t, "approved", out.Cases[1].ID)
	require.Equal(t, fixture.StatusPassed, out.Cases[1].Status)

	// External runs only execute the pinned environment request.
	exec := &fixture.Execution{Target: "orders.local", Path: "/orders"}
	envApproved := fixture.ApprovedTest(exec, "external")
	require.True(t, fixture.Executable(exec, "external", envApproved))
	require.False(t, fixture.Executable(exec, "external", fixture.TestCase{Target: "orders.local", Method: "GET", Path: "/admin", Expected: 200}))
	out = fixture.BuildExecutionOutput(exec, "external", envApproved, suite, nil)
	require.Equal(t, "NOT_EXECUTED", out.Verdict)
	require.Equal(t, "orders.local", out.Target)
}

func TestOfflineBuildersProduceValidOutputs(t *testing.T) {
	spec, err := fixture.ParseSpec(&fixture.SpecInput{Kind: "requirements", Text: "List orders with GET /orders. Create with POST /orders."}, "healthy", nil)
	require.NoError(t, err)
	approved := fixture.ApprovedTest(nil, "healthy")
	plan := fixture.PlanOffline(spec, approved, nil)
	require.NoError(t, steps.Validate("test-plan-v1", mustJSON(t, plan)))
	require.Equal(t, "c1", plan.Cases[0].ID)
	require.Equal(t, "GET", plan.Cases[0].Method)
	require.Equal(t, "/health", plan.Cases[0].Path)
	require.Greater(t, len(plan.Cases), 1, "mentioned operations become review-only cases")

	suite := fixture.SuiteOffline(plan.Cases)
	require.NoError(t, steps.Validate("test-suite-v1", mustJSON(t, suite)))
	require.Equal(t, "tc-1", suite.Cases[0].ID)

	exec := fixture.BuildExecutionOutput(nil, "healthy", approved, &suite, &fixture.Evidence{Actual: 200, Verdict: "PASS"})
	require.NoError(t, steps.Validate("execution-v1", mustJSON(t, exec)))
	analysis := fixture.AnalysisOffline(exec.Verdict, "No failure: GET /health returned expected HTTP 200.", nil, nil, nil)
	require.NoError(t, steps.Validate("analysis-v1", mustJSON(t, analysis)))
	merged := fixture.MergeAnalyses(analysis, fixture.AnalysisOffline("FAIL", "Other cause", []string{"timeout"}, nil, nil), "triage-pass", "triage-fail")
	require.Equal(t, "FAIL", merged.Verdict)
	require.NotEmpty(t, merged.MergedFrom)
	require.NoError(t, steps.Validate("analysis-v1", mustJSON(t, merged)))
	report := fixture.ReportOffline("Order report", exec, "execute", "sha256:"+strings.Repeat("a", 64), analysis, "triage", "sha256:"+strings.Repeat("b", 64))
	require.NoError(t, steps.Validate("report-v1", mustJSON(t, report)))
	require.Equal(t, exec.Summary, report.Counts)
	require.Len(t, report.Sources, 2)
	ctx := fixture.ContextOffline("query", nil)
	require.NoError(t, steps.Validate("context-v1", mustJSON(t, ctx)))
}
