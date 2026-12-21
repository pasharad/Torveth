package control

import (
	"fmt"
	"testing"

	"go.temporal.io/sdk/temporal"
)

func TestProjectionSeparatesUncertainRuntimeOutcome(t *testing.T) {
	for code, want := range map[string]string{"OUTCOME_UNKNOWN": "OUTCOME_UNKNOWN", "InvalidOutput": "FAILED", "PermissionDenied": "FAILED"} {
		err := temporal.NewNonRetryableApplicationError("triage stopped", code, nil)
		if got := failedState(fmt.Errorf("activity: %w", err)); got != want {
			t.Errorf("%s: got %s, want %s", code, got, want)
		}
	}
}
