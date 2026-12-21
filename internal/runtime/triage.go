package runtime

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"sync"
	"time"

	"github.com/google/uuid"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/encoding/prototext"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"
	"torveth/contracts"
	pb "torveth/gen/platform/runtime/v1"
)

// Closed fixture: only the canonical demo envelope and a held variant for
// cancellation. Synthetic time and usage match the recorded exchange.
type triageServer struct {
	pb.UnimplementedRuntimeWorkerServer
	manifest *pb.Manifest
	worker   *Worker
	example  *pb.ExecuteRequest
	model    triageModel
	dispatch sync.Mutex
	plugin   *contracts.Plugin
	handler  PluginHandler
}

type PluginHandler func(context.Context, *pb.ExecuteRequest, func(int) error) ([]byte, error)

// NewPluginServer runs inside the operator's separate trusted worker process.
func NewPluginServer(w *Worker, descriptor []byte, handler PluginHandler) (*grpc.Server, error) {
	p, m, err := contracts.ParsePlugin(descriptor)
	if err != nil || p.Language != "go" || handler == nil {
		return nil, errors.New("invalid Go plugin")
	}
	example := new(pb.ExecuteRequest)
	if err = prototext.Unmarshal([]byte(contracts.DemoExecute), example); err != nil {
		return nil, err
	}
	example.ComponentRef = m.Component
	server := grpc.NewServer(grpc.MaxRecvMsgSize(int(example.Limits.MaxOutputBytes)))
	pb.RegisterRuntimeWorkerServer(server, &triageServer{worker: w, example: example, manifest: m, plugin: &p, handler: handler})
	return server, nil
}

func (s *triageServer) validConfig(raw []byte) bool {
	if s.plugin != nil {
		return s.plugin.Config.Validate(raw) == nil
	}
	return contracts.Valid("config", raw)
}

func NewTriageServer(ctx context.Context) (*grpc.Server, error) {
	return NewWorkerServer(ctx, New())
}

func NewWorkerServer(ctx context.Context, w *Worker) (*grpc.Server, error) {
	example := new(pb.ExecuteRequest)
	if err := prototext.Unmarshal([]byte(contracts.DemoExecute), example); err != nil {
		return nil, err
	}
	model, err := newEinoModel(ctx)
	if err != nil {
		return nil, err
	}
	server := grpc.NewServer(grpc.MaxRecvMsgSize(int(example.Limits.MaxOutputBytes)))
	agent, err := contracts.Resolve("eino")
	if err != nil {
		return nil, err
	}
	pb.RegisterRuntimeWorkerServer(server, &triageServer{worker: w, example: example, model: model, manifest: agent.Manifest})
	return server, nil
}

func (s *triageServer) GetManifest(_ context.Context, ref *pb.ComponentRef) (*pb.Manifest, error) {
	if !proto.Equal(ref, s.manifest.Component) {
		return nil, status.Error(codes.NotFound, "unknown component")
	}
	return s.manifest, nil
}

func (s *triageServer) ValidateConfig(ctx context.Context, r *pb.ConfigRequest) (*pb.ConfigValidation, error) {
	if _, err := s.GetManifest(ctx, r.Component); err != nil {
		return nil, err
	}
	raw, err := canonicalJSON(r.Config.GetJson())
	result := &pb.ConfigValidation{}
	if err != nil || !s.validConfig(raw) {
		result.Errors = []*pb.FieldError{{Path: "config", Message: "invalid triage configuration"}}
	}
	return result, nil
}

func (s *triageServer) Health(context.Context, *pb.HealthRequest) (*pb.HealthResponse, error) {
	return &pb.HealthResponse{Ready: (s.model != nil || s.handler != nil) && s.manifest != nil}, nil
}

func (s *triageServer) Capabilities(context.Context, *pb.CapabilitiesRequest) (*pb.CapabilitiesResponse, error) {
	framework := "eino"
	if s.plugin != nil {
		framework = "sdk-go"
	}
	return &pb.CapabilitiesResponse{Versions: []*pb.ProtocolVersion{{Major: 1}}, Languages: []string{"go"}, Features: []string{"structured-output", "cancellation", "event-replay", framework}}, nil
}

