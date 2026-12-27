package fixture

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/workflow"
	"torveth/internal/graph"
	"torveth/internal/steps"
)

// StepPersistActivity stores a deterministic step's typed output and artifact
// with provenance. Model-backed steps are persisted by the intelligence
// activity itself, in the same transaction as usage and agent output.
const StepPersistActivity = "step.output.v1"

type StepPersistInput struct {
	Binding  *Binding `json:",omitempty"`
	Node     string
	StepType string
	Schema   string
	Output   json.RawMessage
}

type StepPersistResult struct {
	Digest string
}

// V4 model-activity limits: longer than the fixture's deterministic steps,
// with heartbeats so a healthy long model call is not timed out. Retries are
// bounded and the activity is idempotent: a persisted result is returned
// without calling the provider again.
const (
	modelStartToClose    = 90 * time.Second
	modelScheduleToClose = 5 * time.Minute
	modelHeartbeat       = 10 * time.Second
)

func intelActiveV4(in DAGInput, node string) bool {
	if pin, ok := in.Agents[node]; ok {
		return pin.Profile != "" || in.Intelligence != nil
	}
	return in.Intelligence != nil
}

type v4dep struct {
	*v4step
	output string
}

func (d v4dep) inactive() bool {
	return d.State == "SKIPPED" || (d.State == "SUCCEEDED" && d.selected != "" && d.selected != d.output)
}

type v4step struct {
	*NodeStatus
	node     graph.Node
	inputs   map[string]*v4step
	parents  []v4dep
	selected string
	test     TestCase
	output   json.RawMessage
	schema   string
	stepType string
	digest   string
	def      *StepTypeDef
	kind     string // "intel", "exec", "triage", "persist"
	future   workflow.Future
	rejected bool
}

