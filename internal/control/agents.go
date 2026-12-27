package control

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"torveth/internal/fixture"
	"torveth/internal/graph"
)

// Workspace agents are data: instructions, a default model profile, tool
// grants, and an output schema, versioned immutably. They never execute
// user code. Publishing pins each agent-capable node's agent version and
// its resolved model (node override, else the agent version's default).

var agentStepTypes = map[string]bool{
	fixture.StepKnowledgeRetrieval: true,
	fixture.StepTestPlanCreator:    true,
	fixture.StepTestCaseCreator:    true,
	fixture.StepTestExecutor:       true,
	fixture.StepFailureAnalyzer:    true,
	fixture.StepReportWriter:       true,
}

// componentStepType maps graph components to the step type their agent serves.
// The HTTP executor is deterministic in this release and is not pinnable to a
// model agent; its built-in row exists so the catalog is complete.
var componentStepType = map[string]string{
	"retrieve@1.0.0": fixture.StepKnowledgeRetrieval,
	"planner@1.0.0":  fixture.StepTestPlanCreator,
	"generate@1.0.0": fixture.StepTestCaseCreator,
	"triage@1.0.0":   fixture.StepFailureAnalyzer,
	"report@1.0.0":   fixture.StepReportWriter,
}

var builtinAgents = []struct {
	key, stepType string
	tools         []string
}{
	{fixture.AgentKnowledgeRetriever, fixture.StepKnowledgeRetrieval, []string{"knowledge.query"}},
	{fixture.AgentTestPlanner, fixture.StepTestPlanCreator, []string{"knowledge.query", "model.complete"}},
	{fixture.AgentAPITestGenerator, fixture.StepTestCaseCreator, []string{"knowledge.query", "model.complete"}},
	{fixture.AgentFailureAnalysis, fixture.StepFailureAnalyzer, []string{"evidence.read", "knowledge.query", "model.complete"}},
	{fixture.AgentReport, fixture.StepReportWriter, []string{"evidence.read", "model.complete"}},
	{"test-executor", fixture.StepTestExecutor, []string{}},
}

func builtinKeyForStep(stepType string) string {
	for _, b := range builtinAgents {
		if b.stepType == stepType {
			return b.key
		}
	}
	return ""
}

func requiredToolsForStep(stepType string) []string {
	switch stepType {
	case fixture.StepKnowledgeRetrieval:
		return []string{"knowledge.query"}
	case fixture.StepTestPlanCreator, fixture.StepTestCaseCreator:
		return []string{"model.complete"}
	case fixture.StepFailureAnalyzer, fixture.StepReportWriter:
		return []string{"evidence.read", "model.complete"}
	}
	return nil
}

func agentVersionDigest(name, stepType string, version int, instructions, modelProfile string, tools []string, outputSchema json.RawMessage) string {
	sorted := append([]string{}, tools...)
	slices.Sort(sorted)
	if len(outputSchema) == 0 {
		outputSchema = json.RawMessage(`{}`)
	}
	raw, _ := json.Marshal(struct {
		Name         string          `json:"name"`
		StepType     string          `json:"step_type"`
		Version      int             `json:"version"`
		Instructions string          `json:"instructions"`
		ModelProfile string          `json:"model_profile"`
		Tools        []string        `json:"tools"`
		OutputSchema json.RawMessage `json:"output_schema"`
	}{name, stepType, version, instructions, modelProfile, sorted, outputSchema})
	return fmt.Sprintf("sha256:%x", sha256.Sum256(raw))
}

func ensureBuiltinAgents(q *request) error {
	for _, b := range builtinAgents {
		if _, err := q.tx.Exec(q, `INSERT INTO agents(workspace,name,step_type,builtin) VALUES($1,$2,$3,true) ON CONFLICT DO NOTHING`, q.workspace, b.key, b.stepType); err != nil {
			return err
		}
		var agentID string
		if err := q.tx.QueryRow(q, `SELECT id::text FROM agents WHERE workspace=$1 AND name=$2`, q.workspace, b.key).Scan(&agentID); err != nil {
			return err
		}
		toolsJSON, _ := json.Marshal(b.tools)
		digest := agentVersionDigest(b.key, b.stepType, 1, agentInstructions[b.key], "", b.tools, nil)
		if _, err := q.tx.Exec(q, `INSERT INTO agent_versions(workspace,agent,version,instructions,tools,output_schema,digest) VALUES($1,$2,1,$3,$4,'{}'::jsonb,$5) ON CONFLICT DO NOTHING`, q.workspace, agentID, agentInstructions[b.key], toolsJSON, digest); err != nil {
			return err
		}
	}
	return nil
}

