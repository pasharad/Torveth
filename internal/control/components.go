package control

import (
	"bytes"
	"encoding/json"
	"github.com/google/uuid"
	"net/http"
	"torveth/contracts"
)

func (a *API) components(m *http.ServeMux) {
	m.HandleFunc("POST "+root+"/components/import", a.wrap("editor", importPackage))
	m.HandleFunc("GET "+root+"/components/{component}/export", a.wrap("viewer", exportPackage))
	m.HandleFunc("GET "+root+"/components", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT id,framework,c.component,version,digest,convert_from(descriptor,'UTF8')::jsonb manifest,approved,framework LIKE 'sdk-%' AS sdk FROM components c JOIN trust t ON t.workspace=c.workspace AND t.component=c.id WHERE c.workspace=$1 ORDER BY id`, q.workspace)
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
		return register(q, agent)
	}))
}

func importPackage(q *request) (any, error) {
	var in struct{ Manifest json.RawMessage }
	if q.decode(&in) != nil {
		return nil, invalid
	}
	p, _, err := contracts.ParsePlugin(in.Manifest)
	if err != nil {
		return nil, problem{400, "invalid plugin manifest, permissions or config schema"}
	}
	agent, err := contracts.Installed("sdk-"+p.Language, in.Manifest)
	if err != nil {
		return nil, invalid
	}
	return register(q, agent)
}

func exportPackage(q *request) (any, error) {
	var raw []byte
	err := q.tx.QueryRow(q, `SELECT descriptor FROM components WHERE workspace=$1 AND id=$2 AND framework LIKE 'sdk-%'`, q.workspace, q.PathValue("component")).Scan(&raw)
	if err != nil {
		return nil, err
	}
	return object{"manifest": json.RawMessage(raw)}, nil
}

func register(q *request, agent contracts.Agent) (any, error) {
	id := uuid.NewString()
	ref := agent.Manifest.Component
	_, err := q.tx.Exec(q, `INSERT INTO components VALUES($1,$2,$3,$4,$5,$6,$7)`, q.workspace, id, agent.Framework, ref.Id, ref.Version, ref.Digest, agent.Manifest.DescriptorJson)
	if err != nil {
		return nil, err
	}
	_, err = q.tx.Exec(q, `INSERT INTO trust(workspace,component) VALUES($1,$2)`, q.workspace, id)
	if err != nil {
		return nil, err
	}
	return object{"id": id, "digest": ref.Digest}, q.audit("component.register", id)
}

// Lock trust through publication/start. Importing metadata never installs code.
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
	agent, err := contracts.Installed(framework, raw)
	if err != nil || agent.Manifest.Component.Digest != digest || !bytes.Equal(raw, agent.Manifest.DescriptorJson) {
		return contracts.Agent{}, conflict
	}
	return agent, nil
}