// RunDAGV4 is the typed-steps interpreter: every step produces a versioned
// JSON output validated against its schema, persisted with provenance, and
// passed structured to the next step. V1–V3 remain unchanged for replay.
func RunDAGV4(ctx workflow.Context, in DAGInput) (DAGReport, error) {
	invalid := func(msg string) (DAGReport, error) {
		return DAGReport{}, temporal.NewNonRetryableApplicationError(msg, "InvalidConfig", nil)
	}
	if in.Route != nil {
		return invalid("invalid runtime route")
	}
	if in.Binding == nil || in.Binding.Plan == "" || in.Binding.Run != workflow.GetInfo(ctx).WorkflowExecution.ID || workflow.GetInfo(ctx).TaskQueueName != ControlQueue {
		return invalid("invalid execution binding")
	}
	if in.Intelligence != nil && (in.Intelligence.Profile == "" || in.Intelligence.Provider == "" || in.Intelligence.Model == "") {
		return invalid("invalid intelligence binding")
	}
	for _, pin := range in.Agents {
		if pin.AgentVersion == "" || pin.AgentDigest == "" || pin.StepType == "" || (pin.Profile != "" && (pin.Provider == "" || pin.Model == "")) {
			return invalid("invalid agent pin")
		}
	}
	if err := in.Spec.Validate(); err != nil {
		return invalid("invalid spec: " + err.Error())
	}
	b, err := json.Marshal(in.Graph)
	if err != nil {
		return DAGReport{}, err
	}
	scenario := in.Scenario
	if in.Execution != nil {
		if scenario != "external" || in.Execution.Environment == "" || in.Execution.Binding == "" {
			return DAGReport{}, temporal.NewNonRetryableApplicationError("invalid execution environment", "InvalidTarget", nil)
		}
		// Reuse graph validation without admitting external work on the fixture commands.
		scenario = "healthy"
	}
	components := graph.BuiltinComponents()
	for ref, def := range in.StepTypes {
		components[ref] = def.component()
	}
	p, err := compileDAGWith(strings.NewReader(string(b)), scenario, components)
	if err != nil {
		return DAGReport{}, temporal.NewNonRetryableApplicationError(err.Error(), "InvalidGraph", nil)
	}
	report := DAGReport{GraphDigest: p.Digest, State: "RUNNING", Nodes: make(map[string]*NodeStatus)}
	byID := make(map[string]*v4step)
	for _, n := range p.Workflow.Nodes {
		var def *StepTypeDef
		if _, ok := steps.Find(n.Component); !ok {
			d, ok := in.StepTypes[n.Component]
			if !ok || d.Ref != n.Component || d.StepType == "" || d.SchemaName == "" || len(d.Schema) == 0 || len(d.Outputs) != 1 {
				return DAGReport{}, temporal.NewNonRetryableApplicationError("unknown fixture component", "InvalidGraph", nil)
			}
			def = &d
		}
		s := &v4step{node: n, def: def, NodeStatus: &NodeStatus{State: "PENDING"}, inputs: make(map[string]*v4step)}
		byID[n.ID] = s
		report.Nodes[n.ID] = s.NodeStatus
	}
	for _, e := range p.Workflow.Edges {
		s := byID[e.To]
		s.inputs[e.Input] = byID[e.From]
		s.parents = append(s.parents, v4dep{byID[e.From], e.Output})
	}
	var ordered []*v4step
	for _, level := range p.Levels {
		for _, id := range level {
			ordered = append(ordered, byID[id])
		}
	}
	if err := workflow.SetQueryHandler(ctx, StatusQuery, func() (DAGReport, error) { return report, nil }); err != nil {
		return DAGReport{}, err
	}
	gates := make(map[string]*Approval)
	validate := func(d Decision) error {
		if d.Actor == "" {
			return fmt.Errorf("missing decision actor")
		}
		a := gates[d.ID]
		if a == nil || a.Decision != "" || ctx.Err() != nil {
			return fmt.Errorf("stale or already decided approval")
		}
		if d.Action != "approve" && d.Action != "reject" {
			return fmt.Errorf("expected approve or reject")
		}
		if a.OutputDigest == "" || d.Digest != a.OutputDigest {
			return fmt.Errorf("approval output digest mismatch")
		}
		return nil
	}
	err = workflow.SetUpdateHandlerWithOptions(ctx, Update, func(_ workflow.Context, d Decision) error {
		if err := validate(d); err != nil {
			return err
		}
		gates[d.ID].Decision = d.Action
		gates[d.ID].Actor = d.Actor
		gates[d.ID].Reason = d.Reason
		gates[d.ID].DecidedAt = workflow.Now(ctx).UTC().Format(time.RFC3339Nano)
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
		for _, s := range ordered {
			if ctx.Err() != nil {
				break
			}
			if err := s.advanceV4(ctx, in, runID, p.Digest, gates, scenario); err != nil {
				s.markFinish(ctx)
				s.State = "FAILED"
				if s.Summary == "" {
					s.Summary = truncateRunes(failureMessage(err), 500)
				}
				report.State = "FAILED"
				stopV4(ctx, ordered)
				return report, err
			}
			if terminalV4(s.State) {
				s.markFinish(ctx)
			}
			running = running || s.State == "RUNNING"
			waiting = waiting || s.State == "WAITING_APPROVAL"
		}
		if ctx.Err() != nil {
			report.State = "CANCELLED"
			stopV4(ctx, ordered)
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
			for _, s := range ordered {
				if s.State == "RUNNING" && s.future != nil && s.future.IsReady() || s.State == "WAITING_APPROVAL" && s.Approval != nil && s.Approval.Decision != "" {
					return true
				}
			}
			return false
		})
		if err != nil {
			report.State = "CANCELLED"
			stopV4(ctx, ordered)
			return report, err
		}
	}
}

func failureMessage(err error) string {
	var app *temporal.ApplicationError
	if ok := errorAs(err, &app); ok && app.Message() != "" {
		return app.Message()
	}
	return err.Error()
}

func errorAs(err error, target **temporal.ApplicationError) bool {
	for err != nil {
		if a, ok := err.(*temporal.ApplicationError); ok {
			*target = a
			return true
		}
		type unwrapper interface{ Unwrap() error }
		u, ok := err.(unwrapper)
		if !ok {
			return false
		}
		err = u.Unwrap()
	}
	return false
}