func validAgentTools(tools []string) ([]string, bool) {
	out := []string{}
	seen := map[string]bool{}
	for _, t := range tools {
		if !allowedTools[t] || seen[t] {
			continue
		}
		seen[t] = true
		out = append(out, t)
	}
	slices.Sort(out)
	return out, len(out) == len(tools)
}

func validInstructions(s string) bool {
	n := utf8.RuneCountInString(strings.TrimSpace(s))
	return n >= 1 && n <= 4000
}

func validOutputSchema(raw json.RawMessage) bool {
	if len(raw) == 0 {
		return true
	}
	if len(raw) > 8192 {
		return false
	}
	var obj map[string]any
	return json.Unmarshal(raw, &obj) == nil && obj != nil
}

type agentVersionInput struct {
	Instructions string          `json:"instructions"`
	ModelProfile *string         `json:"model_profile"`
	Tools        []string        `json:"tools"`
	OutputSchema json.RawMessage `json:"output_schema"`
}

func (in *agentVersionInput) normalized() (tools []string, schema json.RawMessage, ok bool) {
	tools, ok = validAgentTools(in.Tools)
	if !ok {
		return nil, nil, false
	}
	schema = in.OutputSchema
	if len(schema) == 0 {
		schema = json.RawMessage(`{}`)
	}
	if !validOutputSchema(schema) {
		return nil, nil, false
	}
	return tools, schema, true
}

func profileExists(q *request, profileID string) bool {
	if profileID == "" {
		return true
	}
	var exists bool
	return q.tx.QueryRow(q, `SELECT EXISTS(SELECT 1 FROM model_profiles WHERE workspace=$1 AND id=$2)`, q.workspace, profileID).Scan(&exists) == nil && exists
}

