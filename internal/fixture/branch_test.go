package fixture_test

import (
	"os"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"go.temporal.io/sdk/testsuite"
	"torveth/internal/fixture"
)

func TestVerdictMerge(t *testing.T) {
	for _, tc := range []struct{ scenario, action, pass, fail, report string }{
		{"healthy", "approve", "SUCCEEDED", "SKIPPED", "SUCCEEDED"},
		{"unavailable", "approve", "SKIPPED", "SUCCEEDED", "SUCCEEDED"},
		{"healthy", "reject", "SKIPPED", "SKIPPED", "SKIPPED"},
		{"both", "approve", "SUCCEEDED", "SUCCEEDED", "SUCCEEDED"},
	} {
		t.Run(tc.scenario+tc.action, func(t *testing.T) {
			f, err := os.Open("../../examples/conditional.json")
			require.NoError(t, err)
			defer f.Close()
			scenario := tc.scenario
			if scenario == "both" {
				scenario = "healthy"
			}
			in, err := fixture.PrepareDAG(f, scenario)
			require.NoError(t, err)
			if tc.scenario == "both" {
				for i, e := range in.Graph.Edges {
					if e.Output == "fail" {
						in.Graph.Edges[i].Output = "pass"
					}
				}
			}
			var suite testsuite.WorkflowTestSuite
			env := suite.NewTestWorkflowEnvironment()
			env.RegisterActivity(fixture.CheckV1)
			env.RegisterDelayedCallback(func() { decide(t, env, status(t, env).Nodes["review"].Approval, tc.action) }, time.Second)
			env.ExecuteWorkflow(fixture.RunDAGV1, in)
			var r fixture.DAGReport
			require.NoError(t, env.GetWorkflowResult(&r))
			require.Equal(t, tc.pass, r.Nodes["passed"].State)
			require.Equal(t, tc.fail, r.Nodes["failed"].State)
			require.Equal(t, tc.report, r.Nodes["combine"].State)
			require.Equal(t, tc.report, r.Nodes["report"].State)
			if tc.action == "approve" {
				require.NotEmpty(t, r.Nodes["report"].Summary)
			}
			if tc.scenario == "both" {
				require.Equal(t, r.Nodes["passed"].Summary+"\n"+r.Nodes["failed"].Summary, r.Nodes["report"].Summary)
			}
		})
	}
}
