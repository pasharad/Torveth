package control

import (
	"encoding/json"
	"github.com/google/uuid"
	"net/http"
)

func (q *request) list(sql string, args ...any) (any, error) {
	var result json.RawMessage
	err := q.tx.QueryRow(q, "SELECT coalesce(jsonb_agg(x),'[]') FROM ("+sql+") x", args...).Scan(&result)
	return result, err
}

func (a *API) workspaces(m *http.ServeMux) {
	m.HandleFunc("GET /v1/workspaces", a.wrap("", func(q *request) (any, error) {
		return q.list(`SELECT id,name,role FROM workspaces JOIN members ON id=workspace WHERE actor=$1 AND role!='removed' ORDER BY id`, q.actor)
	}))
	m.HandleFunc("POST /v1/workspaces", a.wrap("", func(q *request) (any, error) {
		var in struct{ Name string }
		if q.decode(&in) != nil || !validName(in.Name) {
			return nil, invalid
		}
		q.workspace = uuid.NewString()
		_, err := q.tx.Exec(q, `WITH w AS (INSERT INTO workspaces VALUES ($1,$2) RETURNING id) INSERT INTO members SELECT id,$3,'owner' FROM w`, q.workspace, in.Name, q.actor)
		if err != nil {
			return nil, err
		}
		return object{"id": q.workspace}, q.audit("workspace.create", q.workspace)
	}))
}
