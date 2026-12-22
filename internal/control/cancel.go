package control

func cancelRun(q *request) (any, error) {
	id := q.PathValue("run")
	state, _, err := q.lockRun()
	if err != nil {
		return nil, err
	}
	switch state {
	case "CANCELLED", "CANCELLING":
		return object{"state": state}, nil
	case "PENDING_START", "RUNNING", "WAITING_APPROVAL":
		state = "CANCELLING"
	default:
		return nil, conflict
	}
	_, err = q.tx.Exec(q, `WITH changed AS (UPDATE projections SET state=$2,updated_at=now() WHERE run=$1 RETURNING run,state) INSERT INTO run_events(run,state) SELECT run,state FROM changed`, id, state)
	if err != nil {
		return nil, err
	}
	_, err = q.tx.Exec(q, `UPDATE jobs SET state=CASE WHEN state='QUEUED' THEN 'CANCELLED' ELSE 'OUTCOME_UNKNOWN' END,updated_at=now(),error='cancelled by operator' WHERE run=$1 AND state IN ('QUEUED','RUNNING')`, id)
	if err != nil {
		return nil, err
	}
	return object{"state": state}, q.audit("run.cancel", id)
}
