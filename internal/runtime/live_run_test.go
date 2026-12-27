//go:build integration && interop

package runtime

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"go.temporal.io/sdk/testsuite"
	"go.temporal.io/sdk/worker"
	"torveth/examples"
	pb "torveth/gen/platform/runtime/v1"
	"torveth/internal/control"
	"torveth/internal/fixture"
)

type sseEvent struct {
	id, event, data string
}

// openStream opens an SSE response and streams parsed events on the returned
// channel. The request stays open until ctx is cancelled or the server ends it.
func openStream(t *testing.T, ctx context.Context, url, token, lastEventID string) (*http.Response, <-chan sseEvent) {
	t.Helper()
	req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
	require.NoError(t, err)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if lastEventID != "" {
		req.Header.Set("Last-Event-ID", lastEventID)
	}
	res, err := (&http.Client{}).Do(req)
	require.NoError(t, err)
	events := make(chan sseEvent, 64)
	go func() {
		defer close(events)
		defer res.Body.Close()
		scanner := bufio.NewScanner(res.Body)
		scanner.Buffer(make([]byte, 64*1024), 1<<20)
		var ev sseEvent
		for scanner.Scan() {
			line := scanner.Text()
			if line == "" {
				if ev.event != "" || ev.data != "" {
					events <- ev
				}
				ev = sseEvent{}
				continue
			}
			if strings.HasPrefix(line, ":") {
				continue
			}
			key, value, _ := strings.Cut(line, ":")
			value = strings.TrimPrefix(value, " ")
			switch key {
			case "id":
				ev.id = value
			case "event":
				ev.event = value
			case "data":
				ev.data = value
			}
		}
	}()
	return res, events
}

func nextEvent(t *testing.T, events <-chan sseEvent, timeout time.Duration) sseEvent {
	t.Helper()
	select {
	case ev, ok := <-events:
		require.True(t, ok, "stream closed before the expected event")
		return ev
	case <-time.After(timeout):
		t.Fatal("timed out waiting for a stream event")
		return sseEvent{}
	}
}

