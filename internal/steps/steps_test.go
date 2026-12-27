package steps_test

import (
	"encoding/csv"
	"encoding/json"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"torveth/internal/steps"
)

func TestCatalogIsComplete(t *testing.T) {
	all := steps.All()
	require.Len(t, all, 11)
	seen := map[string]bool{}
	for _, c := range all {
		require.NotEmpty(t, c.Ref)
		require.NotEmpty(t, c.Name)
		require.NotEmpty(t, c.Description)
		require.NotEmpty(t, c.StepType)
		require.True(t, steps.Known(c.OutputSchema), "%s schema %q", c.Ref, c.OutputSchema)
		require.GreaterOrEqual(t, steps.SchemaVersion(c.OutputSchema), 1, "%s", c.Ref)
		require.Equal(t, c.OutputSchema, steps.SchemaForStepType(c.StepType), "%s step type schema", c.Ref)
		require.NotNil(t, c.Inputs)
		require.NotNil(t, c.Outputs)
		seen[c.Ref] = true
		if _, ok := steps.Find(c.Ref); !ok {
			t.Fatalf("Find(%q) failed", c.Ref)
		}
		ports, ok := steps.PortsFor(c.Ref)
		require.True(t, ok)
		require.Equal(t, c.Inputs, ports.Inputs)
		require.Equal(t, c.Outputs, ports.Outputs)
	}
	require.Len(t, seen, 11)
	for _, want := range []string{"spec@1.0.0", "approval@1.0.0", "condition@1.0.0", "merge@1.0.0", "planner@1.0.0", "generate@1.0.0", "http@1.0.0", "triage@1.0.0", "report@1.0.0", "retrieve@1.0.0", "filter@1.0.0"} {
		require.True(t, seen[want], "missing component %s", want)
	}
	_, ok := steps.Find("nope@1.0.0")
	require.False(t, ok)
}

func TestSchemaVersions(t *testing.T) {
	names := steps.SchemaNames()
	require.Equal(t, []string{"analysis-v1", "approved-plan-v1", "context-v1", "execution-v1", "report-v1", "spec-v1", "test-plan-v1", "test-suite-v1"}, names)
	for _, name := range names {
		raw, ok := steps.SchemaRaw(name)
		require.True(t, ok)
		var doc map[string]any
		require.NoError(t, json.Unmarshal(raw, &doc))
		require.Equal(t, "object", doc["type"])
	}
	require.Equal(t, 1, steps.SchemaVersion("test-plan-v1"))
	require.Equal(t, 42, steps.SchemaVersion("x-v42"))
	require.Equal(t, 0, steps.SchemaVersion("garbage"))
}

var samples = map[string]string{
	"spec-v1":          `{"schema_version":1,"kind":"openapi","title":"Orders","summary":"1 operation","digest":"sha256:` + strings.Repeat("a", 64) + `","requirements":[],"operations":[{"method":"GET","path":"/orders","operation_id":"listOrders","summary":"List orders"}]}`,
	"context-v1":       `{"schema_version":1,"query":"orders","citations":[{"source":"runbooks","document":"doc-1","title":"Runbook","version":"v1","chunk":0,"digest":"sha256:` + strings.Repeat("b", 64) + `","excerpt":"Excerpt"}]}`,
	"test-plan-v1":     `{"schema_version":1,"title":"Orders plan","summary":"One case","cases":[{"id":"c1","title":"List orders","method":"GET","path":"/orders","expected_status":200,"priority":"high","rationale":"Main flow"}],"risks":["No pagination"],"citations":[]}`,
	"approved-plan-v1": `{"schema_version":1,"approval_id":"abc","decision":"approve","test":{"Target":"fixture/v1/healthy","Method":"GET","Path":"/health","Expected":200},"plan":{"schema_version":1,"title":"t","summary":"s","cases":[],"risks":[],"citations":[]},"plan_digest":"sha256:` + strings.Repeat("c", 64) + `"}`,
	"test-suite-v1":    `{"schema_version":1,"summary":"Cases","cases":[{"id":"tc-1","title":"List orders","method":"GET","path":"/orders","expected_status":200,"steps":["Send GET /orders","Expect HTTP 200"],"priority":"high"}]}`,
	"execution-v1":     `{"schema_version":1,"verdict":"PASS","target":"fixture/v1/healthy","executed":{"id":"tc-1","title":"List orders","method":"GET","path":"/orders","expected_status":200,"actual_status":200,"verdict":"PASS"},"cases":[{"id":"tc-1","title":"List orders","method":"GET","path":"/orders","expected_status":200,"status":"passed","actual_status":200}],"summary":{"passed":1,"failed":0,"not_executed":0}}`,
	"analysis-v1":      `{"schema_version":1,"verdict":"FAIL","summary":"Expected 200, received 503","causes":["Service unavailable"],"citations":[]}`,
	"report-v1":        `{"schema_version":1,"title":"Run report","summary":"One passed","verdict":"PASS","counts":{"passed":1,"failed":0,"not_executed":0},"findings":[{"title":"List orders","status":"passed","detail":"HTTP 200"}],"sources":[{"node":"execute","digest":"sha256:` + strings.Repeat("d", 64) + `"}]}`,
}

