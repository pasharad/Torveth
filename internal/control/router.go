package control

import (
	"context"
	"github.com/google/uuid"
	"go.temporal.io/sdk/client"
	"net/http"
	"time"
)

const root = "/v1/workspaces/{workspace}"
const project = root + "/projects/{project}"

func (a *API) Handler() http.Handler {
	m := http.NewServeMux()
	a.workspaces(m)
	a.members(m)
	a.projects(m)
	a.components(m)
	a.environments(m)
	a.intelligence(m)
	a.agents(m)
	a.artifacts(m)
	a.stepOutputs(m)
	m.HandleFunc("PUT "+root+"/components/{component}/trust", a.wrap("owner", changeTrust))
	a.drafts(m)
	a.workflowTemplates(m)
	a.stepTypes(m)
	a.runs(m)
	m.HandleFunc("POST "+runPath+"/decisions", a.wrap("editor", a.decide))
	m.HandleFunc("POST "+runPath+"/cancel", a.wrap("editor", cancelRun))
	m.HandleFunc("POST "+workflows+"/validate", a.wrap("editor", validate))
	m.HandleFunc("POST "+workflows+"/{draft}/publish", a.wrap("editor", publish))
	m.HandleFunc("GET "+project+"/versions", a.wrap("viewer", versions))
	m.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) { send(w, uuid.NewString(), object{"healthy": true}, nil) })
	m.HandleFunc("GET /ready", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		var ok bool
		err := a.Store.QueryRow(ctx, "SELECT to_regclass('projections') IS NOT NULL").Scan(&ok)
		if err == nil && ok && a.Temporal != nil {
			_, err = a.Temporal.CheckHealth(ctx, &client.CheckHealthRequest{})
		} else {
			ok = false
		}
		if err != nil || !ok {
			send(w, uuid.NewString(), nil, problem{503, "dependencies unavailable"})
			return
		}
		send(w, uuid.NewString(), object{"ready": true}, nil)
	})
	m.HandleFunc("GET /v1/me", a.wrap("", func(q *request) (any, error) { return object{"id": q.actor}, nil }))
	return m
}
