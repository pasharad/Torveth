//go:build interop

package runtime

import (
	"bufio"
	"context"
	"io"
	"net"
	"os"
	"os/exec"
	"strconv"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/encoding/prototext"
	"google.golang.org/protobuf/proto"
	"torveth/contracts"
	pb "torveth/gen/platform/runtime/v1"
)

func readDemo(t *testing.T, name string, msg proto.Message) {
	t.Helper()
	data, err := os.ReadFile("../../contracts/testdata/" + name + ".textproto")
	require.NoError(t, err)
	require.NoError(t, prototext.Unmarshal(data, msg))
}

func pythonWorker(t *testing.T, ctx context.Context, options ...string) (string, *exec.Cmd) {
	cmd := exec.CommandContext(ctx, "python3", append([]string{"-IB", "../../contracts/interop_worker.py"}, options...)...)
	return startProcess(t, cmd)
}

func startProcess(t *testing.T, cmd *exec.Cmd) (string, *exec.Cmd) {
	cmd.Stderr = os.Stderr
	stdout, err := cmd.StdoutPipe()
	require.NoError(t, err)
	require.NoError(t, cmd.Start())
	t.Cleanup(func() {
		if cmd.ProcessState == nil {
			_ = cmd.Process.Kill()
			_ = cmd.Wait()
		}
	})
	scanner := bufio.NewScanner(stdout)
	require.True(t, scanner.Scan(), "worker exited before reporting its port")
	port, err := strconv.ParseUint(scanner.Text(), 10, 16)
	require.NoError(t, err)
	require.NotZero(t, port)
	return net.JoinHostPort("127.0.0.1", scanner.Text()), cmd
}

func goWorker(t *testing.T) string {
	t.Helper()
	server, err := NewTriageServer(t.Context())
	require.NoError(t, err)
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	require.NoError(t, err)
	t.Cleanup(server.Stop)
	go server.Serve(listener)
	return listener.Addr().String()
}

func TestPythonClient(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "python3", "-IB", "../../contracts/interop.py", goWorker(t))
	output, err := cmd.CombinedOutput()
	require.NoError(t, err, "%s", output)
}

