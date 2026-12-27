// Package steps is the canonical catalog of Torveth workflow components,
// their typed ports, and the versioned output schemas each step produces.
// The workflow compiler and the Control Plane catalog endpoint both read it.
package steps

// CatalogVersion versions the catalog response served by the Control Plane.
const CatalogVersion = "torveth.steps/v1"

// Ports are the named, typed inputs and outputs of a component.
type Ports struct {
	Inputs  map[string]string
	Outputs map[string]string
}

// Component describes one closed-catalog workflow step.
type Component struct {
	Ref          string            `json:"ref"`
	Name         string            `json:"name"`
	Description  string            `json:"description"`
	StepType     string            `json:"step_type"`
	Inputs       map[string]string `json:"inputs"`
	Outputs      map[string]string `json:"outputs"`
	OutputSchema string            `json:"output_schema"`
	AgentCapable bool              `json:"agent_capable"`
	Timeout      bool              `json:"timeout"`
}

// Step types. The agent step types match fixture.Step* and agents.step_type.
const (
	StepSpec            = "spec"
	StepContextFilter   = "context-filter"
	StepApproval        = "approval"
	StepCondition       = "condition"
	StepMerge           = "merge"
	StepKnowledge       = "knowledge-retrieval"
	StepTestPlanCreator = "test-plan-creator"
	StepTestCaseCreator = "test-case-creator"
	StepTestExecutor    = "test-executor"
	StepFailureAnalyzer = "failure-analyzer"
	StepReportWriter    = "report-writer"
)

var components = []Component{
	{
		Ref: "spec@1.0.0", Name: "API spec", Description: "Read the run's requirements text or OpenAPI document as a typed spec.",
		StepType: StepSpec, Inputs: map[string]string{}, Outputs: map[string]string{"spec": "Spec"}, OutputSchema: "spec-v1",
	},
	{
		Ref: "retrieve@1.0.0", Name: "Retrieve context", Description: "Retrieve cited knowledge for the spec.",
		StepType: StepKnowledge, Inputs: map[string]string{"spec": "Spec"}, Outputs: map[string]string{"context": "Context"}, OutputSchema: "context-v1",
		AgentCapable: true,
	},
	{
		Ref: "filter@1.0.0", Name: "Filter context", Description: "Narrow the retrieved context before planning.",
		StepType: StepContextFilter, Inputs: map[string]string{"context": "Context"}, Outputs: map[string]string{"context": "Context"}, OutputSchema: "context-v1",
	},
	{
		Ref: "planner@1.0.0", Name: "Plan tests", Description: "Create a typed test plan from the spec and context.",
		StepType: StepTestPlanCreator, Inputs: map[string]string{"spec": "Spec", "context": "Context"}, Outputs: map[string]string{"plan": "TestPlan"}, OutputSchema: "test-plan-v1",
		AgentCapable: true,
	},
	{
		Ref: "approval@1.0.0", Name: "Review plan", Description: "Human approval gate; pins the request the executor may run.",
		StepType: StepApproval, Inputs: map[string]string{"plan": "TestPlan"}, Outputs: map[string]string{"approved": "ApprovedPlan"}, OutputSchema: "approved-plan-v1",
	},
	{
		Ref: "generate@1.0.0", Name: "Generate tests", Description: "Create typed test cases from the approved plan.",
		StepType: StepTestCaseCreator, Inputs: map[string]string{"plan": "ApprovedPlan"}, Outputs: map[string]string{"tests": "TestSuite"}, OutputSchema: "test-suite-v1",
		AgentCapable: true,
	},
	{
		Ref: "http@1.0.0", Name: "Run HTTP test", Description: "Execute only the approved GET request; other cases are not executed.",
		StepType: StepTestExecutor, Inputs: map[string]string{"tests": "TestSuite"}, Outputs: map[string]string{"result": "TestResult"}, OutputSchema: "execution-v1",
		AgentCapable: true, Timeout: true,
	},
	{
		Ref: "condition@1.0.0", Name: "Branch on test verdict", Description: "Route the execution result on its verdict.",
		StepType: StepCondition, Inputs: map[string]string{"result": "TestResult"}, Outputs: map[string]string{"pass": "TestResult", "fail": "TestResult"}, OutputSchema: "execution-v1",
	},
	{
		Ref: "triage@1.0.0", Name: "Triage result", Description: "Analyze the execution result as a typed analysis.",
		StepType: StepFailureAnalyzer, Inputs: map[string]string{"result": "TestResult"}, Outputs: map[string]string{"analysis": "Analysis"}, OutputSchema: "analysis-v1",
		AgentCapable: true, Timeout: true,
	},
	{
		Ref: "merge@1.0.0", Name: "Merge analyses", Description: "Combine two analyses into one typed analysis.",
		StepType: StepMerge, Inputs: map[string]string{"left": "Analysis", "right": "Analysis"}, Outputs: map[string]string{"analysis": "Analysis"}, OutputSchema: "analysis-v1",
	},
	{
		Ref: "report@1.0.0", Name: "Summarize results", Description: "Write the typed run report from the result and analysis.",
		StepType: StepReportWriter, Inputs: map[string]string{"result": "TestResult", "analysis": "Analysis"}, Outputs: map[string]string{}, OutputSchema: "report-v1",
		AgentCapable: true,
	},
}

