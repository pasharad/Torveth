package fixture

import (
	"crypto/sha256"
	"fmt"
	"strings"
	"time"

	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/workflow"
)

// advance never waits for an activity or decision. A later step may be ready
// even if an earlier step at the same depth is still waiting.
func (s *step) advance(ctx workflow.Context, in DAGInput, runID, digest string, gates map[string]*Approval, remoteTriage bool) error {
	switch s.State {
	case "PENDING":
		if s.node.Component == "merge@1.0.0" {
			return s.merge()
		}
		for _, parent := range s.parents {
			if parent.inactive() {
				s.State = "SKIPPED"
				return nil
			}
			if parent.State != "SUCCEEDED" {
				return nil
			}
		}
	case "RUNNING":
		if !s.future.IsReady() {
			return nil
		}
		if s.ExecutionID != "" {
			if err := s.future.Get(ctx, &s.Summary); err != nil {
				return err
			}
			s.State = "SUCCEEDED"
			return nil
		}
		var result Evidence
		if err := s.future.Get(ctx, &result); err != nil {
			return err
		}
		if result.BodyDigest == "" || (result.Verdict != "PASS" && result.Verdict != "FAIL") || (result.Actual == s.test.Expected) != (result.Verdict == "PASS") {
			return temporal.NewNonRetryableApplicationError("invalid HTTP evidence", "InvalidOutput", nil)
		}
		s.Evidence = &result
		s.State = "SUCCEEDED"
		return nil
	case "WAITING_APPROVAL":
		switch s.Approval.Decision {
		case "approve":
			s.State = "SUCCEEDED"
		case "reject":
			s.State = "SKIPPED"
		}
		return nil
	default:
		return nil
	}

	if cfg := s.node.Config; cfg != nil && cfg.Timeout != nil {
		ctx = workflow.WithStartToCloseTimeout(ctx, time.Duration(*cfg.Timeout)*time.Second)
	}
	switch s.node.Component {
	case "spec@1.0.0":
		s.test = plan(in.Scenario)
		if e := in.Execution; e != nil {
			s.test.Target = e.Target
			s.test.Path = e.Path
		}
	case "retrieve@1.0.0":
		s.context = s.inputs["spec"].test.Target
	case "filter@1.0.0":
		s.context = s.inputs["context"].context
	case "planner@1.0.0":
		s.test = s.inputs["spec"].test
		if s.inputs["context"].context != s.test.Target {
			return temporal.NewNonRetryableApplicationError("context target mismatch", "InvalidInput", nil)
		}
	case "approval@1.0.0":
		s.test = s.inputs["plan"].test
		key := fmt.Sprintf("%s|%s|%s|%s|%s|%s|%d", runID, digest, s.node.ID, s.test.Target, s.test.Method, s.test.Path, s.test.Expected)
		if in.Route != nil {
			key += "|" + in.Route.Framework + "|" + in.Route.Digest
		}
		if in.Binding != nil {
			key += "|" + in.Binding.Plan
		}
		s.Approval = &Approval{ID: fmt.Sprintf("%x", sha256.Sum256([]byte(key))), Test: s.test}
		gates[s.Approval.ID] = s.Approval
		s.State = "WAITING_APPROVAL"
		return nil
	case "generate@1.0.0":
		s.test = s.inputs["plan"].test
	case "http@1.0.0":
		s.test = s.inputs["tests"].test
		if in.Execution != nil {
			timeout := 25
			if c := s.node.Config; c != nil && c.Timeout != nil {
				timeout = *c.Timeout
			}
			ctx = workflow.WithStartToCloseTimeout(ctx, 30*time.Second)
			s.future = workflow.ExecuteActivity(ctx, JobActivity, JobInput{Run: in.Binding.Run, Plan: in.Binding.Plan, Node: s.node.ID, Test: s.test, Timeout: timeout})
		} else {
			s.future = workflow.ExecuteActivity(ctx, CheckV1, s.test)
		}
		s.State = "RUNNING"
		return nil
	case "condition@1.0.0":
		source := s.inputs["result"]
		s.test, s.Evidence = source.test, source.Evidence
		s.selected = "fail"
		if source.Evidence.Verdict == "PASS" {
			s.selected = "pass"
		}
	case "triage@1.0.0":
		source := s.inputs["result"]
		if remoteTriage {
			s.ExecutionID = runID + "/" + s.node.ID + "/1"
			name := in.Route.activityName()
			if in.Binding != nil {
				name = RegistryActivity
			}
			s.future = workflow.ExecuteActivity(ctx, name, TriageInput{
				Binding: in.Binding,
				Route:   in.Route,
				Node:    s.node.ID, Check: TriageCheck{Actual: source.Evidence.Actual, Expected: source.test.Expected, Verdict: source.Evidence.Verdict},
			})
			s.State = "RUNNING"
			return nil
		}
		s.Summary = fmt.Sprintf("%s: %s %s expected HTTP %d, received %d", source.node.ID, source.test.Method, source.test.Path, source.test.Expected, source.Evidence.Actual)
	case "report@1.0.0":
		s.Evidence = s.inputs["result"].Evidence
		s.Summary = s.inputs["analysis"].Summary
	default:
		return temporal.NewNonRetryableApplicationError("unknown fixture component", "InvalidGraph", nil)
	}
	s.State = "SUCCEEDED"
	return nil
}

// merge waits for both inputs to settle, independent of completion order.
func (s *step) merge() error {
	var summaries []string
	for _, port := range []string{"left", "right"} {
		parent := s.inputs[port]
		switch parent.State {
		case "SKIPPED":
			continue
		case "SUCCEEDED":
			summaries = append(summaries, parent.Summary)
		case "FAILED", "BLOCKED", "CANCELLED":
			s.State = "BLOCKED"
			return nil
		default:
			return nil
		}
	}
	if len(summaries) == 0 {
		s.State = "SKIPPED"
		return nil
	}
	s.Summary = strings.Join(summaries, "\n")
	if len(s.Summary) > 8192 {
		return temporal.NewNonRetryableApplicationError("merged analysis exceeds 8192 bytes", "InvalidOutput", nil)
	}
	s.State = "SUCCEEDED"
	return nil
}
