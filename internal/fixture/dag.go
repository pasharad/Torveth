package fixture

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"time"

	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/workflow"
	"torveth/internal/graph"
	"torveth/internal/steps"
)

const StatusQuery = "dag-status"
const RuntimeQueue = "torveth-runtime-v2"

// Only the validated graph snapshot crosses the workflow boundary, never a file path.
type DAGInput struct {
	Execution    *Execution             `json:",omitempty"`
	Binding      *Binding               `json:",omitempty"`
	Route        *Route                 `json:",omitempty"`
	Intelligence *IntelligenceRef       `json:",omitempty"`
	Agents       map[string]AgentPin    `json:",omitempty"`
	Spec         *SpecInput             `json:",omitempty"`
	StepTypes    map[string]StepTypeDef `json:",omitempty"`
	Graph        graph.Workflow
	Scenario     string
}

// Execution carries the approved operation, never an endpoint or credential.
type Execution struct {
	Environment string `json:"environment"`
	Name        string `json:"name"`
	Target      string `json:"target"`
	Mode        string `json:"mode"`
	Adapter     string `json:"adapter"`
	Path        string `json:"path"`
	Binding     string `json:"binding"`
}

const JobActivity = "execution.check.v1"

type JobInput struct {
	Run, Plan, Node string
	Test            TestCase
	Timeout         int
}

func PrepareDAG(r io.Reader, scenario string) (DAGInput, error) {
	p, err := compileDAG(r, scenario)
	if err != nil {
		return DAGInput{}, err
	}
	return DAGInput{Graph: p.Workflow, Scenario: scenario}, nil
}

func compileDAG(r io.Reader, scenario string) (graph.Plan, error) {
	return compileDAGWith(r, scenario, graph.BuiltinComponents())
}

func compileDAGWith(r io.Reader, scenario string, components map[string]steps.Component) (graph.Plan, error) {
	if scenario != "healthy" && scenario != "unavailable" {
		return graph.Plan{}, errors.New("expected healthy or unavailable")
	}
	p, err := graph.CompileWith(r, components)
	if err != nil {
		return graph.Plan{}, err
	}
	if len(p.Workflow.Nodes) > 128 {
		return graph.Plan{}, errors.New("fixture runs support at most 128 nodes")
	}
	return p, nil
}

type NodeStatus struct {
	ExecutionID  string `json:",omitempty"`
	State        string
	StartedAt    string              `json:",omitempty"`
	FinishedAt   string              `json:",omitempty"`
	Approval     *Approval           `json:",omitempty"`
	Evidence     *Evidence           `json:",omitempty"`
	Intelligence *IntelligenceResult `json:",omitempty"`
	Summary      string              `json:",omitempty"`
}

type DAGReport struct {
	Route       *Route `json:",omitempty"`
	GraphDigest string
	State       string
	Nodes       map[string]*NodeStatus
}

// Keep the selected output on each dependency. A conditional producer can
// succeed even when a particular edge is inactive.
type dependency struct {
	*step
	output string
}

func (d dependency) inactive() bool {
	return d.State == "SKIPPED" || (d.State == "SUCCEEDED" && d.selected != "" && d.selected != d.output)
}

type step struct {
	*NodeStatus
	node      graph.Node
	inputs    map[string]*step
	parents   []dependency
	selected  string
	test      TestCase
	context   string
	future    workflow.Future
	wantIntel bool
}

func RunDAGV1(ctx workflow.Context, in DAGInput) (DAGReport, error) {
	return runDAG(ctx, in, 1)
}

func RunDAGV2(ctx workflow.Context, in DAGInput) (DAGReport, error) {
	return runDAG(ctx, in, 2)
}

const ControlQueue = "torveth-control-v3"
const RegistryActivity = "fixture.registered.triage.v1"

// Binding is opaque to the interpreter. Resolution belongs to the activity.
type Binding struct{ Run, Component, Digest, Plan string }

func RunDAGV3(ctx workflow.Context, in DAGInput) (DAGReport, error) { return runDAG(ctx, in, 3) }

