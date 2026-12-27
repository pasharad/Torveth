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
		if s.wantIntel {
			var r IntelligenceResult
			if err := s.future.Get(ctx, &r); err != nil {
				return err
			}
			if r.Agent == "" || r.Digest == "" || r.Provider == "" || r.Model == "" || len(r.Summary) == 0 || len(r.Summary) > 4096 {
				return temporal.NewNonRetryableApplicationError("invalid intelligence output", "InvalidOutput", nil)
			}
			s.Intelligence = &r
			s.Summary = r.Summary
			if s.node.Component == "retrieve@1.0.0" {
				s.context = r.Digest
			}
			s.State = "SUCCEEDED"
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
		s.test = s.inputs["spec"].test
		if s.intelActive(in) {
			s.launchIntel(ctx, in, IntelligenceInput{Binding: in.Binding, Node: s.node.ID, Agent: AgentKnowledgeRetriever, Query: s.test.Target + " " + s.test.Method + " " + s.test.Path, Target: s.test.Target, Method: s.test.Method, Path: s.test.Path, Expected: s.test.Expected})
			s.State = "RUNNING"
			return nil
		}
		s.context = s.test.Target
	case "filter@1.0.0":
		s.context = s.inputs["context"].context
	case "planner@1.0.0":
		s.test = s.inputs["spec"].test
		if s.intelActive(in) {
			s.launchIntel(ctx, in, IntelligenceInput{Binding: in.Binding, Node: s.node.ID, Agent: AgentTestPlanner, Query: s.test.Target + " " + s.test.Method + " " + s.test.Path, Target: s.test.Target, Method: s.test.Method, Path: s.test.Path, Expected: s.test.Expected})
			s.State = "RUNNING"
			return nil
		}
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
		if s.intelActive(in) {
			s.launchIntel(ctx, in, IntelligenceInput{Binding: in.Binding, Node: s.node.ID, Agent: AgentAPITestGenerator, Query: s.test.Target + " " + s.test.Method + " " + s.test.Path, Target: s.test.Target, Method: s.test.Method, Path: s.test.Path, Expected: s.test.Expected})
			s.State = "RUNNING"
			return nil
		}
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
		s.test = source.test
		if s.intelActive(in) {
			s.launchIntel(ctx, in, IntelligenceInput{Binding: in.Binding, Node: s.node.ID, Agent: AgentFailureAnalysis, Query: source.test.Target + " " + source.test.Method + " " + source.test.Path, Target: source.test.Target, Method: source.test.Method, Path: source.test.Path, Expected: source.test.Expected, Actual: source.Evidence.Actual, Verdict: source.Evidence.Verdict})
			s.State = "RUNNING"
			return nil
		}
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
		s.test = s.inputs["result"].test
		if s.intelActive(in) {
			s.launchIntel(ctx, in, IntelligenceInput{Binding: in.Binding, Node: s.node.ID, Agent: AgentReport, Query: s.test.Target + " " + s.test.Method + " " + s.test.Path, Target: s.test.Target, Method: s.test.Method, Path: s.test.Path, Expected: s.test.Expected, Actual: s.Evidence.Actual, Verdict: s.Evidence.Verdict, Analysis: s.inputs["analysis"].Summary})
			s.State = "RUNNING"
			return nil
		}
		s.Summary = s.inputs["analysis"].Summary
	default:
		return temporal.NewNonRetryableApplicationError("unknown fixture component", "InvalidGraph", nil)
	}
	s.State = "SUCCEEDED"
	return nil
}

// intelActive reports whether intelligence runs for this node: a publish-time
// pin with a resolved model profile, or the legacy run-level profile. A pin
// without a profile (and no run-level profile) keeps fixture-local behaviour;
// with no pins at all this is exactly the pre-M2 condition, so replay of
// existing histories is unchanged.
func (s *step) intelActive(in DAGInput) bool {
	if pin, ok := in.Agents[s.node.ID]; ok {
		return pin.Profile != "" || in.Intelligence != nil
	}
	return in.Intelligence != nil
}

// launchIntel schedules one intelligence activity. The deterministic test
// case stays pinned by the graph inputs; the activity only plans, retrieves
// and reports on it.
func (s *step) launchIntel(ctx workflow.Context, in DAGInput, input IntelligenceInput) {
	if pin, ok := in.Agents[s.node.ID]; ok {
		input.AgentVersion = pin.AgentVersion
		input.StepType = pin.StepType
		if pin.Agent != "" {
			input.Agent = pin.Agent
		}
	}
	if c := s.node.Config; c != nil && c.Timeout != nil {
		ctx = workflow.WithStartToCloseTimeout(ctx, time.Duration(*c.Timeout)*time.Second)
	}
	s.wantIntel = true
	s.future = workflow.ExecuteActivity(ctx, IntelligenceActivity, input)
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
