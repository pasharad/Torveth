package control

import (
	"errors"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"torveth/internal/fixture"
)

// A start is accepted only once the request transaction commits. The reconciler
// dispatches it with this same workflow ID even after a lost response.
func start(q *request) (any, error) {
	var in struct{ Version, Scenario, Environment, Adapter string }
	key := q.Header.Get("Idempotency-Key")
	if !validName(key) || q.decode(&in) != nil || !validID(in.Version) {
		return nil, invalid
	}
	if in.Environment != "" {
		if !validID(in.Environment) || in.Scenario != "" || in.Adapter == "" {
			return nil, invalid
		}
		in.Scenario = "external"
	} else if in.Adapter != "" || (in.Scenario != "healthy" && in.Scenario != "unavailable") {
		return nil, invalid
	}
	if _, err := q.tx.Exec(q, "SELECT pg_advisory_xact_lock(hashtextextended($1,0))", q.workspace+key); err != nil {
		return nil, err
	}
	var id, projectID, version, scenario string
	var prior plan
	err := q.tx.QueryRow(q, `SELECT id::text,project::text,version::text,scenario,plan FROM runs WHERE workspace=$1 AND request_key=$2`, q.workspace, key).Scan(&id, &projectID, &version, &scenario, &prior)
	if err == nil {
		if projectID != q.project || version != in.Version || scenario != in.Scenario || (in.Environment != "" && (prior.Execution == nil || prior.Execution.Environment != in.Environment || prior.Execution.Adapter != in.Adapter)) {
			return nil, conflict
		}
		return object{"id": id}, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	p, err := q.snapshot(in.Version, in.Scenario)
	if err != nil {
		return nil, err
	}
	if in.Environment != "" {
		e := &fixture.Execution{Environment: in.Environment, Adapter: in.Adapter}
		err = q.tx.QueryRow(q, `SELECT name,target,mode,path,binding FROM environments JOIN qa_targets USING(workspace,target) WHERE workspace=$1 AND id=$2 AND enabled AND $3=ANY(adapters) FOR SHARE`, q.workspace, in.Environment, in.Adapter).Scan(&e.Name, &e.Target, &e.Mode, &e.Path, &e.Binding)
		if err != nil {
			return nil, err
		}
		p.Execution = e
		p.Target = e.Target
		p.Policy = "qa-get/v1"
	}
	id = uuid.NewString()
	_, err = q.tx.Exec(q, `INSERT INTO runs(workspace,project,id,version,actor,request_key,scenario,plan,digest) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, q.workspace, q.project, id, in.Version, q.actor, key, in.Scenario, p, p.hash())
	if err != nil {
		return nil, err
	}
	_, err = q.tx.Exec(q, `INSERT INTO projections(run) VALUES($1)`, id)
	if err != nil {
		return nil, err
	}
	_, err = q.tx.Exec(q, `INSERT INTO run_events(run,state) VALUES($1,'PENDING_START')`, id)
	if err != nil {
		return nil, err
	}
	return object{"id": id}, q.audit("run.start", id)
}
