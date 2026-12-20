package control

import (
	"encoding/json"
	"github.com/google/uuid"
	"net/http"
)

const workflows = project + "/workflows"

func (a *API) drafts(m *http.ServeMux) {
	m.HandleFunc("GET "+workflows, a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT id,name,revision,graph FROM drafts WHERE workspace=$1 AND project=$2 ORDER BY name`, q.workspace, q.project)
	}))
	m.HandleFunc("POST "+workflows, a.wrap("editor", saveDraft))
	m.HandleFunc("PUT "+workflows+"/{draft}", a.wrap("editor", saveDraft))
}

func saveDraft(q *request) (any, error) {
	var in struct {
		Name     string
		Graph    json.RawMessage
		Revision int
	}
	if q.decode(&in) != nil || !validName(in.Name) || len(in.Graph) == 0 || in.Graph[0] != '{' {
		return nil, invalid
	}
	id := q.PathValue("draft")
	if id == "" {
		id = uuid.NewString()
		in.Revision = 1
		if _, err := q.tx.Exec(q, "INSERT INTO drafts(workspace,project,id,name,graph) VALUES($1,$2,$3,$4,$5)", q.workspace, q.project, id, in.Name, in.Graph); err != nil {
			return nil, err
		}
	} else {
		tag, err := q.tx.Exec(q, `UPDATE drafts SET name=$4,graph=$5,revision=revision+1 WHERE workspace=$1 AND project=$2 AND id=$3 AND revision=$6`, q.workspace, q.project, id, in.Name, in.Graph, in.Revision)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() != 1 {
			return nil, conflict
		}
		in.Revision++
	}
	return object{"id": id, "revision": in.Revision}, q.audit("draft.save", id)
}
