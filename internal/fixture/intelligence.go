package fixture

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
}

type IntelligenceResult struct {
	Agent        string     `json:"agent"`
	AgentVersion string     `json:"agent_version,omitempty"`
	StepType     string     `json:"step_type,omitempty"`
	Provider     string     `json:"provider"`
	Model        string     `json:"model"`
	Summary      string     `json:"summary"`
	Citations    []Citation `json:"citations"`
	InputTokens  int        `json:"input_tokens"`
	OutputTokens int        `json:"output_tokens"`
	Digest       string     `json:"digest"`
}
