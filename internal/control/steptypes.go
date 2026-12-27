package control

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"torveth/internal/graph"
	"torveth/internal/steps"
)

// Step types are workspace data. Built-ins are seeded from the Go catalog
// and can be enabled or disabled by admins; custom step types are
// agent-backed and carry an admin-supplied JSON Schema for their output.
// Disabling hides a type from the catalog and rejects new graph edits, while
// published versions keep their snapshot of custom definitions.

const stepTypesPath = "/v1/workspaces/{workspace}/step-types"

var (
	stepKeyPattern  = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,47}$`)
	stepPortPattern = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,31}$`)
	builtinStepType = func() map[string]bool {
		out := map[string]bool{}
		for _, t := range steps.StepTypes() {
			out[t] = true
		}
		return out
	}()
)

type stepTypeRow struct {
	Ref          string            `json:"ref"`
	StepType     string            `json:"step_type"`
	Name         string            `json:"name"`
	Description  string            `json:"description"`
	Inputs       map[string]string `json:"inputs"`
	Outputs      map[string]string `json:"outputs"`
	SchemaName   string            `json:"schema_name"`
	OutputSchema json.RawMessage   `json:"output_schema"`
	Enabled      bool              `json:"enabled"`
	Builtin      bool              `json:"builtin"`
}

func customSchemaName(key string) string { return "custom-" + key + "-v1" }

func (r stepTypeRow) component() steps.Component {
	if r.Builtin {
		if c, ok := steps.Find(r.Ref); ok {
			return c
		}
	}
	return steps.Component{
		Ref: r.Ref, Name: r.Name, Description: r.Description, StepType: r.StepType,
		Inputs: r.Inputs, Outputs: r.Outputs, OutputSchema: r.SchemaName, AgentCapable: true,
	}
}

func ensureBuiltinStepTypes(q *request) error {
	for _, c := range steps.All() {
		inputs, _ := json.Marshal(c.Inputs)
		outputs, _ := json.Marshal(c.Outputs)
		raw, ok := steps.SchemaRaw(c.OutputSchema)
		if !ok {
			return errors.New("missing embedded schema for " + c.Ref)
		}
		if _, err := q.tx.Exec(q, `INSERT INTO step_types(workspace,ref,step_type,name,description,inputs,outputs,schema_name,output_schema,enabled,builtin,created_by)
			VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,true,true,'builtin') ON CONFLICT DO NOTHING`,
			q.workspace, c.Ref, c.StepType, c.Name, c.Description, inputs, outputs, c.OutputSchema, string(raw)); err != nil {
			return err
		}
	}
	return nil
}

func loadStepTypes(q *request) ([]stepTypeRow, error) {
	rows, err := q.tx.Query(q, `SELECT ref,step_type,name,description,inputs,outputs,schema_name,output_schema,enabled,builtin FROM step_types WHERE workspace=$1 ORDER BY builtin DESC, name`, q.workspace)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []stepTypeRow
	for rows.Next() {
		var r stepTypeRow
		var inputs, outputs, schema []byte
		if err := rows.Scan(&r.Ref, &r.StepType, &r.Name, &r.Description, &inputs, &outputs, &r.SchemaName, &schema, &r.Enabled, &r.Builtin); err != nil {
			return nil, err
		}
		_ = json.Unmarshal(inputs, &r.Inputs)
		_ = json.Unmarshal(outputs, &r.Outputs)
		r.OutputSchema = schema
		out = append(out, r)
	}
	return out, rows.Err()
}

// workspaceStepCatalog returns the enabled step types as graph components
// and every step type row for the workspace.
func workspaceStepCatalog(q *request) (map[string]steps.Component, []stepTypeRow, error) {
	if err := ensureBuiltinStepTypes(q); err != nil {
		return nil, nil, err
	}
	rows, err := loadStepTypes(q)
	if err != nil {
		return nil, nil, err
	}
	components := map[string]steps.Component{}
	for _, r := range rows {
		if r.Enabled {
			components[r.Ref] = r.component()
		}
	}
	return components, rows, nil
}

