package control

import (
	"encoding/json"
	"net/http"
)

const runs = project + "/runs"
const runPath = runs + "/{run}"

func (a *API) runs(m *http.ServeMux) {
	m.HandleFunc("POST "+runs, a.wrap("editor", start))
	m.HandleFunc("GET "+runs, a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT id,version,state,created_at FROM runs JOIN projections ON id=run WHERE workspace=$1 AND project=$2 ORDER BY created_at DESC LIMIT 100`, q.workspace, q.project)
	}))
	m.HandleFunc("GET "+runPath, a.wrap("viewer", func(q *request) (any, error) {
		var raw json.RawMessage
		err := q.tx.QueryRow(q, `SELECT to_jsonb(x) FROM (SELECT id,version,plan,digest,temporal_run,state,report,created_at,updated_at FROM runs JOIN projections ON id=run WHERE workspace=$1 AND project=$2 AND id=$3) x`, q.workspace, q.project, q.PathValue("run")).Scan(&raw)
		return raw, err
	}))
	m.HandleFunc("GET "+runPath+"/events", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT seq,state,report,occurred_at FROM runs JOIN run_events ON run=id WHERE workspace=$1 AND project=$2 AND id=$3 ORDER BY seq`, q.workspace, q.project, q.PathValue("run"))
	}))
	m.HandleFunc("GET "+runPath+"/stream", a.streamRun)
}

func (q *request) lockRun() (string, string, error) {
	var state, rid string
	err := q.tx.QueryRow(q, `SELECT state,coalesce(temporal_run,'') FROM runs JOIN projections ON id=run WHERE workspace=$1 AND project=$2 AND id=$3 FOR UPDATE OF projections`, q.workspace, q.project, q.PathValue("run")).Scan(&state, &rid)
	return state, rid, err
}
