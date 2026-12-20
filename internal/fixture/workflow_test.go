package fixture_test

import (
	"errors"
	"testing"
	"time"

	"github.com/stretchr/testify/mock"
	"github.com/stretchr/testify/require"
	"go.temporal.io/sdk/testsuite"
	"torveth/internal/fixture"
)

func TestFixtureOutcomes(t *testing.T) {
	for _, tc := range []struct {
		name, action string
		attempts     int
	}{
		{"healthy", "approve", 1}, {"rejected", "reject", 0}, {"infrastructure failure", "approve", 3},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var suite testsuite.WorkflowTestSuite
			env := suite.NewTestWorkflowEnvironment()
			env.RegisterActivity(fixture.CheckV1)
			if tc.attempts == 3 {
				env.OnActivity(fixture.CheckV1, mock.Anything, mock.Anything).Return(fixture.Evidence{}, errors.New("worker unavailable"))
			} else {
				env.OnActivity(fixture.CheckV1, mock.Anything, mock.Anything).Return(fixture.CheckV1)
			}
			env.RegisterDelayedCallback(func() {
				v, err := env.QueryWorkflow(fixture.Query)
				require.NoError(t, err)
				var gate fixture.Approval
				require.NoError(t, v.Get(&gate))
				require.Empty(t, gate.Decision)
				env.UpdateWorkflow(fixture.Update, "decision-1", &testsuite.TestUpdateCallback{
					OnReject:   func(err error) { t.Errorf("rejected: %v", err) },
					OnAccept:   func() {},
					OnComplete: func(_ any, err error) { require.NoError(t, err) },
				}, fixture.Decision{ID: gate.ID, Action: tc.action})
			}, time.Second)
			in, err := fixture.Prepare("healthy")
			require.NoError(t, err)
			env.ExecuteWorkflow(fixture.RunV1, in)
			env.AssertActivityNumberOfCalls(t, "CheckV1", tc.attempts)
			if tc.attempts == 3 {
				require.ErrorContains(t, env.GetWorkflowError(), "worker unavailable")
				return
			}
			var r fixture.Report
			require.NoError(t, env.GetWorkflowResult(&r))
			require.Equal(t, tc.action, r.Approval.Decision)
			if tc.action == "reject" {
				require.Nil(t, r.Evidence)
				return
			}
			require.NotNil(t, r.Evidence)
			require.Equal(t, "PASS", r.Evidence.Verdict)
			require.Equal(t, 200, r.Evidence.Actual)
		})
	}
}
