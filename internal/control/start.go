package control

import (
	"errors"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// A start is accepted only once the request transaction commits. The reconciler
// dispatches it with this same workflow ID even after a lost response.
func start(q *request) (any, error) {
	var in struct{ Version, Scenario string }
	key := q.Header.Get("Idempotency-Key")
	if !validName(key) || q.decode(&in) != nil || !validID(in.Version) || (in.Scenario != "healthy" && in.Scenario != "unavailable") {
		return nil, invalid
	}
	if _, err := q.tx.Exec(q, "SELECT pg_advisory_xact_lock(hashtextextended($1,0))", q.workspace+key); err != nil {
		return nil, err
	}
	var id, projectID, version, scenario string
	err := q.tx.QueryRow(q, `SELECT id::text,project::text,version::text,scenario FROM runs WHERE workspace=$1 AND request_key=$2`, q.workspace, key).Scan(&id, &projectID, &version, &scenario)
	if err == nil {
		if projectID != q.project || version != in.Version || scenario != in.Scenario {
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