func checkStepPorts(inputs, outputs map[string]string) error {
	if len(inputs) < 1 || len(inputs) > 16 {
		return problem{400, "step types need between 1 and 16 inputs"}
	}
	if len(outputs) != 1 {
		return problem{400, "step types need exactly one output port"}
	}
	check := func(ports map[string]string) error {
		for name, typ := range ports {
			if !stepPortPattern.MatchString(name) {
				return problem{400, "port names must be lowercase slugs of at most 32 characters"}
			}
			if strings.TrimSpace(typ) == "" || utf8.RuneCountInString(typ) > 64 {
				return problem{400, "port types must be non-empty and at most 64 characters"}
			}
		}
		return nil
	}
	if err := check(inputs); err != nil {
		return err
	}
	return check(outputs)
}

func validateStepType(key, name, description string, inputs, outputs map[string]string, schemaRaw json.RawMessage) error {
	if !stepKeyPattern.MatchString(key) {
		return problem{400, "key must be a lowercase slug of at most 48 characters"}
	}
	if builtinStepType[key] {
		return problem{400, "key conflicts with a built-in step type"}
	}
	if _, ok := steps.Find(key + "@1.0.0"); ok {
		return problem{400, "key conflicts with a built-in step component"}
	}
	if steps.Known(customSchemaName(key)) {
		return problem{400, "key conflicts with a built-in output schema"}
	}
	if !validName(name) || utf8.RuneCountInString(description) > 500 {
		return problem{400, "name is required and description must be at most 500 characters"}
	}
	if err := checkStepPorts(inputs, outputs); err != nil {
		return err
	}
	if len(schemaRaw) == 0 || schemaRaw[0] != '{' {
		return problem{400, "output_schema must be a JSON Schema object"}
	}
	if err := steps.ValidSchema(schemaRaw); err != nil {
		return problem{400, "output_schema: " + err.Error()}
	}
	return nil
}

