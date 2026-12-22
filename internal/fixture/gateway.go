package fixture

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strconv"

	"go.temporal.io/sdk/activity"
	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/worker"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/encoding/prototext"
	"google.golang.org/protobuf/proto"
	"torveth/contracts"
	pb "torveth/gen/platform/runtime/v1"
)

const TriageActivity = "fixture.python.triage.v1"

func (r *Route) activityName() string {
	if r == nil {
		return TriageActivity
	}
	return "fixture." + r.Framework + ".triage.v1"
}

type TriageInput struct {
	Workspace string   `json:",omitempty"`
	Project   string   `json:",omitempty"`
	Binding   *Binding `json:",omitempty"`
	Route     *Route   `json:",omitempty"`
	Node      string
	Check     TriageCheck
}

type TriageCheck struct {
	Actual   int    `json:"actual"`
	Expected int    `json:"expected"`
	Verdict  string `json:"verdict"`
}

type Route struct {
	Framework string
	Digest    string
}

func ResolveRoute(framework string) (*Route, error) {
	a, err := contracts.Resolve(framework)
	if err != nil {
		return nil, err
	}
	return &Route{Framework: framework, Digest: a.Manifest.Component.Digest}, nil
}

func (r *Route) Queue() string {
	if r == nil {
		return RuntimeQueue
	}
	return RuntimeQueue + "-" + r.Framework
}

type Gateway struct {
	Descriptor []byte
	Config     map[string]any
	Client     pb.RuntimeWorkerClient
	Route      *Route
}

// RegisterRuntime pins the destination to loopback outside the graph.
func RegisterRuntime(w worker.Worker, port string, route *Route) (*grpc.ClientConn, error) {
	conn, err := DialRuntime(port)
	if err != nil {
		return nil, err
	}
	gateway := Gateway{Client: pb.NewRuntimeWorkerClient(conn), Route: route}
	w.RegisterWorkflow(RunDAGV2)
	w.RegisterActivity(CheckV1)
	w.RegisterActivityWithOptions(gateway.Triage, activity.RegisterOptions{Name: route.activityName()})
	return conn, nil
}

func DialRuntime(port string) (*grpc.ClientConn, error) {
	n, err := strconv.ParseUint(port, 10, 16)
	if err != nil || n == 0 {
		return nil, fmt.Errorf("expected a local runtime port")
	}
	conn, err := grpc.NewClient(fmt.Sprintf("passthrough:///127.0.0.1:%d", n),
		grpc.WithTransportCredentials(insecure.NewCredentials()), grpc.WithNoProxy(),
		grpc.WithDefaultCallOptions(grpc.MaxCallRecvMsgSize(16384)))
	if err != nil {
		return nil, err
	}
	return conn, nil
}

func dispatchError(err error) error {
	code := status.Code(err)
	if code == codes.Unavailable || code == codes.DeadlineExceeded {
		return temporal.NewApplicationError("triage transport unavailable", "TransientUnavailable")
	}
	return temporal.NewNonRetryableApplicationError("triage RPC failed: "+code.String(), "RuntimeError", nil)
}