func (s *triageServer) Execute(ctx context.Context, r *pb.ExecuteRequest) (*pb.Execution, error) {
	if !proto.Equal(r.ProtocolVersion, s.example.ProtocolVersion) {
		return nil, status.Error(codes.FailedPrecondition, "expected fixture protocol 1.0")
	}
	caps, _ := s.Capabilities(ctx, nil)
	for _, feature := range r.RequiredFeatures {
		if !slices.Contains(caps.Features, feature) {
			return nil, status.Error(codes.FailedPrecondition, "unsupported feature")
		}
	}
	// Pin target, policy, component, limits and all other fixed fields.
	want := proto.Clone(s.example).(*pb.ExecuteRequest)
	if proto.Equal(r.ComponentRef, s.manifest.Component) {
		want.ComponentRef = s.manifest.Component
		if uuid.Validate(r.Execution.GetWorkspaceId()) == nil && uuid.Validate(r.ProjectId) == nil {
			want.Execution.WorkspaceId = r.Execution.WorkspaceId
			want.ProjectId = r.ProjectId
		}
	}
	want.RunId, want.NodeRunId = r.RunId, r.NodeRunId
	want.RequiredFeatures = r.RequiredFeatures
	want.Execution.ExecutionId = r.Execution.GetExecutionId()
	want.AttemptId, want.Traceparent, want.IdempotencyKey = r.AttemptId, r.Traceparent, r.IdempotencyKey
	want.Input, want.Config = r.Input, r.Config
	input, err := canonicalJSON(r.Input.GetJson())
	config, configErr := canonicalJSON(r.Config.GetJson())
	held := string(config) == `{"hold":true}`
	if !proto.Equal(want, r) || r.RunId == "" || r.NodeRunId == "" || r.AttemptId == "" || err != nil || configErr != nil {
		return nil, status.Error(codes.InvalidArgument, "invalid demo request")
	}
	if !contracts.Valid("input", input) || !s.validConfig(config) || !r.Limits.Deadline.AsTime().After(time.Now()) {
		return nil, status.Error(codes.InvalidArgument, "expected actual, expected and verdict")
	}
	var in struct {
		Actual, Expected int
		Verdict          string
	}
	if json.Unmarshal(input, &in) != nil || in.Expected != 200 ||
		!(in.Actual == 200 && in.Verdict == "PASS" || in.Actual >= 400 && in.Actual <= 599 && in.Verdict == "FAIL") {
		return nil, status.Error(codes.InvalidArgument, "expected consistent HTTP check")
	}
	// Match Python's sorted JSON and deterministic protobuf for this closed domain.
	semantic := proto.Clone(r).(*pb.ExecuteRequest)
	semantic.AttemptId, semantic.Traceparent, semantic.RequiredFeatures = "", "", nil
	semantic.Input.Content = &pb.Value_Json{Json: []byte(fmt.Sprintf(`{"actual": %d, "expected": %d, "verdict": %q}`, in.Actual, in.Expected, in.Verdict))}
	if held {
		config = []byte(`{"hold": true}`)
	}
	semantic.Config.Content = &pb.Value_Json{Json: config}
	raw, err := proto.MarshalOptions{Deterministic: true}.Marshal(semantic)
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, "invalid semantic request")
	}
	// Serialize short offline invocations so concurrent retries see the first result.
	s.dispatch.Lock()
	defer s.dispatch.Unlock()
	ref := r.Execution
	e, err := s.worker.Execute(Request{
		WireFingerprint: fmt.Sprintf("%x", sha256.Sum256(raw)),
		WorkspaceID:     ref.WorkspaceId, ExecutionID: ref.ExecutionId,
		IdempotencyKey: r.IdempotencyKey, Component: r.ComponentRef.Id,
		RunID: r.RunId, NodeRunID: r.NodeRunId, Digest: r.ComponentRef.Digest,
		Input: input, Config: config,
	})
	if errors.Is(err, ErrConflict) || (err == nil && e.Request.ExecutionID != ref.ExecutionId) {
		return nil, status.Error(codes.AlreadyExists, "execution conflict")
	}
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, "invalid admission")
	}
	if !held && e.State == Running {
		var out []byte
		var modelErr error
		if s.plugin != nil {
			// Match the platform's 30-second activity budget even for a local client.
			deadline := time.Now().Add(30 * time.Second)
			if limit := r.Limits.Deadline.AsTime(); limit.Before(deadline) {
				deadline = limit
			}
			call, cancel := context.WithDeadline(ctx, deadline)
			defer cancel()
			if !s.worker.beginCall(ref.ExecutionId, cancel) {
				return wireExecution(s.worker.Get(ref.WorkspaceId, ref.ExecutionId))
			}
			defer s.worker.endCall(ref.ExecutionId)
			out, modelErr = s.handler(call, r, func(n int) error { return s.worker.progress(ref.ExecutionId, n) })
		} else {
			out, modelErr = s.model(ctx, input)
		}
		if modelErr != nil || uint64(len(out)) > r.Limits.MaxOutputBytes || !contracts.Valid("output", out) {
			return wireExecution(s.worker.failModel(ref.WorkspaceId, ref.ExecutionId))
		}
		e, err = s.worker.Complete(ref.WorkspaceId, ref.ExecutionId, out)
	}
	return wireExecution(e, err)
}

