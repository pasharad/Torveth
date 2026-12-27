package control

import (
	"encoding/json"
	"fmt"

	"github.com/google/uuid"
	"torveth/contracts"
	"torveth/internal/fixture"
	"torveth/internal/graph"
	"torveth/internal/steps"
)

func publish(q *request) (any, error) {
	var in struct {
		Revision  int
		Component string
		Config    json.RawMessage
	}
	if q.decode(&in) != nil || !validID(in.Component) || in.Revision < 1 {
		return nil, invalid
	}
	agent, err := q.resolve(in.Component)
	if err != nil {
		return nil, err
	}
	if len(in.Config) == 0 {
		in.Config = json.RawMessage(`{}`)
	}
	if agent.SDK == "1" {
		plugin, _, err := contracts.ParsePlugin(agent.Manifest.DescriptorJson)
		if err != nil || plugin.Kind != "agent" || plugin.Config.Validate(in.Config) != nil {
			return nil, problem{400, "expected an agent and valid plugin configuration"}
		}
	} else {
		var cfg map[string]any
		if json.Unmarshal(in.Config, &cfg) != nil || cfg == nil || len(cfg) != 0 {
			return nil, problem{400, "bundled agents have no configurable fields"}
		}
	}
	draft := q.PathValue("draft")
	var raw json.RawMessage
	err = q.tx.QueryRow(q, `SELECT graph FROM drafts WHERE workspace=$1 AND project=$2 AND id=$3 AND revision=$4 FOR SHARE`, q.workspace, q.project, draft, in.Revision).Scan(&raw)
	if err != nil {
		return nil, err
	}
	p, err := compileWorkspace(q, raw)
	if err != nil {
		return nil, err
	}
	hasSpec, hasReport := false, false
	for _, node := range p.Workflow.Nodes {
		switch node.Component {
		case "spec@1.0.0":
			hasSpec = true
		case "report@1.0.0":
			hasReport = true
		}
	}
	if !hasSpec || !hasReport {
		return nil, problem{400, "published workflows require at least one spec node and one report node"}
	}
	pins, err := resolveAgentPins(q, p.Workflow.Nodes)
	if err != nil {
		return nil, err
	}
	pinsJSON, _ := json.Marshal(pins)
	defs, err := snapshotStepTypes(q, p.Workflow.Nodes)
	if err != nil {
		return nil, err
	}
	defsJSON, _ := json.Marshal(defs)
	id := uuid.NewString()
	_, err = q.tx.Exec(q, "INSERT INTO versions(workspace,project,id,draft,revision,component,digest,graph,config,agent_pins,step_types) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)", q.workspace, q.project, id, draft, in.Revision, in.Component, p.Digest, p.Workflow, in.Config, pinsJSON, defsJSON)
	if err != nil {
		return nil, err
	}
	return object{"id": id, "digest": p.Digest, "agent_pins": pins}, q.audit("workflow.publish", id)
}

func versions(q *request) (any, error) {
	return q.list(`SELECT id,draft,revision,component,digest,graph,config,agent_pins FROM versions WHERE workspace=$1 AND project=$2 ORDER BY draft,revision`, q.workspace, q.project)
}

// snapshotStepTypes captures the definition of every custom step type a
// published graph references, so the version keeps running after the type is
// edited, disabled or deleted.
func snapshotStepTypes(q *request, nodes []graph.Node) (map[string]fixture.StepTypeDef, error) {
	out := map[string]fixture.StepTypeDef{}
	for _, node := range nodes {
		if _, ok := steps.Find(node.Component); ok {
			continue
		}
		if _, ok := out[node.Component]; ok {
			continue
		}
		var r stepTypeRow
		var inputs, outputs, schema []byte
		err := q.tx.QueryRow(q, `SELECT ref,step_type,name,description,inputs,outputs,schema_name,output_schema,enabled,builtin FROM step_types WHERE workspace=$1 AND ref=$2 AND builtin=false`, q.workspace, node.Component).
			Scan(&r.Ref, &r.StepType, &r.Name, &r.Description, &inputs, &outputs, &r.SchemaName, &schema, &r.Enabled, &r.Builtin)
		if err != nil {
			return nil, problem{400, fmt.Sprintf("node %q references an unknown step type", node.ID)}
		}
		_ = json.Unmarshal(inputs, &r.Inputs)
		_ = json.Unmarshal(outputs, &r.Outputs)
		out[node.Component] = fixture.StepTypeDef{Ref: r.Ref, StepType: r.StepType, Name: r.Name, SchemaName: r.SchemaName, Schema: json.RawMessage(schema), Inputs: r.Inputs, Outputs: r.Outputs}
	}
	return out, nil
}
