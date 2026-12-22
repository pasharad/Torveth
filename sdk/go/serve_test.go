package sdk

import (
	"context"
	"encoding/json"
	"net"
	"path/filepath"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/protobuf/encoding/prototext"
	"torveth/contracts"
	pb "torveth/gen/platform/runtime/v1"
)

func TestCancelActiveAgent(t *testing.T) {
	m := Describe("qa.wait", "Wait", "1.0.0", "agent", []byte("wait"), nil)
	raw, err := json.Marshal(m)
	require.NoError(t, err)
	_, descriptor, err := contracts.ParsePlugin(raw)
	require.NoError(t, err)
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	l, err := net.Listen("tcp4", "127.0.0.1:0")
	require.NoError(t, err)
	started := make(chan struct{})
	done := make(chan error, 1)
	path := filepath.Join(t.TempDir(), "worker.db")
	go func() {
		done <- Serve(ctx, l, path, m, AgentFunc(func(ctx context.Context, _ Invocation, _ Check) (Result, error) {
			close(started)
			<-ctx.Done()
			return Result{}, ctx.Err()
		}))
	}()
	conn, err := grpc.NewClient(l.Addr().String(), grpc.WithTransportCredentials(insecure.NewCredentials()))
	require.NoError(t, err)
	defer conn.Close()
	c := pb.NewRuntimeWorkerClient(conn)
	r := new(pb.ExecuteRequest)
	require.NoError(t, prototext.Unmarshal([]byte(contracts.DemoExecute), r))
	r.ComponentRef = descriptor.Component
	reply := make(chan error, 1)
	go func() { _, err := c.Execute(ctx, r); reply <- err }()
	select {
	case <-started:
	case err := <-reply:
		t.Fatalf("early execution response: %v", err)
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	_, err = c.Cancel(ctx, r.Execution)
	require.NoError(t, err)
	require.NoError(t, <-reply)
	final, err := c.GetExecution(ctx, r.Execution)
	require.NoError(t, err)
	require.Equal(t, pb.State_STATE_CANCELLED, final.State)
	cancel()
	require.NoError(t, <-done)
}
