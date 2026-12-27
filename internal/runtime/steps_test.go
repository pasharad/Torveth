//go:build integration && interop

package runtime

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strings"
	"sync/atomic"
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

func TestTypedStepsJourney(t *testing.T) {
	dsn := os.Getenv("TORVETH_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TORVETH_TEST_DATABASE_URL to a disposable database")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 3*time.Minute)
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

	call := func(token, method, route, body string) (int, []byte, http.Header) {
		req, err := http.NewRequestWithContext(ctx, method, srv.URL+route, strings.NewReader(body))
		require.NoError(t, err)
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("Idempotency-Key", uuid.NewString())
		res, err := http.DefaultClient.Do(req)
		require.NoError(t, err)
		defer res.Body.Close()
		var b bytes.Buffer
		_, err = b.ReadFrom(res.Body)
		require.NoError(t, err)
		return res.StatusCode, b.Bytes(), res.Header
	}
	check := func(token, method, route, body string, expected int) response {
		t.Helper()
		code, b, _ := call(token, method, route, body)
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

	wsID := idOf("/v1/workspaces", `{"name":"typed-steps"}`)
	ws := "/v1/workspaces/" + wsID
	project := ws + "/projects/" + idOf(ws+"/projects", `{"name":"QA","description":"Typed checks"}`)
	check(owner, "PUT", ws+"/members/"+viewerID, `{"role":"viewer"}`, 200)

	// Catalog: closed set of steps with ports and output schemas, readable by viewers.
	code, b, _ := call(viewer, "GET", ws+"/step-catalog", "")
	require.Equal(t, 200, code, "%s", b)
	var catalog struct {
		Version string `json:"catalog_version"`
		Steps   []struct {
			Ref          string `json:"ref"`
			OutputSchema string `json:"output_schema"`
		} `json:"steps"`
		Schemas map[string]any `json:"schemas"`
	}
	require.NoError(t, json.Unmarshal(b, &catalog))
	require.Equal(t, "torveth.steps/v1", catalog.Version)
	require.Len(t, catalog.Steps, 11)
	for _, name := range []string{"spec-v1", "context-v1", "test-plan-v1", "approved-plan-v1", "test-suite-v1", "execution-v1", "analysis-v1", "report-v1"} {
		require.Contains(t, catalog.Schemas, name)
	}

	component := idOf(ws+"/components", `{"framework":"eino"}`)
	check(owner, "PUT", ws+"/components/"+component+"/trust", `{"approved":true}`, 200)

	// Publish requires at least one spec node and one report node.
	var g map[string]any
	require.NoError(t, json.Unmarshal([]byte(examples.APIQA), &g))
	nodes := []any{}
	for _, n := range g["nodes"].([]any) {
		if n.(map[string]any)["id"] != "report" {
			nodes = append(nodes, n)
		}
	}
	g["nodes"] = nodes
	edges := []any{}
	for _, e := range g["edges"].([]any) {
		m := e.(map[string]any)
		if m["to"] != "report" && m["from"] != "report" {
			edges = append(edges, e)
		}
	}
	g["edges"] = edges
	noReport, _ := json.Marshal(g)
	badDraft := project + "/workflows/" + idOf(project+"/workflows", `{"name":"no-report","graph":`+string(noReport)+`}`)
	code, b, _ = call(owner, "POST", badDraft+"/publish", fmt.Sprintf(`{"component":%q,"revision":1}`, component))
	require.Equal(t, 400, code, "%s", b)
	require.Contains(t, string(b), "spec node and one report node")

	draft := project + "/workflows/" + idOf(project+"/workflows", `{"name":"typed","graph":`+examples.APIQA+`}`)
	version := idOf(draft+"/publish", fmt.Sprintf(`{"component":%q,"revision":1}`, component))

	// Spec validation on start.
	code, b, _ = call(owner, "POST", project+"/runs", fmt.Sprintf(`{"version":%q,"scenario":"healthy","spec":{"kind":"requirements","text":%q}}`, version, strings.Repeat("a", 65537)))
	require.Equal(t, 400, code, "%s", b)
	code, b, _ = call(owner, "POST", project+"/runs", fmt.Sprintf(`{"version":%q,"scenario":"healthy","spec":{"kind":"openapi","text":"not a spec"}}`, version))
	require.Equal(t, 400, code, "%s", b)
	code, b, _ = call(owner, "POST", project+"/runs", fmt.Sprintf(`{"version":%q,"scenario":"healthy","spec":{"kind":"other","text":"x"}}`, version))
	require.Equal(t, 400, code, "%s", b)

	startWithSpec := func(key, scenario, kind, text string) string {
		t.Helper()
		body, _ := json.Marshal(map[string]any{"version": version, "scenario": scenario, "spec": map[string]string{"kind": kind, "text": text}})
		req, err := http.NewRequestWithContext(ctx, "POST", srv.URL+project+"/runs", bytes.NewReader(body))
		require.NoError(t, err)
		req.Header.Set("Authorization", "Bearer "+owner)
		req.Header.Set("Idempotency-Key", key)
		res, err := http.DefaultClient.Do(req)
		require.NoError(t, err)
		defer res.Body.Close()
		raw, _ := io.ReadAll(res.Body)
		require.Equal(t, 200, res.StatusCode, "%s", raw)
		var out response
		require.NoError(t, json.Unmarshal(raw, &out))
		return out["id"].(string)
	}
	approve := func(runID string) {
		t.Helper()
		current := check(owner, "GET", project+"/runs/"+runID, "", 200)
		gate := current["report"].(map[string]any)["Nodes"].(map[string]any)["review"].(map[string]any)["Approval"].(map[string]any)
		check(owner, "POST", project+"/runs/"+runID+"/decisions", fmt.Sprintf(`{"id":%q,"action":"approve","reason":"Checked","digest":%q}`, gate["ID"], gate["OutputDigest"]), 200)
	}

	reqSpec := "- users can list orders\n- GET /orders returns orders\n- POST /orders creates an order\n- <script>alert(1)</script>\n- GET /health returns ok"
	runID := startWithSpec("typed-requirements", "healthy", "requirements", reqSpec)
	// Same idempotency key with a different spec conflicts.
	conflictBody, _ := json.Marshal(map[string]any{"version": version, "scenario": "healthy", "spec": map[string]string{"kind": "requirements", "text": "other"}})
	req, _ := http.NewRequestWithContext(ctx, "POST", srv.URL+project+"/runs", bytes.NewReader(conflictBody))
	req.Header.Set("Authorization", "Bearer "+owner)
	req.Header.Set("Idempotency-Key", "typed-requirements")
	res, err := http.DefaultClient.Do(req)
	require.NoError(t, err)
	res.Body.Close()
	require.Equal(t, 409, res.StatusCode)

	waitState(runID, "WAITING_APPROVAL")
	runPath := project + "/runs/" + runID
	// Approval is bound to the digest of the plan output the reviewer saw.
	pendingRun := check(owner, "GET", runPath, "", 200)
	pendingApproval := pendingRun["report"].(map[string]any)["Nodes"].(map[string]any)["review"].(map[string]any)["Approval"].(map[string]any)
	require.True(t, strings.HasPrefix(pendingApproval["OutputDigest"].(string), "sha256:"), "%v", pendingApproval)
	code, b, _ = call(viewer, "GET", runPath+"/steps", "")
	require.Equal(t, 200, code, "%s", b)
	var pendingSteps []struct {
		Node   string `json:"node"`
		Digest string `json:"digest"`
	}
	require.NoError(t, json.Unmarshal(b, &pendingSteps))
	planDigest := ""
	for _, row := range pendingSteps {
		if row.Node == "plan" {
			planDigest = row.Digest
		}
	}
	require.Equal(t, planDigest, pendingApproval["OutputDigest"])
	// Missing or mismatched digest decisions are rejected and leave the gate pending.
	check(owner, "POST", runPath+"/decisions", fmt.Sprintf(`{"id":%q,"action":"approve","reason":"Checked"}`, pendingApproval["ID"]), 409)
	check(owner, "POST", runPath+"/decisions", fmt.Sprintf(`{"id":%q,"action":"approve","reason":"Checked","digest":"sha256:%s"}`, pendingApproval["ID"], strings.Repeat("0", 64)), 409)
	check(owner, "POST", runPath+"/decisions", fmt.Sprintf(`{"id":%q,"action":"approve","reason":"Checked","digest":"not-a-digest"}`, pendingApproval["ID"]), 400)
	approve(runID)
	waitState(runID, "COMPLETED")
	// V4 nodes record elapsed-time boundaries.
	completedRun := check(owner, "GET", runPath, "", 200)
	completedNodes := completedRun["report"].(map[string]any)["Nodes"].(map[string]any)
	for _, node := range []string{"spec", "knowledge", "plan", "review", "generate", "execute", "triage", "report"} {
		status := completedNodes[node].(map[string]any)
		require.NotEmpty(t, status["StartedAt"], node)
		require.NotEmpty(t, status["FinishedAt"], node)
	}

	// Step listing: every step has provenance, a schema, and available content.
	code, b, _ = call(viewer, "GET", runPath+"/steps", "")
	require.Equal(t, 200, code, "%s", b)
	var stepRows []struct {
		Node         string `json:"node"`
		StepType     string `json:"step_type"`
		Schema       string `json:"schema"`
		SchemaVer    int    `json:"schema_version"`
		Digest       string `json:"digest"`
		SizeBytes    int    `json:"size_bytes"`
		AgentVersion string `json:"agent_version"`
		Provider     string `json:"provider"`
		Model        string `json:"model"`
		Available    bool   `json:"available"`
		CSV          bool   `json:"csv"`
	}
	require.NoError(t, json.Unmarshal(b, &stepRows))
	byNode := map[string]int{}
	for i, row := range stepRows {
		byNode[row.Node] = i
		require.True(t, row.Available, row.Node)
		require.Equal(t, 1, row.SchemaVer, row.Node)
		require.True(t, strings.HasPrefix(row.Digest, "sha256:"), row.Node)
		require.Positive(t, row.SizeBytes, row.Node)
		require.Empty(t, row.Provider, row.Node)
	}
	agentNodes := map[string]bool{"knowledge": true, "plan": true, "generate": true, "triage": true, "report": true}
	for node, schema := range map[string]string{
		"spec": "spec-v1", "knowledge": "context-v1", "plan": "test-plan-v1", "review": "approved-plan-v1",
		"generate": "test-suite-v1", "execute": "execution-v1", "triage": "analysis-v1", "report": "report-v1",
	} {
		idx, ok := byNode[node]
		require.True(t, ok, "missing step %s", node)
		require.Equal(t, schema, stepRows[idx].Schema, node)
		require.Equal(t, schema == "test-suite-v1", stepRows[idx].CSV, node)
		if agentNodes[node] {
			require.NotEmpty(t, stepRows[idx].AgentVersion, "pinned agent version for %s", node)
		} else {
			require.Empty(t, stepRows[idx].AgentVersion, "no agent pin for %s", node)
		}
	}

	// JSON output: the spec keeps the submitted requirements and parsed operations.
	code, b, hdr := call(viewer, "GET", runPath+"/steps/spec/output.json", "")
	require.Equal(t, 200, code, "%s", b)
	require.Equal(t, "application/json", hdr.Get("Content-Type"))
	require.Equal(t, "nosniff", hdr.Get("X-Content-Type-Options"))
	require.Contains(t, hdr.Get("Content-Disposition"), `filename="spec.json"`)
	require.True(t, strings.HasPrefix(hdr.Get("X-Artifact-Digest"), "sha256:"))
	var specOut struct {
		Kind         string   `json:"kind"`
		Requirements []string `json:"requirements"`
		Operations   []struct {
			Method string `json:"method"`
			Path   string `json:"path"`
		} `json:"operations"`
	}
	require.NoError(t, json.Unmarshal(b, &specOut))
	require.Equal(t, "requirements", specOut.Kind)
	require.Contains(t, strings.Join(specOut.Requirements, "\n"), "<script>alert(1)</script>")
	ops := map[string]bool{}
	for _, op := range specOut.Operations {
		ops[op.Method+" "+op.Path] = true
	}
	require.True(t, ops["GET /orders"] && ops["POST /orders"] && ops["GET /health"], "%v", ops)

	// Markdown escapes HTML from user-supplied requirements.
	code, b, _ = call(viewer, "GET", runPath+"/steps/spec/output.md", "")
	require.Equal(t, 200, code, "%s", b)
	require.Contains(t, string(b), "&lt;script&gt;alert(1)&lt;/script&gt;")
	require.NotContains(t, string(b), "<script>")

	// Execution: only the approved GET /health request ran; other cases are
	// not_executed and never reported as passed.
	code, b, _ = call(viewer, "GET", runPath+"/steps/execute/output.json", "")
	require.Equal(t, 200, code, "%s", b)
	var execOut struct {
		Verdict string `json:"verdict"`
		Summary struct {
			Passed      int `json:"passed"`
			Failed      int `json:"failed"`
			NotExecuted int `json:"not_executed"`
		} `json:"summary"`
		Cases []struct {
			Method string `json:"method"`
			Path   string `json:"path"`
			Status string `json:"status"`
		} `json:"cases"`
	}
	require.NoError(t, json.Unmarshal(b, &execOut))
	require.Equal(t, "PASS", execOut.Verdict)
	require.Equal(t, 1, execOut.Summary.Passed)
	require.Equal(t, 0, execOut.Summary.Failed)
	require.GreaterOrEqual(t, execOut.Summary.NotExecuted, 1)
	executedPaths := 0
	for _, c := range execOut.Cases {
		if c.Method == "GET" && c.Path == "/health" {
			require.Equal(t, "passed", c.Status)
			executedPaths++
		} else {
			require.Equal(t, "not_executed", c.Status, "%s %s", c.Method, c.Path)
		}
	}
	require.Equal(t, 1, executedPaths)

	// CSV export: fixed columns, safe cells; only test-suite outputs have one.
	code, b, hdr = call(viewer, "GET", runPath+"/steps/generate/cases.csv", "")
	require.Equal(t, 200, code, "%s", b)
	require.Contains(t, hdr.Get("Content-Disposition"), `filename="generate.csv"`)
	lines := strings.Split(strings.TrimSpace(string(b)), "\n")
	require.Equal(t, "id,title,steps,expected,priority,source_node,agent_version", lines[0])
	require.GreaterOrEqual(t, len(lines), 2)
	require.Contains(t, string(b), ",generate,")
	require.Contains(t, string(b), "tc-1,")
	code, b, _ = call(viewer, "GET", runPath+"/steps/plan/cases.csv", "")
	require.Equal(t, 400, code, "%s", b)

	// ZIP is built on demand from stored outputs.
	code, b, hdr = call(viewer, "GET", runPath+"/download.zip", "")
	require.Equal(t, 200, code, "%s", b)
	require.Equal(t, "application/zip", hdr.Get("Content-Type"))
	zr, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	require.NoError(t, err)
	entries := map[string]bool{}
	for _, f := range zr.File {
		entries[f.Name] = true
	}
	for _, want := range []string{"manifest.json", "steps/spec/output.json", "steps/spec/output.md", "steps/execute/output.json", "steps/generate/cases.csv"} {
		require.True(t, entries[want], "missing %s in zip", want)
	}

	// Another workspace cannot reach the run's steps (project-scoped isolation).
	other := "/v1/workspaces/" + idOf("/v1/workspaces", `{"name":"typed-other"}`)
	code, b, _ = call(owner, "GET", other+strings.TrimPrefix(runPath, ws)+"/steps", "")
	require.Equal(t, 404, code, "%s", b)
	code, b, _ = call(owner, "GET", other+strings.TrimPrefix(runPath, ws)+"/steps/spec/output.json", "")
	require.Equal(t, 404, code, "%s", b)

	// Expiry removes content but keeps provenance; downloads answer 410 and
	// the ZIP manifest marks the step unavailable.
	_, err = store.Exec(ctx, `DELETE FROM step_output_parts WHERE node='plan' AND run=$1`, runID)
	require.NoError(t, err)
	code, b, _ = call(viewer, "GET", runPath+"/steps/plan/output.json", "")
	require.Equal(t, 410, code, "%s", b)
	code, b, _ = call(viewer, "GET", runPath+"/steps", "")
	require.Equal(t, 200, code)
	require.NoError(t, json.Unmarshal(b, &stepRows))
	for _, row := range stepRows {
		if row.Node == "plan" {
			require.False(t, row.Available)
			require.Equal(t, "test-plan-v1", row.Schema)
		}
	}
	code, b, _ = call(viewer, "GET", runPath+"/download.zip", "")
	require.Equal(t, 200, code, "%s", b)
	zr, err = zip.NewReader(bytes.NewReader(b), int64(len(b)))
	require.NoError(t, err)
	var manifest struct {
		Steps []struct {
			Node      string   `json:"node"`
			Available bool     `json:"available"`
			Files     []string `json:"files"`
		} `json:"steps"`
	}
	entries = map[string]bool{}
	for _, f := range zr.File {
		entries[f.Name] = true
		if f.Name == "manifest.json" {
			rc, err := f.Open()
			require.NoError(t, err)
			mraw, err := io.ReadAll(rc)
			require.NoError(t, err)
			rc.Close()
			require.NoError(t, json.Unmarshal(mraw, &manifest))
		}
	}
	require.False(t, entries["steps/plan/output.json"])
	planListed := false
	for _, s := range manifest.Steps {
		if s.Node == "plan" {
			planListed = true
			require.False(t, s.Available)
			require.Empty(t, s.Files)
		}
	}
	require.True(t, planListed)

	// Reads and downloads are audited.
	code, b, _ = call(owner, "GET", ws+"/audit", "")
	require.Equal(t, 200, code)
	require.Contains(t, string(b), "step-output.read")
	require.Contains(t, string(b), "run.download")

	// OpenAPI spec input: parsed operations drive the plan; only GET /health executes.
	openapiSpec := `{"openapi":"3.0.3","info":{"title":"Orders API","version":"1.0"},"paths":{"/orders":{"get":{"operationId":"listOrders","summary":"List orders"},"post":{"operationId":"createOrder"}},"/health":{"get":{"operationId":"health"}}}}`
	apiRun := startWithSpec("typed-openapi", "healthy", "openapi", openapiSpec)
	waitState(apiRun, "WAITING_APPROVAL")
	approve(apiRun)
	waitState(apiRun, "COMPLETED")
	code, b, _ = call(viewer, "GET", project+"/runs/"+apiRun+"/steps/spec/output.json", "")
	require.Equal(t, 200, code, "%s", b)
	require.NoError(t, json.Unmarshal(b, &specOut))
	require.Equal(t, "openapi", specOut.Kind)
	ops = map[string]bool{}
	for _, op := range specOut.Operations {
		ops[op.Method+" "+op.Path] = true
	}
	require.True(t, ops["GET /orders"] && ops["POST /orders"] && ops["GET /health"], "%v", ops)

	// Remote typed model output: formula-injection titles are neutralized in CSV,
	// and an output that never validates fails the node visibly.
	credID := idOf(ws+"/credentials", `{"name":"local-key","secret":"typed-secret-value-456"}`)
	var garbage atomic.Bool
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("x-api-key") != "typed-secret-value-456" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		raw, _ := io.ReadAll(r.Body)
		prompt := string(raw)
		out := `{"schema_version":1,"title":"Remote plan","summary":"remote plan","cases":[{"id":"c1","title":"Health","method":"GET","path":"/health","expected_status":200,"priority":"high"}],"risks":[],"citations":[]}`
		switch {
		case strings.Contains(prompt, "Produce the test-suite-v1 step output"):
			if garbage.Load() {
				out = "this is not JSON"
			} else {
				out = `{"schema_version":1,"summary":"remote suite","cases":[{"id":"tc-1","title":"=cmd|' /C calc'!A0","method":"GET","path":"/health","expected_status":200,"steps":["Send GET /health","Expect HTTP 200"],"priority":"high"}]}`
			}
		case strings.Contains(prompt, "Produce the analysis-v1 step output"):
			out = `{"schema_version":1,"verdict":"PASS","summary":"remote analysis","causes":[],"citations":[]}`
		case strings.Contains(prompt, "Produce the report-v1 step output"):
			out = `{"schema_version":1,"title":"Run report","summary":"remote report","verdict":"PASS","counts":{"passed":1,"failed":0,"not_executed":0},"findings":[],"sources":[]}`
		}
		reply, _ := json.Marshal(map[string]any{"content": []map[string]string{{"type": "text", "text": out}}, "usage": map[string]int{"input_tokens": 11, "output_tokens": 9}})
		_, _ = w.Write(reply)
	}))
	defer fake.Close()
	remoteProvider := idOf(ws+"/model-providers", fmt.Sprintf(`{"name":"typed-remote","kind":"anthropic","base_url":%q}`, fake.URL+"/anthropic"))
	remoteProfile := idOf(ws+"/model-profiles", fmt.Sprintf(`{"name":"typed-remote-profile","provider":%q,"model":"aion/auto","credential":%q,"token_budget":100000}`, remoteProvider, credID))
	remoteBody := fmt.Sprintf(`{"version":%q,"scenario":"healthy","model_profile":%q}`, version, remoteProfile)
	remoteRun := idOf(project+"/runs", remoteBody)
	waitState(remoteRun, "WAITING_APPROVAL")
	approve(remoteRun)
	waitState(remoteRun, "COMPLETED")
	remoteDetail := check(owner, "GET", project+"/runs/"+remoteRun, "", 200)
	genStatus := remoteDetail["report"].(map[string]any)["Nodes"].(map[string]any)["generate"].(map[string]any)
	genIntel := genStatus["Intelligence"].(map[string]any)
	require.Greater(t, genIntel["input_tokens"].(float64), 0.0)
	require.Greater(t, genIntel["output_tokens"].(float64), 0.0)
	code, b, _ = call(viewer, "GET", project+"/runs/"+remoteRun+"/steps/generate/cases.csv", "")
	require.Equal(t, 200, code, "%s", b)
	require.Contains(t, string(b), `'=cmd|'`)
	require.NotContains(t, string(b), ",=cmd")
	code, b, _ = call(viewer, "GET", project+"/runs/"+remoteRun+"/steps", "")
	require.Equal(t, 200, code)
	require.NoError(t, json.Unmarshal(b, &stepRows))
	for _, row := range stepRows {
		if row.Node == "generate" {
			require.Equal(t, "typed-remote", row.Provider)
			require.Equal(t, "aion/auto", row.Model)
		}
	}
	// Secret never appears in stored or returned data.
	code, b, _ = call(viewer, "GET", project+"/runs/"+remoteRun+"/steps/generate/output.json", "")
	require.Equal(t, 200, code)
	require.NotContains(t, string(b), "typed-secret-value-456")

	garbage.Store(true)
	badRun := idOf(project+"/runs", remoteBody+"")
	waitState(badRun, "WAITING_APPROVAL")
	approve(badRun)
	waitState(badRun, "FAILED")
	code, b, _ = call(viewer, "GET", project+"/runs/"+badRun+"/steps", "")
	require.Equal(t, 200, code, "%s", b)
	require.NoError(t, json.Unmarshal(b, &stepRows))
	sawGenerate := false
	for _, row := range stepRows {
		if row.Node == "generate" {
			sawGenerate = true
		}
	}
	require.False(t, sawGenerate, "invalid model output must not persist a step output")
	// The failed run keeps its node report so the failure reason is visible.
	failedRun := check(owner, "GET", project+"/runs/"+badRun, "", 200)
	require.Equal(t, "FAILED", failedRun["state"])
	failedReport, ok := failedRun["report"].(map[string]any)
	require.True(t, ok, "failed run report retained: %v", failedRun["report"])
	generateStatus := failedReport["Nodes"].(map[string]any)["generate"].(map[string]any)
	require.Equal(t, "FAILED", generateStatus["State"])
	require.Contains(t, generateStatus["Summary"], "model output did not match test-suite-v1")
	require.NotEmpty(t, generateStatus["StartedAt"])
	require.NotEmpty(t, generateStatus["FinishedAt"])
}