func runDAG(ctx workflow.Context, in DAGInput, version int) (DAGReport, error) {
	if in.Intelligence != nil && (version != 3 || in.Intelligence.Profile == "" || in.Intelligence.Provider == "" || in.Intelligence.Model == "") {
		return DAGReport{}, temporal.NewNonRetryableApplicationError("invalid intelligence binding", "InvalidConfig", nil)
	}
	for _, pin := range in.Agents {
		if version != 3 || pin.AgentVersion == "" || pin.AgentDigest == "" || pin.StepType == "" || (pin.Profile != "" && (pin.Provider == "" || pin.Model == "")) {
			return DAGReport{}, temporal.NewNonRetryableApplicationError("invalid agent pin", "InvalidConfig", nil)
		}
	}
	if version == 3 {
		if in.Route != nil || in.Binding == nil || in.Binding.Plan == "" || in.Binding.Run != workflow.GetInfo(ctx).WorkflowExecution.ID || workflow.GetInfo(ctx).TaskQueueName != ControlQueue {
			return DAGReport{}, temporal.NewNonRetryableApplicationError("invalid execution binding", "InvalidConfig", nil)
		}
	} else if in.Binding != nil {
		return DAGReport{}, temporal.NewNonRetryableApplicationError("unexpected binding", "InvalidConfig", nil)
	}
	// Revalidate even when started directly through Temporal. Use the canonical
	// node ordering, not map iteration, for all activity scheduling and replay.
	b, err := json.Marshal(in.Graph)
	if err != nil {
		return DAGReport{}, err
	}
	scenario := in.Scenario
	if in.Execution != nil {
		if version != 3 || scenario != "external" || in.Execution.Environment == "" || in.Execution.Binding == "" {
			return DAGReport{}, temporal.NewNonRetryableApplicationError("invalid execution environment", "InvalidTarget", nil)
		}
		// Reuse graph validation, without admitting external work on the fixture commands.
		scenario = "healthy"
	}
	p, err := compileDAG(bytes.NewReader(b), scenario)
	if err != nil {
		return DAGReport{}, temporal.NewNonRetryableApplicationError(err.Error(), "InvalidGraph", nil)
	}
	report := DAGReport{GraphDigest: p.Digest, State: "RUNNING", Nodes: make(map[string]*NodeStatus)}
	if in.Route != nil {
		if version != 2 || in.Route.Queue() != workflow.GetInfo(ctx).TaskQueueName || in.Route.Digest == "" || (in.Route.Framework != "eino" && in.Route.Framework != "langgraph") {
			return DAGReport{}, temporal.NewNonRetryableApplicationError("invalid runtime route", "InvalidConfig", nil)
		}
		report.Route = in.Route
	}
	byID := make(map[string]*step)
	for _, n := range p.Workflow.Nodes {
		s := &step{node: n, NodeStatus: &NodeStatus{State: "PENDING"}, inputs: make(map[string]*step)}
		byID[n.ID] = s
		report.Nodes[n.ID] = s.NodeStatus
	}
	for _, e := range p.Workflow.Edges {
		s := byID[e.To]
		s.inputs[e.Input] = byID[e.From]
		s.parents = append(s.parents, dependency{byID[e.From], e.Output})
	}
	var steps []*step
	for _, level := range p.Levels {
		for _, id := range level {
			steps = append(steps, byID[id])
		}
	}
	if err := workflow.SetQueryHandler(ctx, StatusQuery, func() (DAGReport, error) { return report, nil }); err != nil {
		return DAGReport{}, err
	}
	gates := make(map[string]*Approval)
	validate := func(d Decision) error {
		if version == 3 && d.Actor == "" {
			return errors.New("missing decision actor")
		}
		a := gates[d.ID]
		if a == nil || a.Decision != "" || ctx.Err() != nil {
			return errors.New("stale or already decided approval")
		}
		if d.Action != "approve" && d.Action != "reject" {
			return errors.New("expected approve or reject")
		}
		return nil
	}
	err = workflow.SetUpdateHandlerWithOptions(ctx, Update, func(_ workflow.Context, d Decision) error {
		if err := validate(d); err != nil {
			return err
		}
		gates[d.ID].Decision = d.Action
		if version == 3 {
			gates[d.ID].Actor = d.Actor
			gates[d.ID].Reason = d.Reason
			gates[d.ID].DecidedAt = workflow.Now(ctx).UTC().Format(time.RFC3339Nano)
		}
		return nil
	}, workflow.UpdateHandlerOptions{Validator: validate})
	if err != nil {
		return DAGReport{}, err
	}
	ctx = workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		StartToCloseTimeout: 5 * time.Second, ScheduleToCloseTimeout: 30 * time.Second,
		RetryPolicy: &temporal.RetryPolicy{MaximumAttempts: 3},
	})
	runID := workflow.GetInfo(ctx).WorkflowExecution.RunID
	for {
		running, waiting := false, false
		for _, s := range steps {
			if ctx.Err() != nil {
				break
			}
			if err := s.advance(ctx, in, runID, p.Digest, gates, version > 1); err != nil {
				s.State = "FAILED"
				report.State = "FAILED"
				stop(steps)
				return report, err
			}
			running = running || s.State == "RUNNING"
			waiting = waiting || s.State == "WAITING_APPROVAL"
		}
		if ctx.Err() != nil {
			report.State = "CANCELLED"
			stop(steps)
			return report, ctx.Err()
		}
		switch {
		case running:
			report.State = "RUNNING"
		case waiting:
			report.State = "WAITING_APPROVAL"
		default:
			report.State = "COMPLETED"
			return report, nil
		}
		err := workflow.Await(ctx, func() bool {
			for _, s := range steps {
				if s.State == "RUNNING" && s.future.IsReady() || s.State == "WAITING_APPROVAL" && s.Approval.Decision != "" {
					return true
				}
			}
			return false
		})
		if err != nil {
			report.State = "CANCELLED"
			stop(steps)
			return report, err
		}
	}
}

func stop(steps []*step) {
	for _, s := range steps {
		switch s.State {
		case "WAITING_APPROVAL", "RUNNING":
			s.State = "CANCELLED"
		case "PENDING":
			s.State = "BLOCKED"
		}
	}
}
