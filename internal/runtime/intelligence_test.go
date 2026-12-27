//go:build integration && interop

package runtime

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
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

func TestIntelligenceJourney(t *testing.T) {
	dsn := os.Getenv("TORVETH_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TORVETH_TEST_DATABASE_URL to a disposable database")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 3*time.Minute)
	defer cancel()
	// Remote-provider journeys use a loopback fake endpoint and encrypted
	// credentials; the operator opt-in and a test key are scoped to this test.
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
	w := worker.New(api.Temporal, fixture.ControlQueue, worker.Options{})
	d.Register(w)
	require.NoError(t, w.Start())
	defer w.Stop()
	srv := httptest.NewServer(api.Handler())
	defer srv.Close()
	_, owner, err := store.Provision(ctx, uuid.NewString())
	require.NoError(t, err)

	call := func(token, method, route, body, key string) (int, []byte) {
		req, err := http.NewRequestWithContext(ctx, method, srv.URL+route, strings.NewReader(body))
		require.NoError(t, err)
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("Idempotency-Key", key)
		res, err := http.DefaultClient.Do(req)
		require.NoError(t, err)
		defer res.Body.Close()
		var b bytes.Buffer
		_, err = b.ReadFrom(res.Body)
		require.NoError(t, err)
		return res.StatusCode, b.Bytes()
	}
	check := func(token, method, route, body, key string, expected int) response {
		t.Helper()
		code, b := call(token, method, route, body, key)
		require.Equal(t, expected, code, "%s: %s", route, b)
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
		return check(owner, "POST", route, body, "", 200)["id"].(string)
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

	wsID := idOf("/v1/workspaces", `{"name":"intel"}`)
	ws := "/v1/workspaces/" + wsID
	project := ws + "/projects/" + idOf(ws+"/projects", `{"name":"QA","description":"Intel checks"}`)

	// Credentials: secret is write-only, only a fingerprint is listed.
	credID := idOf(ws+"/credentials", `{"name":"local-key","secret":"test-secret-value-123"}`)
	code, b := call(owner, "GET", ws+"/credentials", "", "")
	require.Equal(t, 200, code)
	require.NotContains(t, string(b), "test-secret-value-123")
	require.Contains(t, string(b), "sha256:")

	providerID := idOf(ws+"/model-providers", `{"name":"offline-local","kind":"offline"}`)
	profileBody := fmt.Sprintf(`{"name":"qa-offline","provider":%q,"model":"offline-qa-v1","credential":%q,"token_budget":100000}`, providerID, credID)
	profileID := idOf(ws+"/model-profiles", profileBody)
	tinyID := idOf(ws+"/model-profiles", fmt.Sprintf(`{"name":"qa-tiny","provider":%q,"model":"offline-qa-v1","token_budget":1}`, providerID))

	// Knowledge before any grant: query denied.
	sourceID := idOf(ws+"/knowledge-sources", `{"name":"runbooks"}`)
	docBody := `{"title":"Health endpoint runbook","version":"v1","body":"The health endpoint GET /health returns HTTP 200 when the fixture target is healthy. The healthy scenario serves a health check on path /health."}`
	check(owner, "POST", ws+"/knowledge-sources/"+sourceID+"/documents", docBody, "", 200)
	check(owner, "POST", ws+"/knowledge/query", `{"agent":"test-planner","query":"health endpoint"}`, "", 403)
	check(owner, "POST", ws+"/tool-grants/defaults", `{}`, "", 200)
	code, b = call(owner, "POST", ws+"/knowledge/query", `{"agent":"test-planner","query":"health endpoint"}`, "")
	require.Equal(t, 200, code, "%s", b)
	require.Contains(t, string(b), "Health endpoint runbook")

	// Cross-workspace isolation: a second workspace sees no documents.
	otherID := idOf("/v1/workspaces", `{"name":"other-ws"}`)
	code, b = call(owner, "GET", "/v1/workspaces/"+otherID+"/knowledge-documents", "", "")
	require.Equal(t, 200, code)
	require.Equal(t, "[]", strings.TrimSpace(string(b)))

	// Publish the canonical graph with an approved eino component.
	component := idOf(ws+"/components", `{"framework":"eino"}`)
	check(owner, "PUT", ws+"/components/"+component+"/trust", `{"approved":true}`, "", 200)
	draft := project + "/workflows/" + idOf(project+"/workflows", `{"name":"test","graph":`+examples.APIQA+`}`)
	version := idOf(draft+"/publish", fmt.Sprintf(`{"component":%q,"revision":1}`, component))

	startRun := func(profile, key string) string {
		t.Helper()
		body := fmt.Sprintf(`{"version":%q,"scenario":"healthy","model_profile":%q}`, version, profile)
		return check(owner, "POST", project+"/runs", body, key, 200)["id"].(string)
	}
	approve := func(runID string) {
		t.Helper()
		current := check(owner, "GET", project+"/runs/"+runID, "", "", 200)
		gate := current["report"].(map[string]any)["Nodes"].(map[string]any)["review"].(map[string]any)["Approval"].(map[string]any)
		check(owner, "POST", project+"/runs/"+runID+"/decisions", fmt.Sprintf(`{"id":%q,"action":"approve","reason":"Checked intelligence run","digest":%q}`, gate["ID"], gate["OutputDigest"]), "", 200)
	}

	// Happy path: all five agent nodes complete with cited, persisted outputs.
	runID := startRun(profileID, "intel-healthy")
	waitState(runID, "WAITING_APPROVAL")
	approve(runID)
	waitState(runID, "COMPLETED")
	code, b = call(owner, "GET", project+"/runs/"+runID+"/intelligence", "", "")
	require.Equal(t, 200, code, "%s", b)
	var outputs []struct {
		Node      string `json:"node"`
		Agent     string `json:"agent"`
		Provider  string `json:"provider"`
		Model     string `json:"model"`
		Citations []struct {
			Title string `json:"title"`
		} `json:"citations"`
		Output struct {
			Summary string `json:"summary"`
		} `json:"output"`
	}
	require.NoError(t, json.Unmarshal(b, &outputs))
	require.Len(t, outputs, 5)
	agents := map[string]bool{}
	cited := 0
	for _, o := range outputs {
		agents[o.Agent] = true
		require.Equal(t, "offline-local", o.Provider)
		require.NotEmpty(t, o.Output.Summary)
		cited += len(o.Citations)
	}
	for _, want := range []string{"knowledge-retriever", "test-planner", "api-test-generator", "failure-analysis", "report-agent"} {
		require.True(t, agents[want], "missing agent %s in %v", want, agents)
	}
	require.Positive(t, cited, "expected at least one citation")
	usage := check(owner, "GET", ws+"/model-usage", "", "", 200)
	require.GreaterOrEqual(t, usage["count"].(int), 4)

	// Over-budget profile: the unbudgeted retriever persists, but no
	// model-charged agent output is written and the run fails.
	tinyRun := startRun(tinyID, "intel-tiny")
	waitState(tinyRun, "FAILED")
	code, b = call(owner, "GET", project+"/runs/"+tinyRun+"/intelligence", "", "")
	require.Equal(t, 200, code)
	var tinyOutputs []struct {
		Agent string `json:"agent"`
	}
	require.NoError(t, json.Unmarshal(b, &tinyOutputs))
	for _, o := range tinyOutputs {
		require.Equal(t, "knowledge-retriever", o.Agent)
	}

	// Remote provider: an anthropic-compatible endpoint configured per
	// workspace. Profiles require a credential; charged agents call the
	// endpoint server-side and record provider-reported usage.
	var remoteCalls atomic.Int32
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/anthropic/v1/models" {
			if r.Header.Get("x-api-key") != "test-secret-value-123" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			_, _ = w.Write([]byte(`{"data":[{"id":"zai/glm-5.3"},{"id":"aion/auto"}]}`))
			return
		}
		remoteCalls.Add(1)
		if r.URL.Path != "/anthropic/v1/messages" || r.Header.Get("x-api-key") != "test-secret-value-123" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		raw, _ := io.ReadAll(r.Body)
		prompt := string(raw)
		out := `{"schema_version":1,"title":"Remote plan","summary":"remote model summary","cases":[{"id":"c1","title":"Health","method":"GET","path":"/health","expected_status":200,"priority":"high"}],"risks":[],"citations":[]}`
		switch {
		case strings.Contains(prompt, "Produce the test-suite-v1 step output"):
			out = `{"schema_version":1,"summary":"remote model summary","cases":[{"id":"tc-1","title":"Health","method":"GET","path":"/health","expected_status":200,"steps":["Send GET /health","Expect HTTP 200"],"priority":"high"}]}`
		case strings.Contains(prompt, "Produce the analysis-v1 step output"):
			out = `{"schema_version":1,"verdict":"PASS","summary":"remote model summary","causes":[],"citations":[]}`
		case strings.Contains(prompt, "Produce the report-v1 step output"):
			out = `{"schema_version":1,"title":"Run report","summary":"remote model summary","verdict":"PASS","counts":{"passed":1,"failed":0,"not_executed":0},"findings":[],"sources":[]}`
		case strings.Contains(prompt, "Produce the custom-contract-check-v1 step output"):
			out = `{"summary":"custom model summary"}`
		}
		reply, _ := json.Marshal(map[string]any{"content": []map[string]string{{"type": "text", "text": out}}, "usage": map[string]int{"input_tokens": 13, "output_tokens": 7}})
		_, _ = w.Write(reply)
	}))
	defer fake.Close()
	remoteProvider := idOf(ws+"/model-providers", fmt.Sprintf(`{"name":"gateway-remote","kind":"anthropic","base_url":%q}`, fake.URL+"/anthropic"))
	check(owner, "POST", ws+"/model-providers", `{"name":"bad-url","kind":"anthropic","base_url":"http://203.0.113.10/v1"}`, "", 400)
	check(owner, "POST", ws+"/model-profiles", fmt.Sprintf(`{"name":"remote-nocred","provider":%q,"model":"aion/auto"}`, remoteProvider), "", 400)
	remoteProfile := idOf(ws+"/model-profiles", fmt.Sprintf(`{"name":"qa-remote","provider":%q,"model":"aion/auto","credential":%q,"token_budget":100000}`, remoteProvider, credID))
	remoteRun := startRun(remoteProfile, "intel-remote")
	waitState(remoteRun, "WAITING_APPROVAL")
	approve(remoteRun)
	waitState(remoteRun, "COMPLETED")
	require.GreaterOrEqual(t, remoteCalls.Load(), int32(4), "planner, generator, failure-analysis, report should call the provider")
	code, b = call(owner, "GET", project+"/runs/"+remoteRun+"/intelligence", "", "")
	require.Equal(t, 200, code, "%s", b)
	require.NoError(t, json.Unmarshal(b, &outputs))
	sawRemote := 0
	for _, o := range outputs {
		if o.Provider == "gateway-remote" && o.Agent != "knowledge-retriever" {
			sawRemote++
			require.Equal(t, "remote model summary", o.Output.Summary)
		}
	}
	require.GreaterOrEqual(t, sawRemote, 4)
	code, b = call(owner, "GET", ws+"/model-usage", "", "")
	require.Contains(t, string(b), "aion/auto")
	// The sentinel secret must not leak into stored or returned run data.
	for name, body := range map[string][]byte{
		"intelligence": func() []byte {
			_, bb := call(owner, "GET", project+"/runs/"+remoteRun+"/intelligence", "", "")
			return bb
		}(),
		"run":   func() []byte { _, bb := call(owner, "GET", project+"/runs/"+remoteRun, "", ""); return bb }(),
		"audit": func() []byte { _, bb := call(owner, "GET", ws+"/audit", "", ""); return bb }(),
	} {
		require.NotContains(t, string(body), "test-secret-value-123", "%s leaks the provider secret", name)
	}
	// Provider test + models endpoints, and delete rules.
	code, b = call(owner, "POST", ws+"/model-providers/"+remoteProvider+"/test", fmt.Sprintf(`{"credential":%q,"model":"aion/auto"}`, credID), "")
	require.Equal(t, 200, code, "%s", b)
	require.Contains(t, string(b), "latency_ms")
	require.NotContains(t, string(b), "test-secret-value-123")
	code, b = call(owner, "POST", ws+"/model-providers/"+remoteProvider+"/models", fmt.Sprintf(`{"credential":%q}`, credID), "")
	require.Equal(t, 200, code, "%s", b)
	require.Contains(t, string(b), "aion/auto")
	require.Contains(t, string(b), "zai/glm-5.3")
	code, _ = call(owner, "DELETE", ws+"/model-providers/"+remoteProvider, "", "")
	require.Equal(t, 409, code, "referenced provider must not delete")
	spare := idOf(ws+"/model-providers", `{"name":"spare-offline","kind":"offline"}`)
	code, _ = call(owner, "DELETE", ws+"/model-providers/"+spare, "", "")
	require.Equal(t, 200, code)
	code, _ = call(owner, "DELETE", ws+"/model-providers/"+spare, "", "")
	require.Equal(t, 404, code)

	// Custom agents (M2): a user-defined test-planner whose default profile
	// is the remote one. Publishing pins agent version + resolved model per
	// node; the run needs no run-level model_profile.
	custom := check(owner, "POST", ws+"/agents", fmt.Sprintf(
		`{"name":"remote-planner","step_type":"test-plan-creator","instructions":"Plan remotely and concisely.","model_profile":%q,"tools":["model.complete","knowledge.query"]}`, remoteProfile), "", 200)
	customAgent, customVersion := custom["id"].(string), custom["version_id"].(string)
	_, dupBody := call(owner, "GET", ws+"/agents", "", "")
	require.Contains(t, string(dupBody), "remote-planner")
	require.Contains(t, string(dupBody), "test-planner") // seeded built-in
	dup := check(owner, "POST", ws+"/agents/"+customAgent+"/duplicate", `{"name":"remote-planner-copy"}`, "", 200)
	require.NotEmpty(t, dup["id"])
	v2 := check(owner, "POST", ws+"/agents/"+customAgent+"/versions", fmt.Sprintf(
		`{"instructions":"Plan remotely, v2.","model_profile":%q,"tools":["model.complete"]}`, remoteProfile), "", 200)
	require.Equal(t, float64(2), v2["version"])
	// A viewer cannot create agents.
	viewerID2, viewerToken2, err := store.Provision(ctx, "agent-viewer")
	require.NoError(t, err)
	check(owner, "PUT", ws+"/members/"+viewerID2, `{"role":"viewer"}`, "", 200)
	check(viewerToken2, "POST", ws+"/agents", `{"name":"nope","step_type":"test-plan-creator","instructions":"x"}`, "", 403)

	graphWithPins := func(plannerConfig string) string {
		var g map[string]any
		require.NoError(t, json.Unmarshal([]byte(examples.APIQA), &g))
		for _, n := range g["nodes"].([]any) {
			node := n.(map[string]any)
			id := node["id"]
			switch id {
			case "plan":
				node["config"] = json.RawMessage(plannerConfig)
			case "knowledge", "generate", "triage", "report":
				node["config"] = json.RawMessage(fmt.Sprintf(`{"version":1,"model_profile":%q}`, remoteProfile))
			}
		}
		raw, _ := json.Marshal(g)
		return string(raw)
	}
	publishVariant := func(name, graph string) string {
		d := project + "/workflows/" + idOf(project+"/workflows", fmt.Sprintf(`{"name":%q,"graph":%s}`, name, graph))
		return idOf(d+"/publish", fmt.Sprintf(`{"component":%q,"revision":1}`, component))
	}
	customGraph := graphWithPins(fmt.Sprintf(`{"version":1,"agent_version":%q}`, customVersion))
	customVersionID := publishVariant("custom-agent", customGraph)
	customRun := check(owner, "POST", project+"/runs", fmt.Sprintf(`{"version":%q,"scenario":"healthy"}`, customVersionID), "intel-custom", 200)["id"].(string)
	waitState(customRun, "WAITING_APPROVAL")
	approve(customRun)
	waitState(customRun, "COMPLETED")
	code, b = call(owner, "GET", project+"/runs/"+customRun+"/intelligence", "", "")
	require.Equal(t, 200, code, "%s", b)
	var customOutputs []struct {
		Node         string `json:"node"`
		Agent        string `json:"agent"`
		AgentVersion string `json:"agent_version"`
		StepType     string `json:"step_type"`
		Provider     string `json:"provider"`
		Output       struct {
			Summary string `json:"summary"`
		} `json:"output"`
	}
	require.NoError(t, json.Unmarshal(b, &customOutputs))
	plannerSeen := false
	for _, o := range customOutputs {
		if o.Node == "plan" {
			plannerSeen = true
			require.Equal(t, "remote-planner", o.Agent)
			require.Equal(t, customVersion, o.AgentVersion)
			require.Equal(t, "test-plan-creator", o.StepType)
			require.Equal(t, "gateway-remote", o.Provider)
		}
	}
	require.True(t, plannerSeen, "planner output missing in %v", customOutputs)

	// Node model override beats the agent default: planner pins the offline
	// profile even though the custom agent defaults to the remote one.
	overrideGraph := graphWithPins(fmt.Sprintf(`{"version":1,"agent_version":%q,"model_profile":%q}`, customVersion, profileID))
	overrideVersion := publishVariant("override-agent", overrideGraph)
	overrideRun := check(owner, "POST", project+"/runs", fmt.Sprintf(`{"version":%q,"scenario":"healthy"}`, overrideVersion), "intel-override", 200)["id"].(string)
	waitState(overrideRun, "WAITING_APPROVAL")
	approve(overrideRun)
	waitState(overrideRun, "COMPLETED")
	code, b = call(owner, "GET", project+"/runs/"+overrideRun+"/intelligence", "", "")
	require.Equal(t, 200, code, "%s", b)
	require.NoError(t, json.Unmarshal(b, &customOutputs))
	for _, o := range customOutputs {
		if o.Node == "plan" {
			require.Equal(t, "offline-local", o.Provider, "node override should win over agent default")
		}
	}

	// Custom step types: admin-defined, agent-backed steps with an
	// admin-supplied output JSON Schema. Published versions snapshot the
	// definition, so disabling the type blocks new edits but not runs.
	contractBody := `{"key":"contract-check","name":"Contract check","description":"Checks contracts","inputs":{"spec":"Spec"},"outputs":{"spec":"Spec"},"output_schema":{"type":"object","required":["summary"],"properties":{"summary":{"type":"string"}}}}`
	check(owner, "POST", ws+"/step-types", contractBody, "", 200)
	contractAgent := check(owner, "POST", ws+"/agents", fmt.Sprintf(`{"name":"contract-agent","step_type":"contract-check","instructions":"Check the contract and summarise.","model_profile":%q,"tools":["model.complete"]}`, remoteProfile), "", 200)
	contractAgentVersion := contractAgent["version_id"].(string)
	contractGraphWith := func(agentVersion string) string {
		var g map[string]any
		require.NoError(t, json.Unmarshal([]byte(examples.APIQA), &g))
		node := map[string]any{"id": "contract", "component": "contract-check@1.0.0"}
		if agentVersion != "" {
			node["config"] = json.RawMessage(fmt.Sprintf(`{"version":1,"agent_version":%q}`, agentVersion))
		}
		g["nodes"] = append(g["nodes"].([]any), node)
		g["edges"] = append(g["edges"].([]any), map[string]any{"from": "spec", "output": "spec", "to": "contract", "input": "spec"})
		raw, err := json.Marshal(g)
		require.NoError(t, err)
		return string(raw)
	}
	// A custom node must select an agent version at publish.
	noAgentDraft := project + "/workflows/" + idOf(project+"/workflows", fmt.Sprintf(`{"name":"contract-no-agent","graph":%s}`, contractGraphWith("")))
	code, b = call(owner, "POST", noAgentDraft+"/publish", fmt.Sprintf(`{"component":%q,"revision":1}`, component), "")
	require.Equal(t, 400, code, "%s", b)
	contractGraph := contractGraphWith(contractAgentVersion)
	contractVersionID := publishVariant("contract-check", contractGraph)
	contractRun := check(owner, "POST", project+"/runs", fmt.Sprintf(`{"version":%q,"scenario":"healthy","model_profile":%q}`, contractVersionID, remoteProfile), "intel-contract", 200)["id"].(string)
	waitState(contractRun, "WAITING_APPROVAL")
	approve(contractRun)
	waitState(contractRun, "COMPLETED")
	code, b = call(owner, "GET", project+"/runs/"+contractRun+"/steps", "", "")
	require.Equal(t, 200, code, "%s", b)
	require.Contains(t, string(b), `"node":"contract"`)
	require.Contains(t, string(b), `"schema":"custom-contract-check-v1"`)
	require.Contains(t, string(b), `"step_type":"contract-check"`)
	code, b = call(owner, "GET", project+"/runs/"+contractRun+"/intelligence", "", "")
	require.Equal(t, 200, code, "%s", b)
	var contractOutputs []struct {
		Node     string `json:"node"`
		Agent    string `json:"agent"`
		StepType string `json:"step_type"`
		Provider string `json:"provider"`
		Output   struct {
			Summary string `json:"summary"`
		} `json:"output"`
	}
	require.NoError(t, json.Unmarshal(b, &contractOutputs))
	contractSeen := false
	for _, o := range contractOutputs {
		if o.Node == "contract" {
			contractSeen = true
			require.Equal(t, "contract-agent", o.Agent)
			require.Equal(t, "contract-check", o.StepType)
			require.Equal(t, "gateway-remote", o.Provider)
			require.Equal(t, "custom model summary", o.Output.Summary)
		}
	}
	require.True(t, contractSeen, "custom step output missing in %v", contractOutputs)
	code, b = call(owner, "GET", project+"/runs/"+contractRun+"/steps/contract/output.json", "", "")
	require.Equal(t, 200, code, "%s", b)
	require.JSONEq(t, `{"summary":"custom model summary"}`, string(b))
	code, b = call(owner, "GET", project+"/runs/"+contractRun+"/steps/contract/output.md", "", "")
	require.Equal(t, 200, code, "%s", b)
	require.Contains(t, string(b), "## Output")
	// Disabling hides the type from new edits; the published version keeps
	// running from its snapshot.
	check(owner, "PUT", ws+"/step-types/contract-check@1.0.0/enabled", `{"enabled":false}`, "", 200)
	check(owner, "POST", project+"/workflows/validate", contractGraph, "", 400)
	contractRun2 := check(owner, "POST", project+"/runs", fmt.Sprintf(`{"version":%q,"scenario":"healthy","model_profile":%q}`, contractVersionID, remoteProfile), "intel-contract-2", 200)["id"].(string)
	waitState(contractRun2, "WAITING_APPROVAL")
	approve(contractRun2)
	waitState(contractRun2, "COMPLETED")
	check(owner, "PUT", ws+"/step-types/contract-check@1.0.0/enabled", `{"enabled":true}`, "", 200)

	// A pinned provider disabled after publish fails the start clearly.
	check(owner, "PUT", ws+"/model-providers/"+remoteProvider, `{"enabled":false}`, "", 200)
	code, b = call(owner, "POST", project+"/runs", fmt.Sprintf(`{"version":%q,"scenario":"healthy"}`, customVersionID), "intel-pinned-disabled")
	require.Equal(t, 400, code, "%s", b)
	require.Contains(t, string(b), "pinned model for node")
	check(owner, "PUT", ws+"/model-providers/"+remoteProvider, `{"enabled":true}`, "", 200)

	// Revoked credential blocks new runs pinning the profile.
	check(owner, "PUT", ws+"/credentials/"+credID, `{"revoked":true}`, "", 200)
	body := fmt.Sprintf(`{"version":%q,"scenario":"healthy","model_profile":%q}`, version, profileID)
	code, b = call(owner, "POST", project+"/runs", body, "intel-revoked")
	require.Equal(t, 404, code, "%s", b)
}
