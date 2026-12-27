package control

import "errors"

// Workspace roles are ordered: admin > owner > editor > viewer.
var roleRank = map[string]int{"viewer": 1, "editor": 2, "owner": 3, "admin": 4}

func (q *request) authorize(required string) error {
	if required == "" {
		return nil
	}
	if !validID(q.workspace) {
		return missing
	}
	var role string
	err := q.tx.QueryRow(q, `SELECT role FROM members WHERE workspace=$1 AND actor=$2 FOR SHARE`, q.workspace, q.actor).Scan(&role)
	if err != nil {
		return err
	}
	if role == "removed" {
		return missing
	}
	q.role = role
	if roleRank[role] < roleRank[required] {
		return forbidden
	}
	if q.project != "" {
		if !validID(q.project) {
			return missing
		}
		var ok bool
		if err = q.tx.QueryRow(q, `SELECT true FROM projects WHERE workspace=$1 AND id=$2`, q.workspace, q.project).Scan(&ok); err != nil {
			return err
		}
	}
	return nil
}

func (q *request) audit(action, resource string) error {
	if q.workspace == "" {
		return errors.New("audit scope required")
	}
	_, err := q.tx.Exec(q, `INSERT INTO audit(workspace,actor,action,resource,request_id) VALUES($1,$2,$3,$4,$5)`, q.workspace, q.actor, action, resource, q.requestID)
	return err
}
