package control

import (
	"encoding/json"
	"github.com/google/uuid"
)

func publish(q *request) (any, error) {
	var in struct {
		Revision  int
		Component string
	}
	if q.decode(&in) != nil || !validID(in.Component) || in.Revision < 1 {
		return nil, invalid
	}
	agent, err := q.resolve(in.Component)
	if err != nil {
		return nil, err
	}
	draft := q.PathValue("draft")
	var raw json.RawMessage
	err = q.tx.QueryRow(q, `SELECT graph FROM drafts WHERE workspace=$1 AND project=$2 AND id=$3 AND revision=$4 FOR SHARE`, q.workspace, q.project, draft, in.Revision).Scan(&raw)
	if err != nil {
		return nil, err
	}
	p, err := compile(raw)
	if err != nil {
		return nil, err
	}
	found := false
	for _, node := range p.Workflow.Nodes {
		if node.Component == agent.ID+"@"+agent.Version {
			found = true
		}
	}
	if !found {
		return nil, problem{400, "published workflows require a registered triage node"}
	}
	id := uuid.NewString()
	_, err = q.tx.Exec(q, "INSERT INTO versions VALUES($1,$2,$3,$4,$5,$6,$7,$8)", q.workspace, q.project, id, draft, in.Revision, in.Component, p.Digest, p.Workflow)
	if err != nil {
		return nil, err
	}
	return object{"id": id, "digest": p.Digest}, q.audit("workflow.publish", id)
}

func versions(q *request) (any, error) {
	return q.list(`SELECT id,draft,revision,component,digest,graph FROM versions WHERE workspace=$1 AND project=$2 ORDER BY draft,revision`, q.workspace, q.project)
}
