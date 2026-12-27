package control

import (
	"encoding/json"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"torveth/examples"
)

// Workflow templates are workspace data: starter graphs offered when creating
// a workflow. Built-ins are read-only seeds; editors can save their own
// templates from drafts and rename or delete them. A template stores a graph
// snapshot, validated at creation, and is copied into a new draft on use.

const workflowTemplatesPath = "/v1/workspaces/{workspace}/workflow-templates"

var builtinWorkflowTemplates = []struct {
	name, description, graph string
}{
	{"API QA", "Run an HTTP check, then triage and summarize the result.", examples.APIQA},
	{
		"API QA with pass/fail branches",
		"Route each verdict to its own triage node and merge the analyses for the report.",
		examples.APIBranches,
	},
}

func ensureBuiltinWorkflowTemplates(q *request) error {
	for _, t := range builtinWorkflowTemplates {
		var exists bool
		if err := q.tx.QueryRow(q, `SELECT EXISTS(SELECT 1 FROM workflow_templates WHERE workspace=$1 AND builtin AND name=$2)`, q.workspace, t.name).Scan(&exists); err != nil {
			return err
		}
		if exists {
			continue
		}
		if _, err := q.tx.Exec(q, `INSERT INTO workflow_templates(workspace,id,name,description,graph,builtin,created_by) VALUES($1,$2,$3,$4,$5,true,'builtin') ON CONFLICT DO NOTHING`, q.workspace, uuid.NewString(), t.name, t.description, t.graph); err != nil {
			return err
		}
	}
	return nil
}

func (a *API) workflowTemplates(m *http.ServeMux) {
	m.HandleFunc("GET "+workflowTemplatesPath, a.wrap("viewer", func(q *request) (any, error) {
		if err := ensureBuiltinWorkflowTemplates(q); err != nil {
			return nil, err
		}
		return q.list(`SELECT id,name,description,graph,builtin FROM workflow_templates WHERE workspace=$1 ORDER BY builtin DESC, name`, q.workspace)
	}))
	m.HandleFunc("POST "+workflowTemplatesPath, a.wrap("editor", func(q *request) (any, error) {
		var in struct {
			Name        string
			Description string
			Graph       json.RawMessage
		}
		if q.decode(&in) != nil || !validName(in.Name) || utf8.RuneCountInString(in.Description) > 500 || len(in.Graph) == 0 || in.Graph[0] != '{' {
			return nil, invalid
		}
		if _, err := compileWorkspace(q, in.Graph); err != nil {
			return nil, err
		}
		id := uuid.NewString()
		if _, err := q.tx.Exec(q, `INSERT INTO workflow_templates(workspace,id,name,description,graph,created_by) VALUES($1,$2,$3,$4,$5,$6)`, q.workspace, id, in.Name, strings.TrimSpace(in.Description), in.Graph, q.actor); err != nil {
			return nil, err
		}
		return object{"id": id}, q.audit("workflow-template.create", id)
	}))
	m.HandleFunc("PUT "+workflowTemplatesPath+"/{id}", a.wrap("editor", func(q *request) (any, error) {
		id := q.PathValue("id")
		var in struct{ Name, Description string }
		if !validID(id) || q.decode(&in) != nil || !validName(in.Name) || utf8.RuneCountInString(in.Description) > 500 {
			return nil, invalid
		}
		var builtin bool
		if err := q.tx.QueryRow(q, `SELECT builtin FROM workflow_templates WHERE workspace=$1 AND id=$2`, q.workspace, id).Scan(&builtin); err != nil {
			return nil, err
		}
		if builtin {
			return nil, problem{409, "built-in workflow templates are read-only"}
		}
		if _, err := q.tx.Exec(q, `UPDATE workflow_templates SET name=$3,description=$4,updated_at=now() WHERE workspace=$1 AND id=$2`, q.workspace, id, in.Name, strings.TrimSpace(in.Description)); err != nil {
			return nil, err
		}
		return object{"id": id, "name": in.Name, "description": strings.TrimSpace(in.Description)}, q.audit("workflow-template.update", id)
	}))
	m.HandleFunc("DELETE "+workflowTemplatesPath+"/{id}", a.wrap("editor", func(q *request) (any, error) {
		id := q.PathValue("id")
		if !validID(id) {
			return nil, invalid
		}
		var builtin bool
		if err := q.tx.QueryRow(q, `SELECT builtin FROM workflow_templates WHERE workspace=$1 AND id=$2`, q.workspace, id).Scan(&builtin); err != nil {
			return nil, err
		}
		if builtin {
			return nil, problem{409, "built-in workflow templates are read-only"}
		}
		if _, err := q.tx.Exec(q, `DELETE FROM workflow_templates WHERE workspace=$1 AND id=$2`, q.workspace, id); err != nil {
			return nil, err
		}
		return object{"deleted": true}, q.audit("workflow-template.delete", id)
	}))
}