func (a *API) agents(m *http.ServeMux) {
	m.HandleFunc("GET "+root+"/agents", a.wrap("viewer", func(q *request) (any, error) {
		if err := ensureBuiltinAgents(q); err != nil {
			return nil, err
		}
		return q.list(`SELECT a.id,a.name,a.step_type,a.builtin,
		 coalesce((SELECT jsonb_agg(v ORDER BY v.version) FROM (
		   SELECT av.id,av.version,av.instructions,coalesce(av.model_profile::text,'') AS model_profile,
		     mp.name AS model_profile_name, pr.name AS provider_name, av.tools, av.output_schema, av.digest, av.created_at
		   FROM agent_versions av
		   LEFT JOIN model_profiles mp ON mp.workspace=av.workspace AND mp.id=av.model_profile
		   LEFT JOIN model_providers pr ON pr.workspace=mp.workspace AND pr.id=mp.provider
		   WHERE av.workspace=a.workspace AND av.agent=a.id) v), '[]'::jsonb) AS versions
		 FROM agents a WHERE a.workspace=$1 ORDER BY a.builtin DESC, a.name`, q.workspace)
	}))
	m.HandleFunc("POST "+root+"/agents", a.wrap("editor", func(q *request) (any, error) {
		var in struct {
			Name     string `json:"name"`
			StepType string `json:"step_type"`
			agentVersionInput
		}
		if q.decode(&in) != nil || !validName(in.Name) || !validInstructions(in.Instructions) {
			return nil, invalid
		}
		if ok, err := validAgentStepType(q, in.StepType); err != nil {
			return nil, err
		} else if !ok {
			return nil, invalid
		}
		tools, schema, ok := in.normalized()
		if !ok {
			return nil, invalid
		}
		profileID := ""
		if in.ModelProfile != nil {
			profileID = *in.ModelProfile
			if !validID(profileID) || !profileExists(q, profileID) {
				return nil, invalid
			}
		}
		var exists bool
		if err := q.tx.QueryRow(q, `SELECT EXISTS(SELECT 1 FROM agents WHERE workspace=$1 AND name=$2)`, q.workspace, in.Name).Scan(&exists); err != nil {
			return nil, err
		}
		if exists {
			return nil, conflict
		}
		agentID := uuid.NewString()
		if _, err := q.tx.Exec(q, `INSERT INTO agents(workspace,id,name,step_type) VALUES($1,$2,$3,$4)`, q.workspace, agentID, in.Name, in.StepType); err != nil {
			return nil, err
		}
		toolsJSON, _ := json.Marshal(tools)
		digest := agentVersionDigest(in.Name, in.StepType, 1, in.Instructions, profileID, tools, schema)
		var profileArg any
		if profileID != "" {
			profileArg = profileID
		}
		versionID := uuid.NewString()
		if _, err := q.tx.Exec(q, `INSERT INTO agent_versions(workspace,id,agent,version,instructions,model_profile,tools,output_schema,digest) VALUES($1,$2,$3,1,$4,$5,$6,$7,$8)`, q.workspace, versionID, agentID, in.Instructions, profileArg, toolsJSON, schema, digest); err != nil {
			return nil, err
		}
		return object{"id": agentID, "version_id": versionID, "version": 1, "digest": digest}, q.audit("agent.create", agentID)
	}))
	m.HandleFunc("POST "+root+"/agents/{id}/versions", a.wrap("editor", func(q *request) (any, error) {
		id := q.PathValue("id")
		var in agentVersionInput
		if !validID(id) || q.decode(&in) != nil || !validInstructions(in.Instructions) {
			return nil, invalid
		}
		tools, schema, ok := in.normalized()
		if !ok {
			return nil, invalid
		}
		profileID := ""
		if in.ModelProfile != nil {
			profileID = *in.ModelProfile
			if !validID(profileID) || !profileExists(q, profileID) {
				return nil, invalid
			}
		}
		var name, stepType string
		var maxVersion int
		err := q.tx.QueryRow(q, `SELECT a.name,a.step_type,coalesce(max(av.version),0) FROM agents a LEFT JOIN agent_versions av ON av.workspace=a.workspace AND av.agent=a.id WHERE a.workspace=$1 AND a.id=$2 GROUP BY a.name,a.step_type`, q.workspace, id).Scan(&name, &stepType, &maxVersion)
		if err != nil {
			return nil, missing
		}
		toolsJSON, _ := json.Marshal(tools)
		digest := agentVersionDigest(name, stepType, maxVersion+1, in.Instructions, profileID, tools, schema)
		var profileArg any
		if profileID != "" {
			profileArg = profileID
		}
		versionID := uuid.NewString()
		if _, err := q.tx.Exec(q, `INSERT INTO agent_versions(workspace,id,agent,version,instructions,model_profile,tools,output_schema,digest) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, q.workspace, versionID, id, maxVersion+1, in.Instructions, profileArg, toolsJSON, schema, digest); err != nil {
			return nil, err
		}
		return object{"id": versionID, "version": maxVersion + 1, "digest": digest}, q.audit("agent.version.create", versionID)
	}))
	m.HandleFunc("POST "+root+"/agents/{id}/duplicate", a.wrap("editor", func(q *request) (any, error) {
		id := q.PathValue("id")
		var in struct {
			Name string `json:"name"`
		}
		if !validID(id) || q.decode(&in) != nil || !validName(in.Name) {
			return nil, invalid
		}
		var stepType, instructions, profileID string
		var toolsJSON, schema json.RawMessage
		err := q.tx.QueryRow(q, `SELECT a.step_type,av.instructions,coalesce(av.model_profile::text,''),av.tools,av.output_schema
			FROM agents a JOIN agent_versions av ON av.workspace=a.workspace AND av.agent=a.id
			WHERE a.workspace=$1 AND a.id=$2 ORDER BY av.version DESC LIMIT 1`, q.workspace, id).Scan(&stepType, &instructions, &profileID, &toolsJSON, &schema)
		if err != nil {
			return nil, missing
		}
		var exists bool
		if err := q.tx.QueryRow(q, `SELECT EXISTS(SELECT 1 FROM agents WHERE workspace=$1 AND name=$2)`, q.workspace, in.Name).Scan(&exists); err != nil {
			return nil, err
		}
		if exists {
			return nil, conflict
		}
		var tools []string
		_ = json.Unmarshal(toolsJSON, &tools)
		agentID := uuid.NewString()
		if _, err := q.tx.Exec(q, `INSERT INTO agents(workspace,id,name,step_type) VALUES($1,$2,$3,$4)`, q.workspace, agentID, in.Name, stepType); err != nil {
			return nil, err
		}
		digest := agentVersionDigest(in.Name, stepType, 1, instructions, profileID, tools, schema)
		var profileArg any
		if profileID != "" {
			profileArg = profileID
		}
		versionID := uuid.NewString()
		if _, err := q.tx.Exec(q, `INSERT INTO agent_versions(workspace,id,agent,version,instructions,model_profile,tools,output_schema,digest) VALUES($1,$2,$3,1,$4,$5,$6,$7,$8)`, q.workspace, versionID, agentID, instructions, profileArg, toolsJSON, schema, digest); err != nil {
			return nil, err
		}
		return object{"id": agentID, "version_id": versionID, "version": 1, "digest": digest}, q.audit("agent.duplicate", agentID)
	}))
}

// resolveAgentPins pins every agent-capable node's agent version and
// resolved model profile (node override wins over the agent default).
// It is called only from publish, inside the publish transaction.
func resolveAgentPins(q *request, nodes []graph.Node) (map[string]fixture.AgentPin, error) {
	if err := ensureBuiltinAgents(q); err != nil {
		return nil, err
	}
	if err := ensureBuiltinStepTypes(q); err != nil {
		return nil, err
	}
	pins := map[string]fixture.AgentPin{}
	for _, node := range nodes {
		stepType, pinnable := componentStepType[node.Component]
		custom := false
		if !pinnable {
			if err := q.tx.QueryRow(q, `SELECT step_type FROM step_types WHERE workspace=$1 AND ref=$2 AND builtin=false`, q.workspace, node.Component).Scan(&stepType); err != nil {
				continue
			}
			custom = true
		}
		var versionID, override string
		if node.Config != nil {
			versionID = node.Config.AgentVersion
			override = node.Config.ModelProfile
		}
		if custom && versionID == "" {
			return nil, problem{400, fmt.Sprintf("node %q is a custom step type and must select an agent version", node.ID)}
		}
		pin := fixture.AgentPin{StepType: stepType}
		var agentName, defaultProfile string
		if versionID != "" {
			err := q.tx.QueryRow(q, `SELECT av.id::text,av.digest,coalesce(av.model_profile::text,''),a.name,a.step_type
				FROM agent_versions av JOIN agents a ON a.workspace=av.workspace AND a.id=av.agent
				WHERE av.workspace=$1 AND av.id=$2`, q.workspace, versionID).Scan(&pin.AgentVersion, &pin.AgentDigest, &defaultProfile, &agentName, &pin.StepType)
			if err != nil {
				return nil, problem{400, fmt.Sprintf("node %q selects an unknown agent version", node.ID)}
			}
			if pin.StepType != stepType {
				return nil, problem{400, fmt.Sprintf("node %q selects a %s agent, but this step is %s", node.ID, pin.StepType, stepType)}
			}
		} else {
			builtin := builtinKeyForStep(stepType)
			err := q.tx.QueryRow(q, `SELECT av.id::text,av.digest,coalesce(av.model_profile::text,''),a.name,a.step_type
				FROM agent_versions av JOIN agents a ON a.workspace=av.workspace AND a.id=av.agent
				WHERE av.workspace=$1 AND a.name=$2 ORDER BY av.version DESC LIMIT 1`, q.workspace, builtin).Scan(&pin.AgentVersion, &pin.AgentDigest, &defaultProfile, &agentName, &pin.StepType)
			if err != nil {
				return nil, fmt.Errorf("seed built-in agent for node %q: %w", node.ID, err)
			}
		}
		pin.Agent = agentName
		profileID := override
		if profileID == "" {
			profileID = defaultProfile
		}
		resolvedKind := ""
		if profileID != "" {
			var providerName, model, kind string
			var hasCred, credRevoked bool
			err := q.tx.QueryRow(q, `SELECT pr.name,mp.model,pr.kind,c.id IS NOT NULL,coalesce(c.revoked,false)
				FROM model_profiles mp JOIN model_providers pr ON pr.workspace=mp.workspace AND pr.id=mp.provider
				LEFT JOIN credentials c ON c.workspace=mp.workspace AND c.id=mp.credential
				WHERE mp.workspace=$1 AND mp.id=$2`, q.workspace, profileID).Scan(&providerName, &model, &kind, &hasCred, &credRevoked)
			if err != nil {
				return nil, problem{400, fmt.Sprintf("node %q references an unknown model profile", node.ID)}
			}
			if kind != "offline" && (!hasCred || credRevoked) {
				return nil, problem{400, fmt.Sprintf("node %q model profile needs an active credential for its remote provider", node.ID)}
			}
			pin.Profile, pin.Provider, pin.Model = profileID, providerName, model
			resolvedKind = kind
		}
		if custom {
			if profileID == "" {
				return nil, problem{400, fmt.Sprintf("node %q is a custom step type and needs a model profile", node.ID)}
			}
			if resolvedKind == "offline" {
				return nil, problem{400, fmt.Sprintf("node %q is a custom step type and needs a remote model provider", node.ID)}
			}
		}
		pins[node.ID] = pin
	}
	return pins, nil
}