func TestLiveRunStreamAndApproval(t *testing.T) {
	dsn := os.Getenv("TORVETH_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TORVETH_TEST_DATABASE_URL to a disposable database")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Minute)
	defer cancel()
	t.Setenv("TORVETH_ALLOW_LOCAL_PROVIDERS", "1")
	t.Setenv("TORVETH_CREDENTIAL_KEY", "MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE=")
	store, err := control.Open(ctx, dsn)
	require.NoError(t, err)
	defer store.Close()
	require.NoError(t, store.Migrate(ctx))
	path, _ := exec.LookPath("temporal")
	server, err := testsuite.StartDevServer(ctx, testsuite.DevServerOptions{ExistingPath: path})
	require.NoError(t, err)
	defer server.Stop()
	api := control.API{Store: store, Temporal: server.Client()}
	d := control.Dispatcher{Store: store, Clients: map[string]pb.RuntimeWorkerClient{}}
	_, triagePort, err := net.SplitHostPort(goWorker(t))
	require.NoError(t, err)
	conn, err := fixture.DialRuntime(triagePort)
	require.NoError(t, err)
	defer conn.Close()
	d.Clients["eino"] = pb.NewRuntimeWorkerClient(conn)
	w := worker.New(api.Temporal, fixture.ControlQueue, worker.Options{})
	d.Register(w)
	require.NoError(t, w.Start())
	defer w.Stop()
	srv := httptest.NewServer(api.Handler())
	defer srv.Close()
	_, owner, err := store.Provision(ctx, uuid.NewString())
	require.NoError(t, err)
	viewerID, viewer, err := store.Provision(ctx, uuid.NewString())
	require.NoError(t, err)

	call := func(token, method, route, body string) (int, []byte) {
		req, err := http.NewRequestWithContext(ctx, method, srv.URL+route, strings.NewReader(body))
		require.NoError(t, err)
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		req.Header.Set("Idempotency-Key", uuid.NewString())
		res, err := http.DefaultClient.Do(req)
		require.NoError(t, err)
		defer res.Body.Close()
		var b bytes.Buffer
		_, err = b.ReadFrom(res.Body)
		require.NoError(t, err)
		return res.StatusCode, b.Bytes()
	}
	check := func(token, method, route, body string, expected int) response {
		t.Helper()
		code, b := call(token, method, route, body)
		require.Equal(t, expected, code, "%s %s: %s", method, route, b)
		var res response
		if len(b) > 0 && b[0] == '[' {
			var rows []response
			require.NoError(t, json.Unmarshal(b, &rows))
			return response{"count": len(rows)}
		}
		require.NoError(t, json.Unmarshal(b, &res))
		return res
	}
	idOf := func(route, body string) string {
		t.Helper()
		return check(owner, "POST", route, body, 200)["id"].(string)
	}
	waitState := func(id string, states ...string) string {
		t.Helper()
		var got string
		require.Eventually(t, func() bool {
			_ = api.Reconcile(ctx, id)
			var s string
			if err := store.QueryRow(ctx, "SELECT state FROM projections WHERE run=$1", id).Scan(&s); err != nil {
				return false
			}
			got = s
			for _, want := range states {
				if s == want {
					return true
				}
			}
			return false
		}, 30*time.Second, 100*time.Millisecond, "want %v got %s", states, got)
		return got
	}

	wsID := idOf("/v1/workspaces", `{"name":"live-run"}`)
	ws := "/v1/workspaces/" + wsID
	project := ws + "/projects/" + idOf(ws+"/projects", `{"name":"QA","description":"Live run"}`)
	check(owner, "PUT", ws+"/members/"+viewerID, `{"role":"viewer"}`, 200)
	component := idOf(ws+"/components", `{"framework":"eino"}`)
	check(owner, "PUT", ws+"/components/"+component+"/trust", `{"approved":true}`, 200)
	draft := project + "/workflows/" + idOf(project+"/workflows", `{"name":"live","graph":`+examples.APIQA+`}`)
	version := idOf(draft+"/publish", fmt.Sprintf(`{"component":%q,"revision":1}`, component))
	runID := idOf(project+"/runs", fmt.Sprintf(`{"version":%q,"scenario":"healthy"}`, version))
	runPath := project + "/runs/" + runID
	waitState(runID, "WAITING_APPROVAL")

	// Access control on the stream endpoint.
	code, b := call("", "GET", runPath+"/stream", "")
	require.Equal(t, 401, code, "%s", b)
	other := "/v1/workspaces/" + idOf("/v1/workspaces", `{"name":"live-other"}`)
	code, b = call(owner, "GET", other+strings.TrimPrefix(runPath, ws)+"/stream", "")
	require.Equal(t, 404, code, "%s", b)
	code, b = call(viewer, "GET", runPath+"/stream?after=abc", "")
	require.Equal(t, 400, code, "%s", b)

	// A viewer opens the live stream and immediately receives the current snapshot.
	streamCtx, stopStream := context.WithCancel(ctx)
	defer stopStream()
	res, events := openStream(t, streamCtx, srv.URL+runPath+"/stream", viewer, "")
	require.Equal(t, 200, res.StatusCode)
	require.Equal(t, "text/event-stream", res.Header.Get("Content-Type"))
	first := nextEvent(t, events, 10*time.Second)
	require.Equal(t, "run", first.event)
	firstSeq, err := strconv.Atoi(first.id)
	require.NoError(t, err)
	require.Positive(t, firstSeq)
	var snapshot map[string]any
	require.NoError(t, json.Unmarshal([]byte(first.data), &snapshot))
	require.Equal(t, runID, snapshot["id"])
	require.Equal(t, "WAITING_APPROVAL", snapshot["state"])
	require.NotNil(t, snapshot["plan"])
	require.NotNil(t, snapshot["report"])

	// Decide with the digest the reviewer saw; the stream follows the transition.
	approval := snapshot["report"].(map[string]any)["Nodes"].(map[string]any)["review"].(map[string]any)["Approval"].(map[string]any)
	digest := approval["OutputDigest"].(string)
	check(owner, "POST", runPath+"/decisions", fmt.Sprintf(`{"id":%q,"action":"approve","reason":"Checked","digest":"sha256:%s"}`, approval["ID"], strings.Repeat("f", 64)), 409)
	check(owner, "POST", runPath+"/decisions", fmt.Sprintf(`{"id":%q,"action":"approve","reason":"Checked","digest":%q}`, approval["ID"], digest), 200)
	waitState(runID, "COMPLETED")

	lastSeq := firstSeq
	sawCompleted := false
	for {
		ev := nextEvent(t, events, 15*time.Second)
		if ev.event == "end" {
			break
		}
		require.Equal(t, "run", ev.event)
		seq, err := strconv.Atoi(ev.id)
		require.NoError(t, err)
		require.GreaterOrEqual(t, seq, lastSeq, "stream sequence must not go backwards")
		lastSeq = seq
		var snap map[string]any
		require.NoError(t, json.Unmarshal([]byte(ev.data), &snap))
		if snap["state"] == "COMPLETED" {
			sawCompleted = true
			nodes := snap["report"].(map[string]any)["Nodes"].(map[string]any)
			require.Equal(t, "SUCCEEDED", nodes["report"].(map[string]any)["State"])
		}
	}
	require.True(t, sawCompleted, "stream must deliver the terminal snapshot before end")
	require.Greater(t, lastSeq, firstSeq)
	stopStream()

	// Reconnecting with the last seen sequence resumes without a duplicate snapshot.
	res2, events2 := openStream(t, ctx, srv.URL+runPath+"/stream", viewer, strconv.Itoa(lastSeq))
	require.Equal(t, 200, res2.StatusCode)
	end := nextEvent(t, events2, 10*time.Second)
	require.Equal(t, "end", end.event)
	select {
	case extra, ok := <-events2:
		require.False(t, ok, "unexpected event after end: %+v", extra)
	case <-time.After(2 * time.Second):
		t.Fatal("stream did not close after end")
	}

	// A cursor behind the latest sequence receives the current snapshot then end.
	res3, events3 := openStream(t, ctx, srv.URL+runPath+"/stream?after=0", viewer, "")
	require.Equal(t, 200, res3.StatusCode)
	replayed := nextEvent(t, events3, 10*time.Second)
	require.Equal(t, "run", replayed.event)
	require.Equal(t, strconv.Itoa(lastSeq), replayed.id)
	require.Equal(t, "end", nextEvent(t, events3, 10*time.Second).event)

	// The stream connection is audited.
	code, b = call(owner, "GET", ws+"/audit", "")
	require.Equal(t, 200, code, "%s", b)
	require.Contains(t, string(b), "run.stream")
}
