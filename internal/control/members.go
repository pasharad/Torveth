package control

import "net/http"

func (a *API) members(m *http.ServeMux) {
	m.HandleFunc("GET "+root+"/members", a.wrap("owner", func(q *request) (any, error) {
		return q.list(`SELECT actor,role FROM members WHERE workspace=$1 ORDER BY actor`, q.workspace)
	}))
	m.HandleFunc("PUT "+root+"/members/{actor}", a.wrap("owner", func(q *request) (any, error) {
		actor := q.PathValue("actor")
		var in struct{ Role string }
		if q.decode(&in) != nil || !validID(actor) || actor == q.actor || (in.Role != "viewer" && in.Role != "editor" && in.Role != "removed") {
			return nil, invalid
		}
		_, err := q.tx.Exec(q, `INSERT INTO members VALUES($1,$2,$3) ON CONFLICT(workspace,actor) DO UPDATE SET role=excluded.role WHERE members.role!='owner'`, q.workspace, actor, in.Role)
		if err != nil {
			return nil, err
		}
		return object{"role": in.Role}, q.audit("member."+in.Role, actor)
	}))
	m.HandleFunc("GET "+root+"/audit", a.wrap("owner", func(q *request) (any, error) {
		return q.list(`SELECT seq,actor,action,resource,occurred_at,request_id FROM audit WHERE workspace=$1 ORDER BY seq DESC LIMIT 200`, q.workspace)
	}))
}