func TestSchemaValidation(t *testing.T) {
	for name, sample := range samples {
		require.NoError(t, steps.Validate(name, []byte(sample)), name)
	}
	cases := map[string]string{
		"spec-v1":          `{"schema_version":1,"kind":"other"}`,
		"context-v1":       `{"schema_version":1,"query":"q","citations":[],"extra":true}`,
		"test-plan-v1":     `{"schema_version":1,"title":"t","summary":"s","cases":[],"risks":[],"citations":[]}`,
		"approved-plan-v1": `{"schema_version":1,"approval_id":"a","decision":"maybe","test":{"Target":"t","Method":"POST","Path":"/x","Expected":200},"plan":{},"plan_digest":"sha256:` + strings.Repeat("e", 64) + `"}`,
		"test-suite-v1":    `{"schema_version":1,"summary":"s","cases":[{"id":"tc-1","title":"t","method":"GET","path":"no-slash","expected_status":200,"steps":["s"],"priority":"high"}]}`,
		"execution-v1":     `{"schema_version":1,"verdict":"MAYBE","target":"t","cases":[],"summary":{"passed":0,"failed":0,"not_executed":0}}`,
		"analysis-v1":      `{"schema_version":1,"verdict":"FAIL","summary":"","causes":[],"citations":[]}`,
		"report-v1":        `{"schema_version":1,"title":"t","summary":"s","verdict":"PASS","counts":{"passed":0,"failed":0,"not_executed":0},"findings":[],"sources":[],"extra":1}`,
	}
	for name, bad := range cases {
		err := steps.Validate(name, []byte(bad))
		require.Error(t, err, name)
		var se *steps.SchemaError
		require.ErrorAs(t, err, &se, name)
		require.Equal(t, name, se.Schema)
		require.LessOrEqual(t, len([]rune(se.Error())), 400)
	}
	require.Error(t, steps.Validate("test-plan-v1", []byte(`{`)))
	require.Error(t, steps.Validate("test-plan-v1", []byte(`[]`)))
	require.Error(t, steps.Validate("missing-v1", []byte(`{}`)))
	require.Error(t, steps.Validate("test-plan-v1", []byte(strings.Repeat("x", 300000))))
}

func TestMarkdownRendersEverySchema(t *testing.T) {
	for name, sample := range samples {
		out, err := steps.Markdown(name, []byte(sample))
		require.NoError(t, err, name)
		require.True(t, strings.HasPrefix(string(out), "# "), name)
		require.True(t, strings.HasSuffix(string(out), "\n"), name)
	}
	plan, err := steps.Markdown("test-plan-v1", []byte(samples["test-plan-v1"]))
	require.NoError(t, err)
	require.Contains(t, string(plan), "List orders")
	require.Contains(t, string(plan), "| c1 | List orders | GET | /orders | 200 | high | Main flow |")

	// Untrusted model text cannot inject HTML or break a table row.
	hostile := strings.Replace(samples["test-plan-v1"], "Main flow", "<script>alert(1)</script> | injected\\nline", 1)
	out, err := steps.Markdown("test-plan-v1", []byte(hostile))
	require.NoError(t, err)
	require.NotContains(t, string(out), "<script>")
	require.Contains(t, string(out), "&lt;script&gt;")
	require.Contains(t, string(out), `\| injected line`)
	_, err = steps.Markdown("unknown-v1", []byte(samples["spec-v1"]))
	require.Error(t, err)
}