func TestWorkerConformance(t *testing.T) {
	for _, language := range []string{"go", "python"} {
		t.Run(language, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
			defer cancel()
			req := new(pb.ExecuteRequest)
			readDemo(t, "execute", req)
			var address string
			if language == "python" {
				address, _ = pythonWorker(t, ctx)
			} else {
				address = goWorker(t)
			}
			conn, err := grpc.NewClient(address, grpc.WithTransportCredentials(insecure.NewCredentials()))
			require.NoError(t, err)
			defer conn.Close()
			client := pb.NewRuntimeWorkerClient(conn)
			health, err := client.Health(ctx, &pb.HealthRequest{})
			require.NoError(t, err)
			require.True(t, health.Ready)
			caps, err := client.Capabilities(ctx, &pb.CapabilitiesRequest{})
			require.NoError(t, err)
			require.Contains(t, caps.Languages, language)
			framework := map[string]string{"go": "eino", "python": "langgraph"}[language]
			require.Contains(t, caps.Features, framework)
			agent, err := contracts.Resolve(framework)
			require.NoError(t, err)
			manifest, err := client.GetManifest(ctx, agent.Manifest.Component)
			require.NoError(t, err)
			require.True(t, proto.Equal(manifest, agent.Manifest))
			for _, raw := range []string{`{}`, `{"hold":false}`, `{"hold":true,"hold":true}`} {
				validation, err := client.ValidateConfig(ctx, &pb.ConfigRequest{Component: manifest.Component, Config: &pb.Value{Content: &pb.Value_Json{Json: []byte(raw)}}})
				require.NoError(t, err)
				require.Equal(t, raw == `{}`, len(validation.Errors) == 0)
			}
			bad := proto.Clone(manifest.Component).(*pb.ComponentRef)
			bad.Digest = "sha256:wrong"
			_, err = client.GetManifest(ctx, bad)
			require.Equal(t, codes.NotFound, status.Code(err))
			require.Subset(t, caps.Features, []string{"cancellation", "structured-output", "event-replay"})
			checkAdmission(t, ctx, client, proto.Clone(req).(*pb.ExecuteRequest))
			results := make(chan error, 8)
			for i := range 8 {
				duplicate := proto.Clone(req).(*pb.ExecuteRequest)
				duplicate.Execution.ExecutionId = "concurrent"
				duplicate.IdempotencyKey = "concurrent"
				duplicate.AttemptId = strconv.Itoa(i)
				go func() {
					r, err := client.Execute(ctx, duplicate)
					if err == nil && (r.LastSequence != 2 || r.State != pb.State_STATE_SUCCEEDED) {
						err = io.ErrUnexpectedEOF
					}
					results <- err
				}()
			}
			for range 8 {
				require.NoError(t, <-results)
			}
			checkCancellation(t, ctx, client, req)
			req.Execution.ExecutionId = "healthy"
			req.ComponentRef = manifest.Component
			req.IdempotencyKey = "healthy"
			req.RequiredFeatures = []string{framework}
			req.Config.Content = &pb.Value_Json{Json: []byte(`{}`)}
			req.Input.Content = &pb.Value_Json{Json: []byte(`{"actual":200,"expected":200,"verdict":"PASS"}`)}
			result, err := client.Execute(ctx, req)
			require.NoError(t, err)
			require.Equal(t, pb.State_STATE_SUCCEEDED, result.State)
			require.EqualValues(t, 1, result.Usage["model_calls"])
			require.JSONEq(t, `{"summary":"Expected HTTP 200, received 200."}`, string(result.GetOutput().GetJson()))
			req.RunId = "different-run"
			_, err = client.Execute(ctx, req)
			require.Equal(t, codes.AlreadyExists, status.Code(err))
		})
	}
}

func checkAdmission(t *testing.T, ctx context.Context, c pb.RuntimeWorkerClient, req *pb.ExecuteRequest) {
	for _, tc := range []struct {
		change func(*pb.ExecuteRequest)
		code   codes.Code
	}{
		{func(r *pb.ExecuteRequest) { r.RequiredFeatures = []string{"unknown"} }, codes.FailedPrecondition},
		{func(r *pb.ExecuteRequest) { r.ProtocolVersion.Major++ }, codes.FailedPrecondition},
		{func(r *pb.ExecuteRequest) { r.TargetRef = "other" }, codes.InvalidArgument},
		{func(r *pb.ExecuteRequest) {
			r.Input.Content = &pb.Value_Json{Json: []byte(`{"actual":503,"expected":200,"verdict":"PASS"}`)}
		}, codes.InvalidArgument},
		{func(r *pb.ExecuteRequest) {
			r.Input.Content = &pb.Value_Json{Json: []byte(`{"actual":503,"actual":503,"expected":200,"verdict":"FAIL"}`)}
		}, codes.InvalidArgument},
		{func(r *pb.ExecuteRequest) {
			r.Input.Content = &pb.Value_Json{Json: []byte(`{"actual":503,"expected":200,"verdict":"FAIL","extra":1}`)}
		}, codes.InvalidArgument},
		{func(r *pb.ExecuteRequest) { r.Config.Content = &pb.Value_Json{Json: []byte(`{"hold":1}`)} }, codes.InvalidArgument},
	} {
		invalid := proto.Clone(req).(*pb.ExecuteRequest)
		tc.change(invalid)
		_, err := c.Execute(ctx, invalid)
		require.Equal(t, tc.code, status.Code(err))
	}
	_, err := c.GetExecution(ctx, req.Execution)
	require.Equal(t, codes.NotFound, status.Code(err))
	expected := new(pb.Execution)
	readDemo(t, "result", expected)
	result, err := c.Execute(ctx, req)
	require.NoError(t, err)
	require.True(t, proto.Equal(expected, result), "result: %v", result)
	req.AttemptId = "retry"
	req.Input.Content = &pb.Value_Json{Json: []byte(`{"actual":503, "expected":200,"verdict":"FAIL"}`)}
	result, err = c.Execute(ctx, req)
	require.NoError(t, err)
	require.True(t, proto.Equal(expected, result))
	req.Input.Content = &pb.Value_Json{Json: []byte(`{"actual":502,"expected":200,"verdict":"FAIL"}`)}
	_, err = c.Execute(ctx, req)
	require.Equal(t, codes.AlreadyExists, status.Code(err))
	result, err = c.Cancel(ctx, req.Execution)
	require.NoError(t, err)
	require.True(t, proto.Equal(expected, result))
	stream, err := c.StreamEvents(ctx, &pb.StreamRequest{Execution: req.Execution, AfterSequence: 1})
	require.NoError(t, err)
	item, err := stream.Recv()
	require.NoError(t, err)
	require.Equal(t, "COMPLETED", item.GetEvent().GetType())
	_, err = stream.Recv()
	require.ErrorIs(t, err, io.EOF)
}