func (g Gateway) Triage(ctx context.Context, in TriageInput) (string, error) {
	info := activity.GetInfo(ctx)
	req := new(pb.ExecuteRequest)
	if err := prototext.Unmarshal([]byte(contracts.DemoExecute), req); err != nil {
		return "", temporal.NewNonRetryableApplicationError("invalid triage template", "InvalidConfig", nil)
	}
	req.RunId = info.WorkflowExecution.RunID
	if in.Binding != nil {
		req.Execution.WorkspaceId = in.Workspace
		req.ProjectId = in.Project
	}
	req.NodeRunId = in.Node
	req.Execution.ExecutionId = req.RunId + "/" + in.Node + "/1"
	req.IdempotencyKey = req.Execution.ExecutionId
	req.AttemptId = fmt.Sprintf("%s/%d", req.Execution.ExecutionId, info.Attempt)
	req.RequiredFeatures = []string{"structured-output"}
	data, err := json.Marshal(in.Check)
	if err != nil {
		return "", err
	}
	req.Input.Content = &pb.Value_Json{Json: data}
	if len(g.Config) > 0 {
		cfg, err := json.Marshal(g.Config)
		if err != nil {
			return "", temporal.NewNonRetryableApplicationError("invalid config", "InvalidConfig", nil)
		}
		req.Config.Content = &pb.Value_Json{Json: cfg}
	}
	if err := g.negotiate(ctx, in.Route, req); err != nil {
		return "", err
	}
	// Reconcile a lost acknowledgement before attempting another dispatch.
	var result *pb.Execution
	if info.Attempt > 1 {
		result, err = g.Client.GetExecution(ctx, req.Execution)
		if err != nil && status.Code(err) != codes.NotFound {
			return "", dispatchError(err)
		}
	}
	if result == nil {
		result, err = g.Client.Execute(ctx, req)
		if err != nil {
			return "", dispatchError(err)
		}
	}
	if !proto.Equal(result.GetExecution(), req.Execution) {
		return "", temporal.NewNonRetryableApplicationError("triage identity mismatch", "InvalidOutput", nil)
	}
	if result.State == pb.State_STATE_OUTCOME_UNKNOWN {
		return "", temporal.NewNonRetryableApplicationError("triage requires reconciliation", "OUTCOME_UNKNOWN", nil)
	}
	if result.State != pb.State_STATE_SUCCEEDED {
		return "", temporal.NewNonRetryableApplicationError("triage did not complete", "RuntimeError", nil)
	}
	var output struct {
		Summary string `json:"summary"`
	}
	raw := result.GetOutput().GetJson()
	if result.LastSequence < 2 || result.StartedAt.CheckValid() != nil || result.EndedAt.CheckValid() != nil || result.EndedAt.AsTime().Before(result.StartedAt.AsTime()) || result.Usage["model_calls"] > uint64(req.Limits.MaxCalls) || !contracts.Valid("output", raw) || uint64(len(raw)) > req.Limits.MaxOutputBytes || json.Unmarshal(raw, &output) != nil {
		return "", temporal.NewNonRetryableApplicationError("invalid runtime output", "InvalidOutput", nil)
	}
	if !g.plugin() && output.Summary != fmt.Sprintf("Expected HTTP %d, received %d.", in.Check.Expected, in.Check.Actual) {
		return "", temporal.NewNonRetryableApplicationError("invalid fixture summary", "InvalidOutput", nil)
	}
	return output.Summary, nil
}

func (g Gateway) plugin() bool {
	return g.Route != nil && (g.Route.Framework == "sdk-go" || g.Route.Framework == "sdk-python")
}

func (g Gateway) negotiate(ctx context.Context, route *Route, req *pb.ExecuteRequest) error {
	invalid := func() error {
		return temporal.NewNonRetryableApplicationError("incompatible runtime or manifest", "UnsupportedCapability", nil)
	}
	if (route == nil) != (g.Route == nil) || route != nil && *route != *g.Route {
		return invalid()
	}
	language := "python" // Preserve the original v2 queue and component reference.
	var expected *pb.Manifest
	if route != nil {
		agent, err := contracts.Installed(route.Framework, g.Descriptor)
		if err != nil || agent.Manifest.Component.Digest != route.Digest {
			return invalid()
		}
		expected = agent.Manifest
		language = agent.Language
		req.ComponentRef = expected.Component
		req.RequiredFeatures = agent.Required
	}
	caps, err := g.Client.Capabilities(ctx, &pb.CapabilitiesRequest{})
	if err != nil {
		return dispatchError(err)
	}
	if !slices.Contains(caps.Languages, language) || !slices.ContainsFunc(caps.Versions, func(v *pb.ProtocolVersion) bool { return proto.Equal(v, req.ProtocolVersion) }) {
		return invalid()
	}
	for _, feature := range req.RequiredFeatures {
		if !slices.Contains(caps.Features, feature) {
			return invalid()
		}
	}
	if expected != nil {
		remote, err := g.Client.GetManifest(ctx, req.ComponentRef)
		if err != nil {
			return dispatchError(err)
		}
		if !proto.Equal(remote, expected) {
			return invalid()
		}
		if g.plugin() {
			validation, err := g.Client.ValidateConfig(ctx, &pb.ConfigRequest{Component: req.ComponentRef, Config: req.Config})
			if err != nil {
				return dispatchError(err)
			}
			if len(validation.Errors) > 0 {
				return temporal.NewNonRetryableApplicationError("plugin rejected config", "InvalidConfig", nil)
			}
		}
	}
	return nil
}
