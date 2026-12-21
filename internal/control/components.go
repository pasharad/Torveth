package control

import (
	"bytes"
	"github.com/google/uuid"
	"net/http"
	"torveth/contracts"
)

func (a *API) components(m *http.ServeMux) {
	m.HandleFunc("GET "+root+"/components", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT id,framework,c.component,version,digest,convert_from(descriptor,'UTF8')::jsonb manifest,approved FROM components c JOIN trust t ON t.workspace=c.workspace AND t.component=c.id WHERE c.workspace=$1 ORDER BY id`, q.workspace)
	}))
	m.HandleFunc("POST "+root+"/components", a.wrap("editor", func(q *request) (any, error) {
		var in struct{ Framework, Digest string }
		if q.decode(&in) != nil {
			return nil, invalid
		}
		agent, err := contracts.Resolve(in.Framework)
		if err != nil || (in.Digest != "" && in.Digest != agent.Manifest.Component.Digest) {
			return nil, invalid
		}
		id := uuid.NewString()
		ref := agent.Manifest.Component
		_, err = q.tx.Exec(q, `INSERT INTO components VALUES($1,$2,$3,$4,$5,$6,$7)`, q.workspace, id, in.Framework, ref.Id, ref.Version, ref.Digest, agent.Manifest.DescriptorJson)
		if err != nil {
			return nil, err
		}
		_, err = q.tx.Exec(q, `INSERT INTO trust(workspace,component) VALUES($1,$2)`, q.workspace, id)
		if err != nil {
			return nil, err
		}
		return object{"id": id, "digest": ref.Digest}, q.audit("component.register", id)
	}))
}

// Only the two installed fixture builds can execute. Lock trust through publication/start.
func (q *request) resolve(id string) (contracts.Agent, error) {
	var framework, digest string
	var raw []byte
	var approved bool
	err := q.tx.QueryRow(q, `SELECT framework,digest,descriptor,approved FROM components c JOIN trust t ON c.workspace=t.workspace AND c.id=t.component WHERE c.workspace=$1 AND c.id=$2 FOR SHARE OF t`, q.workspace, id).Scan(&framework, &digest, &raw, &approved)
	if err != nil {
		return contracts.Agent{}, err
	}
	if !approved {
		return contracts.Agent{}, forbidden
	}
	agent, err := contracts.Resolve(framework)
	if err != nil || agent.Manifest.Component.Digest != digest || !bytes.Equal(raw, agent.Manifest.DescriptorJson) {
		return contracts.Agent{}, conflict
	}
	return agent, nil
}
