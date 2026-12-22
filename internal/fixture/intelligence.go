package fixture

// IntelligenceRef is an immutable, non-secret pointer to a model profile
// resolved by the Control Plane at run start. No credential values cross
// the workflow boundary.
type IntelligenceRef struct {
	Profile  string `json:"profile"`
	Provider string `json:"provider"`
	Model    string `json:"model"`
}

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
	Binding  *Binding `json:",omitempty"`
	Node     string
	Agent    string
	Query    string
	Target   string
	Method   string
	Path     string
	Expected int
	Actual   int
	Verdict  string
	Analysis string
}

type IntelligenceResult struct {
	Agent        string     `json:"agent"`
	Provider     string     `json:"provider"`
	Model        string     `json:"model"`
	Summary      string     `json:"summary"`
	Citations    []Citation `json:"citations"`
	InputTokens  int        `json:"input_tokens"`
	OutputTokens int        `json:"output_tokens"`
	Digest       string     `json:"digest"`
}