var stepSchemas = map[string]string{
	StepSpec:            "spec-v1",
	StepContextFilter:   "context-v1",
	StepApproval:        "approved-plan-v1",
	StepCondition:       "execution-v1",
	StepMerge:           "analysis-v1",
	StepKnowledge:       "context-v1",
	StepTestPlanCreator: "test-plan-v1",
	StepTestCaseCreator: "test-suite-v1",
	StepTestExecutor:    "execution-v1",
	StepFailureAnalyzer: "analysis-v1",
	StepReportWriter:    "report-v1",
}

var stepTitles = map[string]string{
	StepSpec:            "API spec",
	StepContextFilter:   "Filter context",
	StepApproval:        "Approval",
	StepCondition:       "Condition",
	StepMerge:           "Merge",
	StepKnowledge:       "Knowledge retrieval",
	StepTestPlanCreator: "Test plan creator",
	StepTestCaseCreator: "Test case creator",
	StepTestExecutor:    "Test executor",
	StepFailureAnalyzer: "Failure analyzer",
	StepReportWriter:    "Report writer",
}

// All returns a copy of the closed component catalog.
func All() []Component {
	out := make([]Component, len(components))
	for i, c := range components {
		out[i] = c
		out[i].Inputs = copyPorts(c.Inputs)
		out[i].Outputs = copyPorts(c.Outputs)
	}
	return out
}

func copyPorts(in map[string]string) map[string]string {
	out := make(map[string]string, len(in))
	for k, v := range in {
		out[k] = v
	}
	return out
}

// Find looks up a component by its reference, e.g. "planner@1.0.0".
func Find(ref string) (Component, bool) {
	for _, c := range components {
		if c.Ref == ref {
			return c, true
		}
	}
	return Component{}, false
}

// PortsFor returns the port descriptors for a component.
func PortsFor(ref string) (Ports, bool) {
	c, ok := Find(ref)
	if !ok {
		return Ports{}, false
	}
	return Ports{Inputs: copyPorts(c.Inputs), Outputs: copyPorts(c.Outputs)}, true
}

// SchemaForStepType returns the output schema name for a step type, or "".
func SchemaForStepType(stepType string) string { return stepSchemas[stepType] }

// StepTitle returns the human step type title.
func StepTitle(stepType string) string {
	if t := stepTitles[stepType]; t != "" {
		return t
	}
	return stepType
}

// SchemaVersion returns the schema version encoded in a name like "test-suite-v1".
func SchemaVersion(name string) int {
	for i := len(name) - 1; i >= 0; i-- {
		if name[i] == 'v' && i > 0 && name[i-1] == '-' {
			n := 0
			for _, r := range name[i+1:] {
				if r < '0' || r > '9' {
					return 0
				}
				n = n*10 + int(r-'0')
			}
			return n
		}
	}
	return 0
}

// StepTypes returns the distinct step types in catalog order.
func StepTypes() []string {
	seen := map[string]bool{}
	var out []string
	for _, c := range components {
		if !seen[c.StepType] {
			seen[c.StepType] = true
			out = append(out, c.StepType)
		}
	}
	return out
}
