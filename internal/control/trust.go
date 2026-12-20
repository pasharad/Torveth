package control

func changeTrust(q *request) (any, error) {
	id := q.PathValue("component")
	var in struct{ Approved *bool }
	if q.decode(&in) != nil || !validID(id) || in.Approved == nil {
		return nil, invalid
	}
	tag, err := q.tx.Exec(q, `UPDATE trust SET approved=$3 WHERE workspace=$1 AND component=$2`, q.workspace, id, *in.Approved)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() != 1 {
		return nil, missing
	}
	action := "component.revoke"
	if *in.Approved {
		action = "component.approve"
	}
	return object{"approved": *in.Approved}, q.audit(action, id)
}