func fixtureTime(offset uint64) *timestamppb.Timestamp {
	return &timestamppb.Timestamp{Seconds: 1893455900 + int64(offset)}
}

func wireExecution(e Execution, err error) (*pb.Execution, error) {
	if err != nil {
		return nil, status.Error(codes.NotFound, "execution not found")
	}
	out := &pb.Execution{Execution: &pb.ExecutionRef{WorkspaceId: e.Request.WorkspaceID, ExecutionId: e.Request.ExecutionID}, LastSequence: e.LastEvent, StartedAt: fixtureTime(0)}
	switch e.State {
	case Running:
		out.State = pb.State_STATE_RUNNING
	case CancelRequested:
		out.State = pb.State_STATE_CANCEL_REQUESTED
	case Unknown:
		out.State = pb.State_STATE_OUTCOME_UNKNOWN
		out.EndedAt = fixtureTime(e.LastEvent)
		out.Outcome = &pb.Execution_Error{Error: &pb.Failure{Code: "OUTCOME_UNKNOWN"}}
	case Failed:
		out.State = pb.State_STATE_FAILED
		out.EndedAt = fixtureTime(e.LastEvent)
		out.Outcome = &pb.Execution_Error{Error: &pb.Failure{Code: "INTERNAL"}}
	case Cancelled:
		out.State = pb.State_STATE_CANCELLED
		out.EndedAt = fixtureTime(e.LastEvent)
	case Succeeded:
		out.State = pb.State_STATE_SUCCEEDED
		out.EndedAt = fixtureTime(e.LastEvent)
		out.Usage = map[string]uint64{"model_calls": 1}
		out.Outcome = &pb.Execution_Output{Output: &pb.Value{Content: &pb.Value_Json{Json: e.Output}}}
	default:
		return nil, status.Error(codes.Internal, "unexpected fixture state")
	}
	return out, nil
}

func (s *triageServer) GetExecution(_ context.Context, r *pb.ExecutionRef) (*pb.Execution, error) {
	return wireExecution(s.worker.Get(r.WorkspaceId, r.ExecutionId))
}

func (s *triageServer) Cancel(_ context.Context, r *pb.ExecutionRef) (*pb.Execution, error) {
	return wireExecution(s.worker.Cancel(r.WorkspaceId, r.ExecutionId))
}

func (s *triageServer) StreamEvents(r *pb.StreamRequest, stream grpc.ServerStreamingServer[pb.StreamItem]) error {
	ref := r.Execution
	after := r.AfterSequence
	ticker := time.NewTicker(10 * time.Millisecond)
	defer ticker.Stop()
	for {
		snapshot, err := s.worker.Get(ref.GetWorkspaceId(), ref.GetExecutionId())
		if err != nil {
			return status.Error(codes.NotFound, "execution not found")
		}
		events, err := s.worker.EventsAfter(ref.WorkspaceId, ref.ExecutionId, after)
		if err != nil {
			return status.Error(codes.NotFound, "execution not found")
		}
		for _, event := range events {
			wire := &pb.Event{
				Execution: ref, EventId: fmt.Sprintf("%s:%d", event.ExecutionID, event.Sequence),
				Sequence: event.Sequence, Type: event.Type,
				OccurredAt: fixtureTime(event.Sequence), PayloadSchemaVersion: "1",
			}
			if event.Type == "PROGRESS" {
				wire.Payload = &pb.Value{Content: &pb.Value_Json{Json: event.Payload}}
			}
			if err := stream.Send(&pb.StreamItem{Item: &pb.StreamItem_Event{Event: wire}}); err != nil {
				return err
			}
			after = event.Sequence
		}
		if snapshot.State != Running && snapshot.State != CancelRequested {
			return nil
		}
		select {
		case <-stream.Context().Done():
			return stream.Context().Err()
		case <-ticker.C:
		}
	}
}