func checkCancellation(t *testing.T, ctx context.Context, c pb.RuntimeWorkerClient, req *pb.ExecuteRequest) {
	req.RequiredFeatures = []string{"cancellation"}
	req.IdempotencyKey += "/held"
	req.Config.Content = &pb.Value_Json{Json: []byte(`{"hold":true}`)}
	_, err := c.Execute(ctx, req)
	require.Equal(t, codes.AlreadyExists, status.Code(err))
	ref := req.Execution
	ref.ExecutionId = "held"
	running, err := c.Execute(ctx, req)
	require.NoError(t, err)
	require.Equal(t, pb.State_STATE_RUNNING, running.State)
	sub, disconnect := context.WithCancel(ctx)
	defer disconnect()
	stream, err := c.StreamEvents(sub, &pb.StreamRequest{Execution: ref})
	require.NoError(t, err)
	first, err := stream.Recv()
	require.NoError(t, err)
	require.Equal(t, "STARTED", first.GetEvent().GetType())
	disconnect()
	_, err = c.Cancel(ctx, &pb.ExecutionRef{WorkspaceId: "other", ExecutionId: ref.ExecutionId})
	require.Equal(t, codes.NotFound, status.Code(err))
	current, err := c.GetExecution(ctx, ref)
	require.NoError(t, err)
	require.True(t, proto.Equal(running, current))
	stream, err = c.StreamEvents(ctx, &pb.StreamRequest{Execution: ref})
	require.NoError(t, err)
	again, err := stream.Recv()
	require.NoError(t, err)
	require.True(t, proto.Equal(first, again))
	cancelled, err := c.Cancel(ctx, ref)
	require.NoError(t, err)
	require.Equal(t, pb.State_STATE_CANCELLED, cancelled.State)
	require.EqualValues(t, 3, cancelled.LastSequence)
	duplicate, err := c.Cancel(ctx, ref)
	require.NoError(t, err)
	require.True(t, proto.Equal(cancelled, duplicate))
	retry, err := c.Execute(ctx, req)
	require.NoError(t, err)
	require.True(t, proto.Equal(cancelled, retry))
	replay, err := c.StreamEvents(ctx, &pb.StreamRequest{Execution: ref, AfterSequence: 1})
	require.NoError(t, err)
	for i, kind := range []string{"CANCEL_REQUESTED", "CANCELLED"} {
		item, err := stream.Recv()
		require.NoError(t, err)
		event := item.GetEvent()
		require.Equal(t, kind, event.GetType())
		require.EqualValues(t, i+2, event.Sequence)
		require.True(t, proto.Equal(ref, event.Execution))
		copyItem, err := replay.Recv()
		require.NoError(t, err)
		require.True(t, proto.Equal(item, copyItem))
	}
	_, err = stream.Recv()
	require.ErrorIs(t, err, io.EOF)
	_, err = replay.Recv()
	require.ErrorIs(t, err, io.EOF)
}