func stopV4(ctx workflow.Context, steps []*v4step) {
	for _, s := range steps {
		switch s.State {
		case "WAITING_APPROVAL", "RUNNING":
			s.State = "CANCELLED"
			s.markFinish(ctx)
		case "PENDING":
			s.State = "BLOCKED"
			s.markFinish(ctx)
		}
	}
}

func terminalV4(state string) bool {
	switch state {
	case "SUCCEEDED", "FAILED", "SKIPPED", "BLOCKED", "CANCELLED":
		return true
	}
	return false
}

func (s *v4step) markStart(ctx workflow.Context) {
	if s.StartedAt == "" {
		s.StartedAt = workflow.Now(ctx).UTC().Format(time.RFC3339Nano)
	}
}

func (s *v4step) markFinish(ctx workflow.Context) {
	if s.FinishedAt == "" {
		s.FinishedAt = workflow.Now(ctx).UTC().Format(time.RFC3339Nano)
	}
}

func (s *v4step) advanceV4(ctx workflow.Context, in DAGInput, runID, digest string, gates map[string]*Approval, scenario string) error {
	switch s.State {
	case "PENDING":
		if s.node.Component == "merge@1.0.0" {
			s.markStart(ctx)
			return s.startMergeV4(ctx, in, runID, digest)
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
		s.markStart(ctx)
		return s.startV4(ctx, in, runID, digest, gates, scenario)
	case "RUNNING":
		if s.future == nil || !s.future.IsReady() {
			return nil
		}
		return s.finishV4(ctx, in, runID, digest, scenario)
	case "WAITING_APPROVAL":
		if s.Approval == nil || s.Approval.Decision == "" {
			return nil
		}
		return s.decideV4(ctx, in)
	default:
		return nil
	}
}

func decodeV4[T any](raw json.RawMessage) (T, error) {
	var out T
	if len(raw) == 0 {
		return out, temporal.NewNonRetryableApplicationError("missing structured input", "InvalidInput", nil)
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return out, temporal.NewNonRetryableApplicationError("invalid structured input", "InvalidInput", nil)
	}
	return out, nil
}

func (s *v4step) catalogStep() (steps.Component, error) {
	if s.def != nil {
		return s.def.component(), nil
	}
	c, ok := steps.Find(s.node.Component)
	if !ok {
		return c, temporal.NewNonRetryableApplicationError("unknown fixture component", "InvalidGraph", nil)
	}
	return c, nil
}

func (s *v4step) startV4(ctx workflow.Context, in DAGInput, runID, digest string, gates map[string]*Approval, scenario string) error {
	comp, err := s.catalogStep()
	if err != nil {
		return err
	}
	if cfg := s.node.Config; cfg != nil && cfg.Timeout != nil && (s.node.Component == "http@1.0.0" || s.node.Component == "triage@1.0.0") {
		ctx = workflow.WithStartToCloseTimeout(ctx, time.Duration(*cfg.Timeout)*time.Second)
	}
	switch s.node.Component {
	case "spec@1.0.0":
		spec, err := ParseSpec(in.Spec, scenario, in.Execution)
		if err != nil {
			return temporal.NewNonRetryableApplicationError("invalid spec: "+err.Error(), "InvalidInput", nil)
		}
		s.test = ApprovedTest(in.Execution, scenario)
		s.Summary = spec.Summary
		return s.persistV4(ctx, in, comp, spec)
	case "retrieve@1.0.0":
		s.test = s.inputs["spec"].test
		spec, err := decodeV4[SpecOutput](s.inputs["spec"].output)
		if err != nil {
			return err
		}
		query := s.test.Target + " " + s.test.Method + " " + s.test.Path
		if intelActiveV4(in, s.node.ID) {
			return s.launchIntelV4(ctx, in, comp, IntelligenceInput{Query: query, Target: s.test.Target, Method: s.test.Method, Path: s.test.Path, Expected: s.test.Expected, Spec: &spec})
		}
		out := ContextOffline(query, nil)
		s.Summary = fmt.Sprintf("Retrieved context for %s %s.", s.test.Method, s.test.Path)
		return s.persistV4(ctx, in, comp, out)
	case "filter@1.0.0":
		s.test = s.inputs["context"].test
		out, err := decodeV4[ContextOutput](s.inputs["context"].output)
		if err != nil {
			return err
		}
		s.Summary = fmt.Sprintf("Filtered context for %s %s.", s.test.Method, s.test.Path)
		return s.persistV4(ctx, in, comp, out)
	case "planner@1.0.0":
		s.test = s.inputs["spec"].test
		spec, err := decodeV4[SpecOutput](s.inputs["spec"].output)
		if err != nil {
			return err
		}
		contextOut, err := decodeV4[ContextOutput](s.inputs["context"].output)
		if err != nil {
			return err
		}
		if intelActiveV4(in, s.node.ID) {
			return s.launchIntelV4(ctx, in, comp, IntelligenceInput{Query: s.test.Target + " " + s.test.Method + " " + s.test.Path, Target: s.test.Target, Method: s.test.Method, Path: s.test.Path, Expected: s.test.Expected, Spec: &spec, Context: &contextOut, ApprovedTest: &s.test})
		}
		out := PlanOffline(spec, s.test, contextOut.Citations)
		s.Summary = out.Summary
		return s.persistV4(ctx, in, comp, out)
	case "approval@1.0.0":
		s.test = s.inputs["plan"].test
		outputDigest := s.inputs["plan"].digest
		if outputDigest == "" {
			return temporal.NewNonRetryableApplicationError("missing plan output digest", "InvalidInput", nil)
		}
		key := fmt.Sprintf("%s|%s|%s|%s|%s|%s|%d", runID, digest, s.node.ID, s.test.Target, s.test.Method, s.test.Path, s.test.Expected)
		if in.Binding != nil {
			key += "|" + in.Binding.Plan
		}
		key += "|" + outputDigest
		s.Approval = &Approval{ID: fmt.Sprintf("%x", sha256.Sum256([]byte(key))), Test: s.test, OutputDigest: outputDigest}
		gates[s.Approval.ID] = s.Approval
		s.State = "WAITING_APPROVAL"
		return nil
	case "generate@1.0.0":
		s.test = s.inputs["plan"].test
		approved, err := decodeV4[ApprovedPlanOutput](s.inputs["plan"].output)
		if err != nil {
			return err
		}
		planOut, err := decodeV4[TestPlanOutput](approved.Plan)
		if err != nil {
			return err
		}
		if intelActiveV4(in, s.node.ID) {
			return s.launchIntelV4(ctx, in, comp, IntelligenceInput{Query: s.test.Target + " " + s.test.Method + " " + s.test.Path, Target: s.test.Target, Method: s.test.Method, Path: s.test.Path, Expected: s.test.Expected, Plan: &planOut, PlanDigest: approved.PlanDigest, ApprovalID: approved.ApprovalID, Decision: approved.Decision, ApprovedTest: &s.test})
		}
		out := SuiteOffline(planOut.Cases)
		s.Summary = out.Summary
		return s.persistV4(ctx, in, comp, out)
	case "http@1.0.0":
		s.test = s.inputs["tests"].test
		suite, err := decodeV4[TestSuiteOutput](s.inputs["tests"].output)
		if err != nil {
			return err
		}
		if !Executable(in.Execution, scenario, s.test) {
			out := BuildExecutionOutput(in.Execution, scenario, s.test, &suite, nil)
			s.Evidence = &Evidence{Verdict: out.Verdict}
			s.Summary = executionSummaryLine(out)
			return s.persistV4(ctx, in, comp, out)
		}
		if in.Execution != nil {
			timeout := 25
			if c := s.node.Config; c != nil && c.Timeout != nil {
				timeout = *c.Timeout
			}
			actx := workflow.WithStartToCloseTimeout(ctx, 30*time.Second)
			s.future = workflow.ExecuteActivity(actx, JobActivity, JobInput{Run: in.Binding.Run, Plan: in.Binding.Plan, Node: s.node.ID, Test: s.test, Timeout: timeout})
		} else {
			s.future = workflow.ExecuteActivity(ctx, CheckV1, s.test)
		}
		s.kind = "exec"
		s.State = "RUNNING"
		return nil
	case "condition@1.0.0":
		source := s.inputs["result"]
		s.test = source.test
		out, err := decodeV4[ExecutionOutput](source.output)
		if err != nil {
			return err
		}
		s.selected = "fail"
		if out.Verdict == VerdictPass {
			s.selected = "pass"
		}
		s.Summary = source.Summary
		s.Evidence = source.Evidence
		s.output = source.output
		s.digest = source.digest
		return s.persistRawV4(ctx, in, comp)
	case "triage@1.0.0":
		source := s.inputs["result"]
		s.test = source.test
		s.Evidence = source.Evidence
		execOut, err := decodeV4[ExecutionOutput](source.output)
		if err != nil {
			return err
		}
		actual := 0
		if execOut.Executed != nil {
			actual = execOut.Executed.ActualStatus
		}
		if intelActiveV4(in, s.node.ID) {
			return s.launchIntelV4(ctx, in, comp, IntelligenceInput{Query: s.test.Target + " " + s.test.Method + " " + s.test.Path, Target: s.test.Target, Method: s.test.Method, Path: s.test.Path, Expected: s.test.Expected, Actual: actual, Verdict: execOut.Verdict, Execution: &execOut, ExecutionDigest: source.digest})
		}
		s.ExecutionID = runID + "/" + s.node.ID + "/1"
		s.future = workflow.ExecuteActivity(ctx, RegistryActivity, TriageInput{
			Binding: in.Binding, Node: s.node.ID,
			Check: TriageCheck{Actual: actual, Expected: s.test.Expected, Verdict: execOut.Verdict},
		})
		s.kind = "triage"
		s.State = "RUNNING"
		return nil
	case "report@1.0.0":
		resultNode := s.inputs["result"]
		analysisNode := s.inputs["analysis"]
		s.test = resultNode.test
		s.Evidence = resultNode.Evidence
		execOut, err := decodeV4[ExecutionOutput](resultNode.output)
		if err != nil {
			return err
		}
		analysisOut, err := decodeV4[AnalysisOutput](analysisNode.output)
		if err != nil {
			return err
		}
		if intelActiveV4(in, s.node.ID) {
			return s.launchIntelV4(ctx, in, comp, IntelligenceInput{Query: s.test.Target + " " + s.test.Method + " " + s.test.Path, Target: s.test.Target, Method: s.test.Method, Path: s.test.Path, Expected: s.test.Expected, Actual: actualOf(execOut), Verdict: execOut.Verdict, Analysis: analysisOut.Summary, Execution: &execOut, ExecutionDigest: resultNode.digest, ExecutionNode: resultNode.node.ID, AnalysisResult: &analysisOut, AnalysisDigest: analysisNode.digest, AnalysisNode: analysisNode.node.ID})
		}
		out := ReportOffline("Run report", execOut, resultNode.node.ID, resultNode.digest, analysisOut, analysisNode.node.ID, analysisNode.digest)
		s.Summary = out.Summary
		return s.persistV4(ctx, in, comp, out)
	default:
		if s.def == nil {
			return temporal.NewNonRetryableApplicationError("unknown fixture component", "InvalidGraph", nil)
		}
		inputs := map[string]json.RawMessage{}
		for port := range s.def.Inputs {
			parent := s.inputs[port]
			if parent == nil || len(parent.output) == 0 {
				return temporal.NewNonRetryableApplicationError("missing custom step input: "+port, "InvalidInput", nil)
			}
			inputs[port] = parent.output
		}
		return s.launchIntelV4(ctx, in, comp, IntelligenceInput{Query: s.def.Name, Inputs: inputs, StepTitle: s.def.Name})
	}
}

func actualOf(exec ExecutionOutput) int {
	if exec.Executed != nil {
		return exec.Executed.ActualStatus
	}
	return 0
}

func executionSummaryLine(out ExecutionOutput) string {
	return fmt.Sprintf("Verdict %s: %d passed, %d failed, %d not executed.", out.Verdict, out.Summary.Passed, out.Summary.Failed, out.Summary.NotExecuted)
}

func (s *v4step) launchIntelV4(ctx workflow.Context, in DAGInput, comp steps.Component, input IntelligenceInput) error {
	input.Binding = in.Binding
	input.Node = s.node.ID
	input.Schema = comp.OutputSchema
	input.StepType = comp.StepType
	if s.def != nil {
		input.SchemaRaw = s.def.Schema
		input.StepTitle = s.def.Name
	}
	if pin, ok := in.Agents[s.node.ID]; ok {
		input.AgentVersion = pin.AgentVersion
		input.StepType = pin.StepType
		if pin.Agent != "" {
			input.Agent = pin.Agent
		}
	}
	startToClose := modelStartToClose
	if cfg := s.node.Config; cfg != nil && cfg.Timeout != nil && (s.node.Component == "http@1.0.0" || s.node.Component == "triage@1.0.0") {
		startToClose = time.Duration(*cfg.Timeout) * time.Second
	}
	heartbeat := modelHeartbeat
	if startToClose/3 < heartbeat {
		heartbeat = startToClose / 3
	}
	if heartbeat < time.Second {
		heartbeat = time.Second
	}
	actx := workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		StartToCloseTimeout:    startToClose,
		ScheduleToCloseTimeout: modelScheduleToClose,
		HeartbeatTimeout:       heartbeat,
		RetryPolicy:            &temporal.RetryPolicy{MaximumAttempts: 3},
	})
	s.schema = comp.OutputSchema
	s.stepType = input.StepType
	s.kind = "intel"
	s.future = workflow.ExecuteActivity(actx, IntelligenceActivity, input)
	s.State = "RUNNING"
	return nil
}

