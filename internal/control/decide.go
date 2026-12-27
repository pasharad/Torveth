package control

import (
	"strings"
	"unicode/utf8"

	"go.temporal.io/sdk/client"
	"torveth/internal/fixture"
)

func (a *API) decide(q *request) (any, error) {
	var input struct {
		ID, Action, Digest string
		Reason             *string
	}
	if q.decode(&input) != nil || len(input.ID) != 64 || (input.Action != "approve" && input.Action != "reject") || (input.Digest != "" && !digestPattern.MatchString(input.Digest)) {
		return nil, invalid
	}
	d := fixture.Decision{ID: input.ID, Action: input.Action, Actor: q.actor, Digest: input.Digest}
	if input.Reason != nil {
		d.Reason = strings.TrimSpace(*input.Reason)
		if d.Reason == "" || utf8.RuneCountInString(d.Reason) > 500 {
			return nil, invalid
		}
	}
	id := q.PathValue("run")
	state, rid, err := q.lockRun()
	if err != nil {
		return nil, err
	}
	if rid == "" || (state != "RUNNING" && state != "WAITING_APPROVAL") {
		return nil, conflict
	}
	var allowed bool
	err = q.tx.QueryRow(q, `SELECT approved FROM runs r JOIN trust t ON t.workspace=r.workspace AND t.component=(r.plan->>'Component')::uuid WHERE r.id=$1 FOR SHARE OF t`, id).Scan(&allowed)
	if err != nil {
		return nil, err
	}
	if !allowed && d.Action == "approve" {
		return nil, forbidden
	}
	h, err := a.Temporal.UpdateWorkflow(q, client.UpdateWorkflowOptions{WorkflowID: id, RunID: rid, UpdateID: d.ID + "/" + d.Action + "/" + q.actor, UpdateName: fixture.Update, Args: []any{d}, WaitForStage: client.WorkflowUpdateStageCompleted})
	if err != nil {
		return nil, problem{503, "approval service unavailable"}
	}
	if err = h.Get(q, nil); err != nil {
		return nil, conflict
	}
	return object{"decision": d.Action}, q.audit("run."+d.Action, id+"/"+d.ID)
}
