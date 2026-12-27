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
	w.RegisterWorkflow(fixture.RunDAGV4)
	w.RegisterActivity(fixture.CheckV1)
	w.RegisterActivityWithOptions(d.Check, activity.RegisterOptions{Name: fixture.JobActivity})
	w.RegisterActivityWithOptions(d.Triage, activity.RegisterOptions{Name: fixture.RegistryActivity})
	w.RegisterActivityWithOptions(d.Intelligence, activity.RegisterOptions{Name: fixture.IntelligenceActivity})
	w.RegisterActivityWithOptions(d.StepOutput, activity.RegisterOptions{Name: fixture.StepPersistActivity})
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
	var descriptor []byte
	err := d.Store.QueryRow(ctx, `SELECT r.plan,t.approved,c.digest,c.descriptor FROM runs r
 JOIN projections x ON x.run=r.id AND x.temporal_run=$4 AND x.state IN ('RUNNING','WAITING_APPROVAL')
 JOIN versions v ON (v.workspace,v.project,v.id)=(r.workspace,r.project,r.version)
 JOIN components c ON c.workspace=r.workspace AND c.id=v.component
 JOIN trust t ON t.workspace=c.workspace AND t.component=c.id
 WHERE r.id=$1 AND c.id=$2 AND r.digest=$3`, b.Run, b.Component, b.Plan, info.WorkflowExecution.RunID).Scan(&p, &approved, &digest, &descriptor)
	if err != nil || !approved || p.hash() != b.Plan || digest != b.Digest || p.Digest != digest || !p.validTarget() {
		return "", denied
	}
	agent, err := contracts.Installed(p.Framework, descriptor)
	if err != nil || agent.Kind != "agent" || agent.Manifest.Component.Digest != digest || agent.SchemaDigest != p.SchemaDigest {
		return "", denied
	}
	key := agent.Framework
	if agent.SDK == "1" {
		key = agent.Manifest.Component.Digest
	}
	client := d.Clients[key]
	if client == nil {
		return "", temporal.NewNonRetryableApplicationError("runtime unavailable", "UnsupportedCapability", nil)
	}
	in.Route = &fixture.Route{Framework: agent.Framework, Digest: digest}
	in.Workspace, in.Project = p.Workspace, p.Project
	return (fixture.Gateway{Client: client, Route: in.Route, Descriptor: descriptor, Config: p.Config}).Triage(ctx, in)
}