// persistV4 marshals a deterministic typed output and schedules the persist
// activity; the node completes when the activity confirms the digest.
func (s *v4step) persistV4(ctx workflow.Context, in DAGInput, comp steps.Component, output any) error {
	raw, err := json.Marshal(output)
	if err != nil {
		return err
	}
	s.output = raw
	return s.persistRawV4(ctx, in, comp)
}

func (s *v4step) persistRawV4(ctx workflow.Context, in DAGInput, comp steps.Component) error {
	if s.schema == "" {
		s.schema = comp.OutputSchema
	}
	if s.stepType == "" {
		s.stepType = comp.StepType
	}
	s.kind = "persist"
	s.future = workflow.ExecuteActivity(ctx, StepPersistActivity, StepPersistInput{
		Binding: in.Binding, Node: s.node.ID, StepType: s.stepType, Schema: s.schema, Output: s.output,
	})
	s.State = "RUNNING"
	return nil
}

func (s *v4step) startMergeV4(ctx workflow.Context, in DAGInput, runID, digest string) error {
	comp, err := s.catalogStep()
	if err != nil {
		return err
	}
	var settled []*v4step
	for _, port := range []string{"left", "right"} {
		parent := s.inputs[port]
		if parent == nil {
			return temporal.NewNonRetryableApplicationError("missing merge input", "InvalidInput", nil)
		}
		switch parent.State {
		case "SKIPPED":
			continue
		case "SUCCEEDED":
			settled = append(settled, parent)
		case "FAILED", "BLOCKED", "CANCELLED":
			s.State = "BLOCKED"
			return nil
		default:
			return nil
		}
	}
	if len(settled) == 0 {
		s.State = "SKIPPED"
		return nil
	}
	if len(settled) == 1 {
		s.test = settled[0].test
		s.Summary = settled[0].Summary
		s.Evidence = settled[0].Evidence
		s.output = settled[0].output
		s.digest = settled[0].digest
		return s.persistRawV4(ctx, in, comp)
	}
	left, err := decodeV4[AnalysisOutput](s.inputs["left"].output)
	if err != nil {
		return err
	}
	right, err := decodeV4[AnalysisOutput](s.inputs["right"].output)
	if err != nil {
		return err
	}
	s.test = s.inputs["left"].test
	out := MergeAnalyses(left, right, s.inputs["left"].node.ID, s.inputs["right"].node.ID)
	if len(out.Summary) > 8192 {
		out.Summary = truncateRunes(out.Summary, 8192)
	}
	s.Summary = out.Summary
	return s.persistV4(ctx, in, comp, out)
}

