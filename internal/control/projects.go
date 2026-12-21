package control

import (
	"github.com/google/uuid"
	"net/http"
)

func (a *API) projects(m *http.ServeMux) {
	m.HandleFunc("GET "+root+"/projects", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT id,name FROM projects WHERE workspace=$1 ORDER BY name`, q.workspace)
	}))
	m.HandleFunc("POST "+root+"/projects", a.wrap("editor", func(q *request) (any, error) {
		var in struct{ Name string }
		if q.decode(&in) != nil || !validName(in.Name) {
			return nil, invalid
		}
		id := uuid.NewString()
		_, err := q.tx.Exec(q, "INSERT INTO projects VALUES($1,$2,$3)", q.workspace, id, in.Name)
		if err != nil {
			return nil, err
		}
		return object{"id": id}, q.audit("project.create", id)
	}))
}
