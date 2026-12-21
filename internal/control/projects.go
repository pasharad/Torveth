package control

import (
	"github.com/google/uuid"
	"net/http"
	"strings"
	"unicode/utf8"
)

func (a *API) projects(m *http.ServeMux) {
	m.HandleFunc("GET "+root+"/projects", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT id,name,description FROM projects WHERE workspace=$1 ORDER BY name`, q.workspace)
	}))
	m.HandleFunc("POST "+root+"/projects", a.wrap("editor", func(q *request) (any, error) {
		var in struct{ Name, Description string }
		if q.decode(&in) != nil || !validName(in.Name) || utf8.RuneCountInString(in.Description) > 500 {
			return nil, invalid
		}
		id := uuid.NewString()
		_, err := q.tx.Exec(q, "INSERT INTO projects(workspace,id,name,description) VALUES($1,$2,$3,$4)", q.workspace, id, in.Name, strings.TrimSpace(in.Description))
		if err != nil {
			return nil, err
		}
		return object{"id": id}, q.audit("project.create", id)
	}))
}