func (s *v4step) finishV4(ctx workflow.Context, in DAGInput, runID, digest, scenario string) error {
	comp, err := s.catalogStep()
	if err != nil {
		return err
	}
	switch s.kind {
	case "intel":
		var r IntelligenceResult
		if err := s.future.Get(ctx, &r); err != nil {
			return err
		}
		if r.Agent == "" || r.Digest == "" || r.Provider == "" || r.Model == "" || len(r.Summary) == 0 || len(r.Summary) > 4096 || len(r.Output) == 0 {
			return temporal.NewNonRetryableApplicationError("invalid intelligence output", "InvalidOutput", nil)
		}
		if s.def != nil {
			if err := steps.ValidateRaw(s.def.Schema, r.Output); err != nil {
				return temporal.NewNonRetryableApplicationError(err.Error(), "InvalidOutput", nil)
			}
		} else if err := steps.Validate(comp.OutputSchema, r.Output); err != nil {
			return temporal.NewNonRetryableApplicationError(err.Error(), "InvalidOutput", nil)
		}
		// Keep the raw typed output in workflow state only; the status report
		// (persisted on every state transition) carries provenance and summary,
		// not the payload, which is stored as an expiring step artifact.
		status := r
		status.Output = nil
		s.Intelligence = &status
		s.Summary = r.Summary
		s.output = r.Output
		s.digest = r.Digest
		s.State = "SUCCEEDED"
		return nil
	case "persist":
		var pr StepPersistResult
		if err := s.future.Get(ctx, &pr); err != nil {
			return err
		}
		if pr.Digest == "" {
			return temporal.NewNonRetryableApplicationError("invalid persist result", "InvalidOutput", nil)
		}
		s.digest = pr.Digest
		if s.rejected {
			s.State = "SKIPPED"
		} else {
			s.State = "SUCCEEDED"
		}
		return nil
	case "exec":
		var evidence Evidence
		if err := s.future.Get(ctx, &evidence); err != nil {
			return err
		}
		if evidence.BodyDigest == "" || (evidence.Verdict != VerdictPass && evidence.Verdict != VerdictFail) || (evidence.Actual == s.test.Expected) != (evidence.Verdict == VerdictPass) {
			return temporal.NewNonRetryableApplicationError("invalid HTTP evidence", "InvalidOutput", nil)
		}
		s.Evidence = &evidence
		suite, err := decodeV4[TestSuiteOutput](s.inputs["tests"].output)
		if err != nil {
			return err
		}
		out := BuildExecutionOutput(in.Execution, scenario, s.test, &suite, &evidence)
		s.Summary = executionSummaryLine(out)
		return s.persistV4(ctx, in, comp, out)
	case "triage":
		var summary string
		if err := s.future.Get(ctx, &summary); err != nil {
			return err
		}
		summary = strings.TrimSpace(summary)
		if summary == "" {
			return temporal.NewNonRetryableApplicationError("invalid triage output", "InvalidOutput", nil)
		}
		verdict := VerdictFail
		if s.Evidence != nil && s.Evidence.Verdict != "" {
			verdict = s.Evidence.Verdict
		}
		out := AnalysisOffline(verdict, summary, nil, nil, nil)
		s.Summary = out.Summary
		return s.persistV4(ctx, in, comp, out)
	default:
		return temporal.NewNonRetryableApplicationError("invalid step state", "InvalidConfig", nil)
	}
}

func (s *v4step) decideV4(ctx workflow.Context, in DAGInput) error {
	comp, err := s.catalogStep()
	if err != nil {
		return err
	}
	planNode := s.inputs["plan"]
	decision := s.Approval.Decision
	out := ApprovedPlanOutput{
		SchemaVersion: 1,
		ApprovalID:    s.Approval.ID,
		Decision:      decision,
		Test:          s.test,
		Plan:          planNode.output,
		PlanDigest:    planNode.digest,
	}
	if decision == "reject" {
		s.rejected = true
		s.Summary = "Plan rejected; dependent steps are skipped."
	} else {
		s.Summary = "Plan approved."
	}
	return s.persistV4(ctx, in, comp, out)
}
