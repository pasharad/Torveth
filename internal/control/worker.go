package control

import (
	"context"
	"go.temporal.io/sdk/activity"
	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/worker"
	"torveth/contracts"
	pb "torveth/gen/platform/runtime/v1"
	"torveth/internal/fixture"
)

type Dispatcher struct {
	Store   *Store
	Clients map[string]pb.RuntimeWorkerClient
}

func (d Dispatcher) Register(w worker.Worker) {
	w.RegisterWorkflow(fixture.RunDAGV3)
	w.RegisterActivity(fixture.CheckV1)
	w.RegisterActivityWithOptions(d.Triage, activity.RegisterOptions{Name: fixture.RegistryActivity})
}

func (d Dispatcher) Triage(ctx context.Context, in fixture.TriageInput) (string, error) {
	denied := temporal.NewNonRetryableApplicationError("unapproved execution binding", "PermissionDenied", nil)
	info := activity.GetInfo(ctx)
	b := in.Binding
	if b == nil || b.Run != info.WorkflowExecution.ID || !validID(b.Run) || !validID(b.Component) {
		return "", denied
	}
	var p plan
	var approved bool
	var digest string
	err := d.Store.QueryRow(ctx, `SELECT r.plan,t.approved,c.digest FROM runs r
 JOIN projections x ON x.run=r.id AND x.temporal_run=$4 AND x.state IN ('RUNNING','WAITING_APPROVAL')
 JOIN versions v ON (v.workspace,v.project,v.id)=(r.workspace,r.project,r.version)
 JOIN components c ON c.workspace=r.workspace AND c.id=v.component
 JOIN trust t ON t.workspace=c.workspace AND t.component=c.id
 WHERE r.id=$1 AND c.id=$2 AND r.digest=$3`, b.Run, b.Component, b.Plan, info.WorkflowExecution.RunID).Scan(&p, &approved, &digest)
	if err != nil || !approved || p.hash() != b.Plan || digest != b.Digest || p.Digest != digest || p.Policy != "demo-policy/rev1" || p.Target != "fixture/v1/"+p.Scenario {
		return "", denied
	}
	agent, err := contracts.Resolve(p.Framework)
	if err != nil || agent.Manifest.Component.Digest != digest || agent.SchemaDigest != p.SchemaDigest {
		return "", denied
	}
	client := d.Clients[agent.Framework]
	if client == nil {
		return "", temporal.NewNonRetryableApplicationError("runtime unavailable", "UnsupportedCapability", nil)
	}
	in.Route = &fixture.Route{Framework: agent.Framework, Digest: digest}
	in.Workspace, in.Project = p.Workspace, p.Project
	return (fixture.Gateway{Client: client, Route: in.Route}).Triage(ctx, in)
}