func TestTestCasesCSV(t *testing.T) {
	raw := `{"schema_version":1,"summary":"s","cases":[
		{"id":"tc-1","title":"=HYPERLINK(\"http://evil\")","method":"GET","path":"/health","expected_status":200,"steps":["Send GET /health","Expect HTTP 200"],"priority":"high"},
		{"id":"tc-2","title":"+cmd","method":"POST","path":"/x","expected_status":201,"steps":["\tlead"],"priority":"low"},
		{"id":"tc-3","title":"@SUM(1,2)","method":"GET","path":"/y","expected_status":200,"steps":["-looks like a flag"],"priority":"medium"},
		{"id":"tc-4","title":"plain, with \"quotes\"\nand newline","method":"GET","path":"/z","expected_status":200,"steps":["-5 is a step"],"priority":"high"}
	]}`
	out, err := steps.TestCasesCSV([]byte(raw), "generate", "00000000-0000-0000-0000-000000000001")
	require.NoError(t, err)
	rows, err := csv.NewReader(strings.NewReader(string(out))).ReadAll()
	require.NoError(t, err)
	require.Len(t, rows, 5)
	require.Equal(t, []string{"id", "title", "steps", "expected", "priority", "source_node", "agent_version"}, rows[0])
	require.Equal(t, "'=HYPERLINK(\"http://evil\")", rows[1][1])
	require.Equal(t, "Send GET /health; Expect HTTP 200", rows[1][2])
	require.Equal(t, "200", rows[1][3])
	require.Equal(t, "'+cmd", rows[2][1])
	require.Equal(t, "'\tlead", rows[2][2])
	require.Equal(t, "'@SUM(1,2)", rows[3][1])
	require.Equal(t, "'-looks like a flag", rows[3][2])
	require.Equal(t, "plain, with \"quotes\"\nand newline", rows[4][1])
	require.Equal(t, "'-5 is a step", rows[4][2])
	require.Equal(t, "generate", rows[1][5])
	require.Equal(t, "00000000-0000-0000-0000-000000000001", rows[1][6])
	_, err = steps.TestCasesCSV([]byte(`{"cases":"nope"}`), "n", "")
	require.Error(t, err)
}

func TestSafeCell(t *testing.T) {
	for in, want := range map[string]string{
		"plain": "plain", "": "", "=1+1": "'=1+1", " =1+1": "' =1+1", "+x": "'+x", "-x": "'-x",
		"@x": "'@x", "\tx": "'\tx", "\rx": "'\rx", "a=b": "a=b",
	} {
		require.Equal(t, want, steps.SafeCell(in), "%q", in)
	}
}

func TestCustomSchemaValidationAndRendering(t *testing.T) {
	schema := []byte(`{"type":"object","required":["summary"],"properties":{"summary":{"type":"string"},"score":{"type":"integer"}}}`)
	require.NoError(t, steps.ValidSchema(schema))
	require.Error(t, steps.ValidSchema([]byte(`{"type":`)))
	require.Error(t, steps.ValidSchema([]byte(`[]`)))
	require.Error(t, steps.ValidSchema([]byte(`{"type":"object","x":"`+strings.Repeat("a", steps.MaxCustomSchemaBytes)+`"}`)))
	require.NoError(t, steps.ValidateRaw(schema, []byte(`{"summary":"ok","score":2}`)))
	require.Error(t, steps.ValidateRaw(schema, []byte(`{"summary":1}`)))
	require.Error(t, steps.ValidateRaw(schema, []byte(`not json`)))
	out, err := steps.Markdown("custom-contract-v1", []byte(`{"summary":"ok","script":"<b>x</b>"}`))
	require.NoError(t, err)
	require.Contains(t, string(out), "## Output")
	require.Contains(t, string(out), `"summary": "ok"`)
	require.Contains(t, string(out), `<b>x</b>`)
	_, err = steps.Markdown("unknown-v1", []byte(`{}`))
	require.Error(t, err)
}
