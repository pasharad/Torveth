package sdk

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	pb "torveth/gen/platform/runtime/v1"
	"torveth/internal/runtime"
)

// Serve runs one trusted plugin on a loopback TCP listener, with its own journal.
func Serve(ctx context.Context, l net.Listener, journal string, m Manifest, component any) error {
	addr, ok := l.Addr().(*net.TCPAddr)
	if !ok || !addr.IP.IsLoopback() || journal == "" {
		return errors.New("loopback listener and journal required")
	}
	raw, err := json.Marshal(m)
	if err != nil {
		return err
	}
	w, err := runtime.OpenWorker(journal)
	if err != nil {
		return err
	}
	defer w.Close()
	server, err := runtime.NewPluginServer(w, raw, func(ctx context.Context, r *pb.ExecuteRequest, emit func(int) error) (out []byte, err error) {
		defer func() {
			if recover() != nil {
				out = nil
				err = errors.New("plugin failed")
			}
		}()
		i := Invocation{WorkspaceID: r.Execution.WorkspaceId, ProjectID: r.ProjectId, RunID: r.RunId, NodeID: r.NodeRunId, ExecutionID: r.Execution.ExecutionId, AttemptID: r.AttemptId, ModelProfile: r.ModelProfileRef, Progress: emit}
		var c Check
		if err = json.Unmarshal(r.Config.GetJson(), &i.Config); err != nil {
			return nil, err
		}
		if err = json.Unmarshal(r.Input.GetJson(), &c); err != nil {
			return nil, err
		}
		res, err := Invoke(ctx, m, component, i, c)
		if err != nil {
			return nil, err
		}
		return json.Marshal(res)
	})
	if err != nil {
		return err
	}
	stop := context.AfterFunc(ctx, server.Stop)
	defer stop()
	return server.Serve(l)
}
