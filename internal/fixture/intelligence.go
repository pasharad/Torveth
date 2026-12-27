package fixture

import (
	"encoding/json"
	"torveth/internal/steps"
)

// IntelligenceRef is an immutable, non-secret pointer to a model profile
// resolved by the Control Plane at run start. No credential values cross
// the workflow boundary.
type IntelligenceRef struct {
	Profile  string `json:"profile"`
	Provider string `json:"provider"`
	Model    string `json:"model"`
}

// AgentPin is the publish-time resolution for one agent-capable node: the
// agent version it selected and the model profile (node override, else the
// agent version's default) resolved for it. IDs and provider/model names
// only — never instructions or secrets. Part of the plan hash.
type AgentPin struct {
	Agent        string `json:"agent"`
	AgentVersion string `json:"agent_version"`
	AgentDigest  string `json:"agent_digest"`
	StepType     string `json:"step_type"`
	Profile      string `json:"profile,omitempty"`
	Provider     string `json:"provider,omitempty"`
	Model        string `json:"model,omitempty"`
}

// Step types an agent version can serve.
const (
	StepKnowledgeRetrieval = "knowledge-retrieval"
	StepTestPlanCreator    = "test-plan-creator"
	StepTestCaseCreator    = "test-case-creator"
	StepTestExecutor       = "test-executor"
	StepFailureAnalyzer    = "failure-analyzer"
	StepReportWriter       = "report-writer"
)

const IntelligenceActivity = "intelligence.agent.v1"

// Agents admitted by the Tool Gateway.
const (
	AgentKnowledgeRetriever = "knowledge-retriever"
	AgentTestPlanner        = "test-planner"
	AgentAPITestGenerator   = "api-test-generator"
	AgentFailureAnalysis    = "failure-analysis"
	AgentReport             = "report-agent"
)

type Citation struct {
	Source   string `json:"source"`
	Document string `json:"document"`
	Title    string `json:"title"`
	Version  string `json:"version"`
	Chunk    int    `json:"chunk"`
	Digest   string `json:"digest"`
	Excerpt  string `json:"excerpt"`
}

type IntelligenceInput struct {
	Binding      *Binding `json:",omitempty"`
	Node         string
	Agent        string
	AgentVersion string `json:",omitempty"`
	StepType     string `json:",omitempty"`
	Query        string
	Target       string
	Method       string
	Path         string
	Expected     int
	Actual       int
	Verdict      string
	Analysis     string
	// Typed step mode (RunDAGV4): Schema names the output JSON Schema and
	// the optional typed fields carry upstream structured outputs from the
	// graph so the next step receives them instead of prose.
	Schema          string           `json:",omitempty"`
	Spec            *SpecOutput      `json:",omitempty"`
	Context         *ContextOutput   `json:",omitempty"`
	Plan            *TestPlanOutput  `json:",omitempty"`
	PlanDigest      string           `json:",omitempty"`
	ApprovalID      string           `json:",omitempty"`
	Decision        string           `json:",omitempty"`
	ApprovedTest    *TestCase        `json:",omitempty"`
	Suite           *TestSuiteOutput `json:",omitempty"`
	Execution       *ExecutionOutput `json:",omitempty"`
	ExecutionDigest string           `json:",omitempty"`
	ExecutionNode   string           `json:",omitempty"`
	AnalysisNode    string           `json:",omitempty"`
	AnalysisResult  *AnalysisOutput  `json:"analysis_result,omitempty"`
	AnalysisDigest  string           `json:",omitempty"`
	// Custom step types (RunDAGV4) carry their snapshot schema and the
	// upstream outputs bound to their declared input ports.
	SchemaRaw json.RawMessage            `json:",omitempty"`
	StepTitle string                     `json:",omitempty"`
	Inputs    map[string]json.RawMessage `json:",omitempty"`
}

// StepTypeDef is the publish-time snapshot of a custom step type referenced
// by a version. It carries the admin-supplied output schema so published
// versions keep running after the type is edited, disabled or deleted.
type StepTypeDef struct {
	Ref        string            `json:"ref"`
	StepType   string            `json:"step_type"`
	Name       string            `json:"name"`
	SchemaName string            `json:"schema_name"`
	Schema     json.RawMessage   `json:"schema"`
	Inputs     map[string]string `json:"inputs,omitempty"`
	Outputs    map[string]string `json:"outputs,omitempty"`
}

type IntelligenceResult struct {
	Agent        string          `json:"agent"`
	AgentVersion string          `json:"agent_version,omitempty"`
	StepType     string          `json:"step_type,omitempty"`
	Provider     string          `json:"provider"`
	Model        string          `json:"model"`
	Summary      string          `json:"summary"`
	Citations    []Citation      `json:"citations"`
	InputTokens  int             `json:"input_tokens"`
	OutputTokens int             `json:"output_tokens"`
	Digest       string          `json:"digest"`
	Output       json.RawMessage `json:"output,omitempty"`
}

func (d StepTypeDef) component() steps.Component {
	return steps.Component{
		Ref: d.Ref, Name: d.Name, StepType: d.StepType, Inputs: d.Inputs, Outputs: d.Outputs,
		OutputSchema: d.SchemaName, AgentCapable: true,
	}
}
