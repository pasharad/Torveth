//go:build interop

package runtime

import (
	"context"
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/proto"
	pb "torveth/gen/platform/runtime/v1"
)

func TestJournalProcess(t *testing.T) {
	if os.Getenv("TORVETH_CHILD") == "" {
		t.Skip("child process only")
	}
	w, err := OpenWorker(os.Getenv("TORVETH_CHILD"))
	require.NoError(t, err)
	w.committed = func(phase string) {
		if phase == os.Getenv("TORVETH_CRASH") {
			os.Exit(75)
		}
	}
	s, err := NewWorkerServer(t.Context(), w)
	require.NoError(t, err)
	l, err := net.Listen("tcp4", "127.0.0.1:0")
	require.NoError(t, err)
	fmt.Println(l.Addr().(*net.TCPAddr).Port)
	require.NoError(t, s.Serve(l))
}

func recoveryClient(t *testing.T, ctx context.Context, path, phase, language string) (pb.RuntimeWorkerClient, *exec.Cmd) {
	t.Helper()
	var address string
	var cmd *exec.Cmd
	if language == "go" {
		cmd = exec.CommandContext(ctx, os.Args[0], "-test.run=^TestJournalProcess$")
		cmd.Env = append(os.Environ(), "TORVETH_CHILD="+path, "TORVETH_CRASH="+phase)
		address, cmd = startProcess(t, cmd)
	} else {
		address, cmd = pythonWorker(t, ctx, "--database", path, "--crash-at", phase)
	}
	conn, err := grpc.NewClient(address, grpc.WithTransportCredentials(insecure.NewCredentials()), grpc.WithDisableRetry())
	require.NoError(t, err)
	t.Cleanup(func() { _ = conn.Close() })
	return pb.NewRuntimeWorkerClient(conn), cmd
}

func TestLostAcknowledgement(t *testing.T) {
	for _, language := range []string{"go", "python"} {
		for _, tc := range []struct {
			phase  string
			held   bool
			state  pb.State
			events []string
		}{
			{"admission", true, pb.State_STATE_RUNNING, []string{"STARTED"}},
			{"admission", false, pb.State_STATE_OUTCOME_UNKNOWN, []string{"STARTED", "OUTCOME_UNKNOWN"}},
			{"completion", false, pb.State_STATE_SUCCEEDED, []string{"STARTED", "COMPLETED"}},
			{"cancellation", true, pb.State_STATE_CANCELLED, []string{"STARTED", "CANCEL_REQUESTED", "CANCELLED"}},
		} {
			t.Run(language+"/"+tc.phase+"/"+tc.state.String(), func(t *testing.T) {
				ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
				defer cancel()
				db := filepath.Join(t.TempDir(), "worker.sqlite")
				req := new(pb.ExecuteRequest)
				readDemo(t, "execute", req)
				if tc.held {
					req.Config.Content = &pb.Value_Json{Json: []byte(`{"hold":true}`)}
				}
				first, cmd := recoveryClient(t, ctx, db, tc.phase, language)
				_, err := first.Execute(ctx, req)
				if tc.phase == "cancellation" {
					require.NoError(t, err)
					_, err = first.Cancel(ctx, req.Execution)
				}
				require.Equal(t, codes.Unavailable, status.Code(err))
				require.Error(t, cmd.Wait())
				require.Equal(t, 75, cmd.ProcessState.ExitCode())

				// Keep the crash point armed. A second admission or terminal write would
				// kill this process too. Query before retry so fresh execution cannot pass.
				next, _ := recoveryClient(t, ctx, db, tc.phase, language)
				stored, err := next.GetExecution(ctx, req.Execution)
				require.NoError(t, err)
				require.Equal(t, tc.state, stored.State)
				require.EqualValues(t, len(tc.events), stored.LastSequence)
				if tc.state == pb.State_STATE_SUCCEEDED {
					expected := new(pb.Execution)
					readDemo(t, "result", expected)
					require.True(t, proto.Equal(expected, stored))
				}
				if tc.state == pb.State_STATE_OUTCOME_UNKNOWN {
					require.Equal(t, "OUTCOME_UNKNOWN", stored.GetError().GetCode())
					require.False(t, stored.GetError().GetRetryable())
				}
				req.AttemptId = "new-attempt"
				req.Input.Content = &pb.Value_Json{Json: []byte(`{"actual":503,"expected":200,"verdict":"FAIL"}`)}
				retry, err := next.Execute(ctx, req)
				require.NoError(t, err)
				require.True(t, proto.Equal(stored, retry))
				req.Input.Content = &pb.Value_Json{Json: []byte(`{"actual":502,"expected":200,"verdict":"FAIL"}`)}
				_, err = next.Execute(ctx, req)
				require.Equal(t, codes.AlreadyExists, status.Code(err))
				final, err := next.Cancel(ctx, req.Execution)
				require.NoError(t, err)
				if tc.state == pb.State_STATE_RUNNING {
					require.Equal(t, pb.State_STATE_CANCELLED, final.State)
					tc.events = append(tc.events, "CANCEL_REQUESTED", "CANCELLED")
				} else {
					require.True(t, proto.Equal(stored, final))
				}
				for after := range len(tc.events) + 1 {
					stream, err := next.StreamEvents(ctx, &pb.StreamRequest{Execution: req.Execution, AfterSequence: uint64(after)})
					require.NoError(t, err)
					for i, kind := range tc.events[after:] {
						item, err := stream.Recv()
						require.NoError(t, err)
						require.Equal(t, kind, item.GetEvent().GetType())
						require.EqualValues(t, after+i+1, item.GetEvent().GetSequence())
						require.True(t, proto.Equal(req.Execution, item.GetEvent().GetExecution()))
					}
					_, err = stream.Recv()
					require.ErrorIs(t, err, io.EOF)
				}
			})
		}
	}
}
