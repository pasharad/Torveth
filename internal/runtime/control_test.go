//go:build integration && interop

package runtime

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"go.temporal.io/sdk/testsuite"
	"go.temporal.io/sdk/worker"
	"go.temporal.io/sdk/workflow"
	"torveth/contracts"
	"torveth/examples"
	pb "torveth/gen/platform/runtime/v1"
	"torveth/internal/control"
	"torveth/internal/fixture"
	"torveth/internal/runner"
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
	builds := []string{"eino", "langgraph"}
	packages := map[string]string{}
	if os.Getenv("TORVETH_TEST_SDK") == "1" {
		for _, language := range []string{"go", "python"} {
			program := []string{"python3", "-IB", "../../examples/plugins/python/summary.py"}
			if language == "go" {
				program = []string{filepath.Join(t.TempDir(), "go-summary")}
				out, err := exec.CommandContext(ctx, "go", "build", "-o", program[0], "../../examples/plugins/go").CombinedOutput()
				require.NoError(t, err, "%s", out)
			}
			raw, err := exec.CommandContext(ctx, program[0], program[1:]...).Output()
			require.NoError(t, err)
			var pkg struct{ Manifest json.RawMessage }
			require.NoError(t, json.Unmarshal(raw, &pkg))
			_, m, err := contracts.ParsePlugin(pkg.Manifest)
			require.NoError(t, err)
			key := m.Component.Digest
			builds = append(builds, key)
			packages[key] = string(raw)
			cmd := exec.CommandContext(ctx, program[0], append(program[1:], "--database", filepath.Join(t.TempDir(), "plugin.db"))...)
			address, _ := startProcess(t, cmd)
			_, port, err := net.SplitHostPort(address)
			require.NoError(t, err)
			conn, err := fixture.DialRuntime(port)
			require.NoError(t, err)
			defer conn.Close()
			d.Clients[key] = pb.NewRuntimeWorkerClient(conn)
		}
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
	// Owner provisioning: token returned once, works immediately, and a
	// disabled principal is rejected at authentication.
	provisioned := check(owner, "POST", ws+"/principals", `{"name":"teammate","role":"editor"}`, "", 200)
	teammateID, teammateToken := provisioned["id"].(string), provisioned["token"].(string)
	require.Len(t, teammateToken, 43)
	check(teammateToken, "GET", "/v1/me", "", "", 200)
	check(owner, "PUT", ws+"/principals/"+teammateID, `{"disabled":true}`, "", 200)
	check(teammateToken, "GET", "/v1/me", "", "", 401)
	check(owner, "PUT", ws+"/principals/"+teammateID, `{"disabled":false}`, "", 200)
	check(teammateToken, "GET", "/v1/me", "", "", 200)
	check(viewer, "POST", ws+"/principals", `{"name":"nope"}`, "", 403)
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
	// Workflow templates: built-in seeds are read-only; editors manage custom ones.
	templates := ws + "/workflow-templates"
	_, seededRaw := call(owner, "GET", templates, "", "")
	var seeded []map[string]any
	require.NoError(t, json.Unmarshal(seededRaw, &seeded))
	require.Len(t, seeded, 2)
	require.Equal(t, true, seeded[0]["builtin"])
	builtinTemplate := seeded[0]["id"].(string)
	templateBody := `{"name":"Snapp checkout flow","description":"Smoke the checkout path","graph":` + examples.APIQA + `}`
	check(viewer, "POST", templates, templateBody, "", 403)
	customTemplate := check(teammateToken, "POST", templates, templateBody, "", 200)["id"].(string)
	check(teammateToken, "POST", templates, templateBody, "", 409)
	check(owner, "POST", templates, `{"name":"Bad graph","graph":{"version":"torveth.graph/v0.1","nodes":[{"id":"x","component":"unknown@1.0.0"}],"edges":[]}}`, "", 400)
	check(owner, "PUT", templates+"/"+customTemplate, `{"name":"Snapp checkout flow v2","description":"Updated"}`, "", 200)
	check(viewer, "PUT", templates+"/"+customTemplate, `{"name":"Denied"}`, "", 403)
	check(owner, "PUT", templates+"/"+builtinTemplate, `{"name":"Renamed"}`, "", 409)
	check(owner, "DELETE", templates+"/"+builtinTemplate, "", "", 409)
	check(owner, "PUT", other+"/workflow-templates/"+customTemplate, `{"name":"Cross-workspace"}`, "", 404)
	check(owner, "DELETE", templates+"/"+customTemplate, "", "", 200)
	check(owner, "DELETE", templates+"/"+customTemplate, "", "", 404)
	// Roles: admin > owner > editor > viewer. The workspace creator is admin;
	// owners cannot grant admin/owner or change admin members.
	me := check(owner, "GET", "/v1/me", "", "", 200)
	ownerID := me["id"].(string)
	workspaceOwner := check(owner, "POST", ws+"/principals", `{"name":"workspace-owner","role":"owner"}`, "", 200)
	workspaceOwnerID, workspaceOwnerToken := workspaceOwner["id"].(string), workspaceOwner["token"].(string)
	check(workspaceOwnerToken, "POST", ws+"/principals", `{"name":"owner-cannot-admin","role":"admin"}`, "", 403)
	check(workspaceOwnerToken, "PUT", ws+"/members/"+ownerID, `{"role":"editor"}`, "", 403)
	check(workspaceOwnerToken, "POST", ws+"/principals", `{"name":"owner-onboards","role":"editor"}`, "", 200)
	check(owner, "PUT", ws+"/members/"+workspaceOwnerID, `{"role":"viewer"}`, "", 200)
	check(owner, "PUT", ws+"/members/"+workspaceOwnerID, `{"role":"owner"}`, "", 200)
	// Step types: admin-managed. Built-ins seed on first read and can be
	// disabled (hidden from the palette, rejected in new edits); custom step
	// types carry an admin-supplied output JSON Schema.
	stepTypes := ws + "/step-types"
	_, stRaw := call(owner, "GET", stepTypes, "", "")
	var stRows []map[string]any
	require.NoError(t, json.Unmarshal(stRaw, &stRows))
	require.Len(t, stRows, 11)
	check(viewer, "GET", stepTypes, "", "", 403)
	check(teammateToken, "GET", stepTypes, "", "", 403)
	check(workspaceOwnerToken, "GET", stepTypes, "", "", 403)
	check(owner, "PUT", stepTypes+"/spec@1.0.0/enabled", `{"enabled":false}`, "", 200)
	check(owner, "POST", project+"/workflows/validate", examples.APIQA, "", 400)
	_, catalogRaw := call(owner, "GET", ws+"/step-catalog", "", "")
	require.NotContains(t, string(catalogRaw), `"ref":"spec@1.0.0"`)
	check(owner, "PUT", stepTypes+"/spec@1.0.0/enabled", `{"enabled":true}`, "", 200)
	check(owner, "POST", project+"/workflows/validate", examples.APIQA, "", 200)
	customStep := `{"key":"contract-check","name":"Contract check","description":"Checks contracts","inputs":{"spec":"Spec"},"outputs":{"spec":"Spec"},"output_schema":{"type":"object","required":["summary"],"properties":{"summary":{"type":"string"}}}}`
	check(viewer, "POST", stepTypes, customStep, "", 403)
	check(teammateToken, "POST", stepTypes, customStep, "", 403)
	check(owner, "POST", stepTypes, customStep, "", 200)
	check(owner, "POST", stepTypes, customStep, "", 409)
	check(owner, "POST", stepTypes, `{"key":"planner","name":"Clash","inputs":{"spec":"Spec"},"outputs":{"spec":"Spec"},"output_schema":{"type":"object"}}`, "", 400)
	check(owner, "POST", stepTypes, `{"key":"bad-schema","name":"Bad","inputs":{"spec":"Spec"},"outputs":{"spec":"Spec"},"output_schema":[]}`, "", 400)
	check(owner, "PUT", stepTypes+"/spec@1.0.0", `{"name":"Edited","inputs":{"spec":"Spec"},"outputs":{"spec":"Spec"},"output_schema":{"type":"object"}}`, "", 409)
	check(owner, "DELETE", stepTypes+"/spec@1.0.0", "", "", 409)
	check(owner, "PUT", stepTypes+"/contract-check@1.0.0", `{"name":"Contract check v2","description":"Updated","inputs":{"spec":"Spec"},"outputs":{"spec":"Spec"},"output_schema":{"type":"object","required":["summary"],"properties":{"summary":{"type":"string"}}}}`, "", 200)
	withCustomNode := func(ref string) string {
		var g map[string]any
		require.NoError(t, json.Unmarshal([]byte(examples.APIQA), &g))
		g["nodes"] = append(g["nodes"].([]any), map[string]any{"id": "contract", "component": ref})
		g["edges"] = append(g["edges"].([]any), map[string]any{"from": "spec", "output": "spec", "to": "contract", "input": "spec"})
		raw, err := json.Marshal(g)
		require.NoError(t, err)
		return string(raw)
	}
	customGraph := withCustomNode("contract-check@1.0.0")
	check(owner, "POST", project+"/workflows/validate", customGraph, "", 200)
	check(owner, "POST", ws+"/agents", `{"name":"contract-agent","step_type":"contract-check","instructions":"Check contracts.","tools":["model.complete"]}`, "", 200)
	check(owner, "PUT", stepTypes+"/contract-check@1.0.0/enabled", `{"enabled":false}`, "", 200)
	check(owner, "POST", project+"/workflows/validate", customGraph, "", 400)
	_, catalogRaw = call(owner, "GET", ws+"/step-catalog", "", "")
	require.NotContains(t, string(catalogRaw), "contract-check@1.0.0")
	check(owner, "PUT", stepTypes+"/contract-check@1.0.0/enabled", `{"enabled":true}`, "", 200)
	check(owner, "DELETE", stepTypes+"/contract-check@1.0.0", "", "", 200)
	check(owner, "DELETE", stepTypes+"/contract-check@1.0.0", "", "", 404)
	for index, framework := range builds {
		var component string
		if pkg := packages[framework]; pkg != "" {
			check(viewer, "POST", ws+"/components/import", pkg, "", 403)
			component = post(ws+"/components/import", pkg)
			code, exported := call(owner, "GET", ws+"/components/"+component+"/export", "", "")
			require.Equal(t, 200, code)
			require.JSONEq(t, pkg, string(exported))
			check(owner, "GET", other+"/components/"+component+"/export", "", "", 404)
		} else {
			component = post(ws+"/components", `{"framework":"`+framework+`"}`)
		}
		trust := ws + "/components/" + component + "/trust"
		publish := fmt.Sprintf(`{"component":%q,"revision":%d}`, component, index+1)
		check(owner, "POST", draft+"/publish", publish, "", 403)
		check(owner, "PUT", trust, `{"approved":true}`, "", 200)
		if packages[framework] != "" {
			check(owner, "POST", draft+"/publish", publish, "", 400)
			publish = `{"config":{"prefix":"Checks"},` + publish[1:]
		}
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
		require.Eventually(t, func() bool {
			if err := api.Reconcile(ctx, id); err != nil {
				return false
			}
			var s string
			return store.QueryRow(ctx, "SELECT state FROM projections WHERE run=$1", id).Scan(&s) == nil && s == "WAITING_APPROVAL"
		}, 10*time.Second, 100*time.Millisecond)
		current := check(owner, "GET", run, "", "", 200)
		require.Equal(t, original, current["temporal_run"])
		require.Equal(t, "WAITING_APPROVAL", current["state"])
		gate := current["report"].(map[string]any)["Nodes"].(map[string]any)["review"].(map[string]any)["Approval"].(map[string]any)
		w.Stop()
		w = worker.New(api.Temporal, fixture.ControlQueue, worker.Options{})
		d.Register(w)
		require.NoError(t, w.Start())
		check(owner, "PUT", draft, fmt.Sprintf(`{"revision":%d,`, index+1)+draftBody[1:], "", 200)
		decision := fmt.Sprintf(`{"id":%q,"action":"approve","reason":"Checked target","digest":%q}`, gate["ID"], gate["OutputDigest"])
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
		replayer.RegisterWorkflow(fixture.RunDAGV4)
		require.NoError(t, replayer.ReplayWorkflowExecution(ctx, api.Temporal.WorkflowService(), nil, "default", workflow.Execution{ID: id, RunID: original.(string)}))
		current = check(owner, "GET", run, "", "", 200)
		require.Equal(t, version, current["version"])
		if packages[framework] != "" {
			require.Contains(t, fmt.Sprint(current["report"]), "Checks: FAIL (HTTP 503)")
		} else {
			require.Contains(t, fmt.Sprint(current["report"]), "received 503")
		}
		approval := current["report"].(map[string]any)["Nodes"].(map[string]any)["review"].(map[string]any)["Approval"].(map[string]any)
		require.Equal(t, "Checked target", approval["Reason"])
		_, err = time.Parse(time.RFC3339Nano, approval["DecidedAt"].(string))
		require.NoError(t, err)
		ref := &pb.ExecutionRef{WorkspaceId: strings.TrimPrefix(ws, "/v1/workspaces/"), ExecutionId: original.(string) + "/triage/1"}
		_, err = d.Clients[framework].GetExecution(ctx, ref)
		require.NoError(t, err)
		if packages[framework] != "" {
			stream, err := d.Clients[framework].StreamEvents(ctx, &pb.StreamRequest{Execution: ref, AfterSequence: 1})
			require.NoError(t, err)
			item, err := stream.Recv()
			require.NoError(t, err)
			require.Equal(t, "PROGRESS", item.GetEvent().Type)
			require.JSONEq(t, `{"percent":50}`, string(item.GetEvent().Payload.GetJson()))
		}
		ref.WorkspaceId = "demo"
		_, err = d.Clients[framework].GetExecution(ctx, ref)
		require.Error(t, err)
		require.Greater(t, check(owner, "GET", run+"/events", "", "", 200)["count"].(int), 2)
		second := check(owner, "POST", runs, body, framework+"-cancel", 200)["id"].(string)
		wait(second, "WAITING_APPROVAL")
		check(owner, "POST", runs+"/"+second+"/cancel", "", "", 200)
		wait(second, "CANCELLED")
		if index == 0 && os.Getenv("TORVETH_TEST_RUNNER") == "1" {
			var hits atomic.Int32
			target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != "/health" || r.Header.Get("Authorization") != "" {
					t.Error("invalid target request")
				}
				hits.Add(1)
				w.WriteHeader(503)
				fmt.Fprint(w, "Unavailable")
			}))
			defer target.Close()
			gateway := httptest.NewTLSServer(store.RunnerHandler())
			defer gateway.Close()
			ca := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: gateway.Certificate().Raw})
			workspace := strings.TrimPrefix(ws, "/v1/workspaces/")
			credentials, err := store.Enroll(ctx, workspace, "local-test", "health", "local", target.URL+"/health")
			require.NoError(t, err)
			raw, err := json.Marshal(credentials)
			require.NoError(t, err)
			client, err := runner.New(raw, gateway.URL, ca)
			require.NoError(t, err)
			client.Python, err = exec.LookPath("python3")
			require.NoError(t, err)
			require.NoError(t, client.Poll(ctx))
			check(viewer, "POST", ws+"/environments", `{"name":"Health","target":"health"}`, "", 403)
			early := check(owner, "POST", ws+"/environments", `{"name":"Early","target":"not-enrolled"}`, "", 400)
			require.Contains(t, early["error"], "make enroll")
			environment := post(ws+"/environments", `{"name":"Health","target":"health"}`)
			adapters := []string{"http", "pytest"}
			if os.Getenv("TORVETH_TEST_BROWSER") == "1" {
				adapters = append(adapters, "playwright")
			}
			for index, adapter := range append(adapters, "disconnect") {
				key := adapter
				if key == "disconnect" {
					adapter = "http"
				}
				payload := fmt.Sprintf(`{"version":%q,"environment":%q,"adapter":%q}`, version, environment, adapter)
				jobRun := check(owner, "POST", runs, payload, key, 200)["id"].(string)
				wait(jobRun, "WAITING_APPROVAL")
				url := runs + "/" + jobRun
				before := check(owner, "GET", url, "", "", 200)
				pending := before["report"].(map[string]any)["Nodes"].(map[string]any)["review"].(map[string]any)["Approval"].(map[string]any)
				require.Equal(t, "health", pending["Test"].(map[string]any)["Target"])
				require.NoError(t, client.Poll(ctx))
				require.EqualValues(t, index, hits.Load())
				check(owner, "POST", url+"/decisions", fmt.Sprintf(`{"action":"approve","id":%q,"digest":%q}`, pending["ID"], pending["OutputDigest"]), "", 200)
				require.Eventually(t, func() bool {
					var ok bool
					return store.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM jobs WHERE run=$1 AND state='QUEUED')`, jobRun).Scan(&ok) == nil && ok
				}, 5*time.Second, 50*time.Millisecond)
				if key == "disconnect" {
					// A runner disappeared after admission. Advance the stored deadline
					// instead of waiting for a real disconnect or rerunning the GET.
					_, err = store.Exec(ctx, `UPDATE jobs SET runner=$1,lease=gen_random_uuid(),state='RUNNING',expires_at=now()-interval '1 second' WHERE run=$2`, credentials["id"], jobRun)
					require.NoError(t, err)
					monitor, stop := context.WithCancel(ctx)
					defer stop()
					go api.Monitor(monitor)
					wait(jobRun, "OUTCOME_UNKNOWN")
					stop()
					require.NoError(t, client.Poll(ctx))
					require.EqualValues(t, index, hits.Load())
					continue
				}
				require.NoError(t, client.Poll(ctx))
				require.NoError(t, client.Poll(ctx))
				wait(jobRun, "COMPLETED")
				require.EqualValues(t, index+1, hits.Load())
				require.Equal(t, 1, check(owner, "GET", url+"/jobs", "", "", 200)["count"])
				code, data := call(viewer, "GET", url+"/artifacts", "", "")
				require.Equal(t, 200, code)
				var artifacts []struct{ ID, Kind, Digest string }
				require.NoError(t, json.Unmarshal(data, &artifacts))
				count := 2
				if adapter == "playwright" {
					count++
				}
				require.Len(t, artifacts, count)
				for _, file := range artifacts {
					path := url + "/artifacts/" + file.ID
					code, data = call(viewer, "GET", path, "", "")
					require.Equal(t, 200, code)
					require.Equal(t, file.Digest, fmt.Sprintf("sha256:%x", sha256.Sum256(data)))
					if file.Kind == "log" {
						_, err = store.Exec(ctx, "DELETE FROM artifact_objects WHERE artifact=$1", file.ID)
						require.NoError(t, err)
						check(viewer, "GET", path, "", "", 410)
					}
					if file.Kind == "screenshot" {
						require.True(t, bytes.HasPrefix(data, []byte("\x89PNG")))
					} else {
						require.NotContains(t, string(data), "Unavailable")
					}
					check(owner, "GET", run+"/artifacts/"+file.ID, "", "", 404)
				}
				require.Contains(t, fmt.Sprint(check(owner, "GET", url, "", "", 200)["report"]), "received 503")
			}
			check(owner, "PUT", ws+"/runners/"+credentials["id"].(string), `{"enabled":false}`, "", 200)
			require.Error(t, client.Poll(ctx))
		}
		check(owner, "PUT", trust, `{"approved":false}`, "", 200)
		check(owner, "POST", runs, body, framework+"-revoked", 403)
	}
	check(owner, "GET", ws+"/components", "", "", 200)
	check(owner, "GET", ws+"/audit", "", "", 200)
	check(owner, "PUT", ws+"/members/"+viewerID, `{"role":"removed"}`, "", 200)
	check(viewer, "GET", project+"/runs", "", "", 404)
}
