//go:build integration && interop

package runtime

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"go.temporal.io/sdk/testsuite"
	"go.temporal.io/sdk/worker"
	"go.temporal.io/sdk/workflow"
	"torveth/examples"
	pb "torveth/gen/platform/runtime/v1"
	"torveth/internal/control"
	"torveth/internal/fixture"
)

type response map[string]any

func TestControlPlane(t *testing.T) {
	dsn := os.Getenv("TORVETH_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TORVETH_TEST_DATABASE_URL to a disposable database")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Minute)
	defer cancel()
	store, err := control.Open(ctx, dsn)
	require.NoError(t, err)
	defer store.Close()
	require.NoError(t, store.Migrate(ctx))
	require.NoError(t, store.Migrate(ctx))
	path, _ := exec.LookPath("temporal")
	server, err := testsuite.StartDevServer(ctx, testsuite.DevServerOptions{ExistingPath: path})
	require.NoError(t, err)
	defer server.Stop()
	api := control.API{Store: store, Temporal: server.Client()}
	d := control.Dispatcher{Store: store, Clients: map[string]pb.RuntimeWorkerClient{}}
	_, port, err := net.SplitHostPort(goWorker(t))
	require.NoError(t, err)
	for name, p := range map[string]string{"eino": port, "langgraph": startTriage(t, ctx)} {
		conn, err := fixture.DialRuntime(p)
		require.NoError(t, err)
		defer conn.Close()
		d.Clients[name] = pb.NewRuntimeWorkerClient(conn)
	}
	w := worker.New(api.Temporal, fixture.ControlQueue, worker.Options{})
	d.Register(w)
	require.NoError(t, w.Start())
	defer func() { w.Stop() }()
	httpServer := httptest.NewServer(api.Handler())
	defer httpServer.Close()
	_, owner, err := store.Provision(ctx, uuid.NewString())
	require.NoError(t, err)
	viewerID, viewer, err := store.Provision(ctx, uuid.NewString())
	require.NoError(t, err)
	call := func(token, method, route, body, key string) (int, []byte) {
		req, err := http.NewRequestWithContext(ctx, method, httpServer.URL+route, strings.NewReader(body))
		if err != nil {
			t.Error(err)
			return 0, nil
		}
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("Idempotency-Key", key)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Error(err)
			return 0, nil
		}
		defer res.Body.Close()
		var b bytes.Buffer
		_, err = b.ReadFrom(res.Body)
		if err != nil {
			t.Error(err)
		}
		return res.StatusCode, b.Bytes()
	}
	check := func(token, method, route, body, key string, expected int) response {
		t.Helper()
		code, b := call(token, method, route, body, key)
		require.Equal(t, expected, code, "%s: %s", route, b)
		var res response
		if b[0] == '[' {
			var rows []response
			require.NoError(t, json.Unmarshal(b, &rows))
			return response{"count": len(rows)}
		}
		require.NoError(t, json.Unmarshal(b, &res))
		return res
	}
	post := func(route, body string) string {
		t.Helper()
		return check(owner, "POST", route, body, "", 200)["id"].(string)
	}
	check("", "GET", "/ready", "", "", 200)
	check("bad", "GET", "/v1/me", "", "", 401)
	ws := "/v1/workspaces/" + post("/v1/workspaces", `{"name":"team"}`)
	project := ws + "/projects/" + post(ws+"/projects", `{"name":"QA","description":"Release checks"}`)
	check(owner, "POST", ws+"/projects", `{"name":"Too long","description":"`+strings.Repeat("a", 501)+`"}`, "", 400)
	_, projects := call(owner, "GET", ws+"/projects", "", "")
	require.Contains(t, string(projects), `"description":"Release checks"`)
	check(viewer, "GET", project+"/runs", "", "", 404)
	check(owner, "PUT", ws+"/members/"+viewerID, `{"role":"viewer"}`, "", 200)
	check(viewer, "POST", ws+"/projects", `{"name":"denied"}`, "", 403)
	check(viewer, "GET", project+"/runs", "", "", 200)
	other := "/v1/workspaces/" + post("/v1/workspaces", `{"name":"other"}`)
	check(owner, "GET", other+strings.TrimPrefix(project, ws)+"/runs", "", "", 404)
	check(owner, "POST", project+"/workflows/validate", `{}`, "", 400)
	issue := check(owner, "POST", project+"/workflows/validate", strings.Replace(examples.APIQA, "planner@1.0.0", "planner@unknown", 1), "", 400)
	require.Equal(t, "plan", issue["node_id"])
	check(owner, "POST", project+"/workflows/validate", examples.APIQA, "", 200)
	draftBody := `{"name":"test","graph":` + examples.APIQA + `}`
	draft := project + "/workflows/" + post(project+"/workflows", draftBody)
	for index, framework := range []string{"eino", "langgraph"} {
		component := post(ws+"/components", `{"framework":"`+framework+`"}`)
		trust := ws + "/components/" + component + "/trust"
		publish := fmt.Sprintf(`{"component":%q,"revision":%d}`, component, index+1)
		check(owner, "POST", draft+"/publish", publish, "", 403)
		check(owner, "PUT", trust, `{"approved":true}`, "", 200)
		version := post(draft+"/publish", publish)
		_, err = store.Exec(ctx, `UPDATE versions SET graph='{}' WHERE id=$1`, version)
		require.Error(t, err)
		body := `{"version":"` + version + `","scenario":"unavailable"}`
		runs := project + "/runs"
		replies := make(chan string, 4)
		for range 4 {
			go func() {
				code, b := call(owner, "POST", runs, body, framework)
				if code != 200 {
					t.Errorf("start %s", b)
				}
				replies <- string(b)
			}()
		}
		first := <-replies
		for range 3 {
			require.Equal(t, first, <-replies)
		}
		var started response
		require.NoError(t, json.Unmarshal([]byte(first), &started))
		id := started["id"].(string)
		check(owner, "POST", runs, strings.Replace(body, "unavailable", "healthy", 1), framework, 409)
		run := runs + "/" + id
		require.NoError(t, api.Reconcile(ctx, id))
		// Simulate a lost start acknowledgement and verify adoption of the same Temporal execution.
		original := check(owner, "GET", run, "", "", 200)["temporal_run"]
		_, err = store.Exec(ctx, `UPDATE projections SET temporal_run=NULL,state='PENDING_START' WHERE run=$1`, id)
		require.NoError(t, err)
		require.NoError(t, api.Reconcile(ctx, id))
		require.NoError(t, api.Reconcile(ctx, id))
		current := check(owner, "GET", run, "", "", 200)
		require.Equal(t, original, current["temporal_run"])
		require.Equal(t, "WAITING_APPROVAL", current["state"])
		gate := current["report"].(map[string]any)["Nodes"].(map[string]any)["review"].(map[string]any)["Approval"].(map[string]any)["ID"].(string)
		w.Stop()
		w = worker.New(api.Temporal, fixture.ControlQueue, worker.Options{})
		d.Register(w)
		require.NoError(t, w.Start())
		check(owner, "PUT", draft, fmt.Sprintf(`{"revision":%d,`, index+1)+draftBody[1:], "", 200)
		decision := `{"id":"` + gate + `","action":"approve","reason":"Checked target"}`
		check(owner, "POST", run+"/decisions", strings.Replace(decision, "Checked target", "  ", 1), "", 400)
		check(viewer, "POST", run+"/decisions", decision, "", 403)
		check(owner, "POST", run+"/decisions", decision, "", 200)
		wait := func(id, state string) {
			t.Helper()
			require.Eventually(t, func() bool {
				if err := api.Reconcile(ctx, id); err != nil {
					t.Log(err)
					return false
				}
				var s string
				return store.QueryRow(ctx, "SELECT state FROM projections WHERE run=$1", id).Scan(&s) == nil && s == state
			}, 10*time.Second, 100*time.Millisecond)
		}
		wait(id, "COMPLETED")
		replayer := worker.NewWorkflowReplayer()
		replayer.RegisterWorkflow(fixture.RunDAGV3)
		require.NoError(t, replayer.ReplayWorkflowExecution(ctx, api.Temporal.WorkflowService(), nil, "default", workflow.Execution{ID: id, RunID: original.(string)}))
		current = check(owner, "GET", run, "", "", 200)
		require.Equal(t, version, current["version"])
		require.Contains(t, fmt.Sprint(current["report"]), "received 503")
		approval := current["report"].(map[string]any)["Nodes"].(map[string]any)["review"].(map[string]any)["Approval"].(map[string]any)
		require.Equal(t, "Checked target", approval["Reason"])
		_, err = time.Parse(time.RFC3339Nano, approval["DecidedAt"].(string))
		require.NoError(t, err)
		ref := &pb.ExecutionRef{WorkspaceId: strings.TrimPrefix(ws, "/v1/workspaces/"), ExecutionId: original.(string) + "/triage/1"}
		_, err = d.Clients[framework].GetExecution(ctx, ref)
		require.NoError(t, err)
		ref.WorkspaceId = "demo"
		_, err = d.Clients[framework].GetExecution(ctx, ref)
		require.Error(t, err)
		require.Greater(t, check(owner, "GET", run+"/events", "", "", 200)["count"].(int), 2)
		second := check(owner, "POST", runs, body, framework+"-cancel", 200)["id"].(string)
		wait(second, "WAITING_APPROVAL")
		check(owner, "POST", runs+"/"+second+"/cancel", "", "", 200)
		wait(second, "CANCELLED")
		check(owner, "PUT", trust, `{"approved":false}`, "", 200)
		check(owner, "POST", runs, body, framework+"-revoked", 403)
	}
	check(owner, "GET", ws+"/components", "", "", 200)
	check(owner, "GET", ws+"/audit", "", "", 200)
	check(owner, "PUT", ws+"/members/"+viewerID, `{"role":"removed"}`, "", 200)
	check(viewer, "GET", project+"/runs", "", "", 404)
}