func (a *API) stepTypes(m *http.ServeMux) {
	m.HandleFunc("GET "+stepTypesPath, a.wrap("admin", func(q *request) (any, error) {
		if err := ensureBuiltinStepTypes(q); err != nil {
			return nil, err
		}
		return q.list(`SELECT ref,step_type,name,description,inputs,outputs,schema_name,output_schema,enabled,builtin FROM step_types WHERE workspace=$1 ORDER BY builtin DESC, name`, q.workspace)
	}))
	m.HandleFunc("POST "+stepTypesPath, a.wrap("admin", func(q *request) (any, error) {
		var in struct {
			Key          string
			Name         string
			Description  string
			Inputs       map[string]string
			Outputs      map[string]string
			OutputSchema json.RawMessage `json:"output_schema"`
		}
		if q.decode(&in) != nil {
			return nil, invalid
		}
		if err := validateStepType(in.Key, in.Name, in.Description, in.Inputs, in.Outputs, in.OutputSchema); err != nil {
			return nil, err
		}
		inputs, _ := json.Marshal(in.Inputs)
		outputs, _ := json.Marshal(in.Outputs)
		ref := in.Key + "@1.0.0"
		if _, err := q.tx.Exec(q, `INSERT INTO step_types(workspace,ref,step_type,name,description,inputs,outputs,schema_name,output_schema,enabled,builtin,created_by)
			VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,true,false,$10)`,
			q.workspace, ref, in.Key, in.Name, strings.TrimSpace(in.Description), inputs, outputs, customSchemaName(in.Key), string(in.OutputSchema), q.actor); err != nil {
			return nil, err
		}
		return object{"ref": ref}, q.audit("step-type.create", ref)
	}))
	m.HandleFunc("PUT "+stepTypesPath+"/{ref}", a.wrap("admin", func(q *request) (any, error) {
		ref := q.PathValue("ref")
		var in struct {
			Name         string
			Description  string
			Inputs       map[string]string
			Outputs      map[string]string
			OutputSchema json.RawMessage `json:"output_schema"`
		}
		if q.decode(&in) != nil {
			return nil, invalid
		}
		var key string
		var builtin bool
		if err := q.tx.QueryRow(q, `SELECT step_type,builtin FROM step_types WHERE workspace=$1 AND ref=$2`, q.workspace, ref).Scan(&key, &builtin); err != nil {
			return nil, err
		}
		if builtin {
			return nil, problem{409, "built-in step types only support enable or disable"}
		}
		if err := validateStepType(key, in.Name, in.Description, in.Inputs, in.Outputs, in.OutputSchema); err != nil {
			return nil, err
		}
		inputs, _ := json.Marshal(in.Inputs)
		outputs, _ := json.Marshal(in.Outputs)
		if _, err := q.tx.Exec(q, `UPDATE step_types SET name=$3,description=$4,inputs=$5,outputs=$6,output_schema=$7,updated_at=now() WHERE workspace=$1 AND ref=$2`,
			q.workspace, ref, in.Name, strings.TrimSpace(in.Description), inputs, outputs, string(in.OutputSchema)); err != nil {
			return nil, err
		}
		return object{"ref": ref}, q.audit("step-type.update", ref)
	}))
	m.HandleFunc("PUT "+stepTypesPath+"/{ref}/enabled", a.wrap("admin", func(q *request) (any, error) {
		ref := q.PathValue("ref")
		var in struct {
			Enabled *bool `json:"enabled"`
		}
		if q.decode(&in) != nil || in.Enabled == nil {
			return nil, invalid
		}
		tag, err := q.tx.Exec(q, `UPDATE step_types SET enabled=$3,updated_at=now() WHERE workspace=$1 AND ref=$2`, q.workspace, ref, *in.Enabled)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() != 1 {
			return nil, missing
		}
		return object{"ref": ref, "enabled": *in.Enabled}, q.audit("step-type.enabled", ref)
	}))
	m.HandleFunc("DELETE "+stepTypesPath+"/{ref}", a.wrap("admin", func(q *request) (any, error) {
		ref := q.PathValue("ref")
		var builtin bool
		if err := q.tx.QueryRow(q, `SELECT builtin FROM step_types WHERE workspace=$1 AND ref=$2`, q.workspace, ref).Scan(&builtin); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, missing
			}
			return nil, err
		}
		if builtin {
			return nil, problem{409, "built-in step types cannot be deleted; disable them instead"}
		}
		if _, err := q.tx.Exec(q, `DELETE FROM step_types WHERE workspace=$1 AND ref=$2`, q.workspace, ref); err != nil {
			return nil, err
		}
		return object{"deleted": true}, q.audit("step-type.delete", ref)
	}))
}

// validAgentStepType admits built-in agent step types and workspace custom
// step types (built-in non-agent step types such as "spec" are refused).
func validAgentStepType(q *request, stepType string) (bool, error) {
	if agentStepTypes[stepType] {
		return true, nil
	}
	if !stepKeyPattern.MatchString(stepType) {
		return false, nil
	}
	var ok bool
	err := q.tx.QueryRow(q, `SELECT EXISTS(SELECT 1 FROM step_types WHERE workspace=$1 AND step_type=$2 AND builtin=false)`, q.workspace, stepType).Scan(&ok)
	return ok, err
}

// compileWorkspace compiles a graph against the workspace's enabled step
// types (built-in and custom).
func compileWorkspace(q *request, raw json.RawMessage) (graph.Plan, error) {
	components, _, err := workspaceStepCatalog(q)
	if err != nil {
		return graph.Plan{}, err
	}
	return compileWithCatalog(raw, components)
}

func compileWithCatalog(raw json.RawMessage, components map[string]steps.Component) (graph.Plan, error) {
	p, err := graph.CompileWith(bytes.NewReader(raw), components)
	var issue *graph.NodeError
	if errors.As(err, &issue) {
		return graph.Plan{}, issue
	}
	if err != nil || len(p.Workflow.Nodes) > 128 {
		return graph.Plan{}, problem{400, "invalid graph or node limit exceeded"}
	}
	return p, nil
}
