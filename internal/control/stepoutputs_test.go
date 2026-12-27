package control

import (
	"bytes"
	"testing"

	"github.com/stretchr/testify/require"
	"torveth/internal/fixture"
	"torveth/internal/steps"
)

func TestCanonicalJSON(t *testing.T) {
	got, err := canonicalJSON([]byte(` { "b": 1, "a": [ 2, {"z":true,"y":null} ] } `))
	require.NoError(t, err)
	require.Equal(t, `{"a":[2,{"y":null,"z":true}],"b":1}`, string(got))

	// Numbers stay exact instead of being coerced through float64.
	big, err := canonicalJSON([]byte(`{"n":9007199254740993}`))
	require.NoError(t, err)
	require.Equal(t, `{"n":9007199254740993}`, string(big))

	_, err = canonicalJSON([]byte(`{"a":1} trailing`))
	require.Error(t, err)
	_, err = canonicalJSON([]byte(`not json`))
	require.Error(t, err)
}

func TestSplitParts(t *testing.T) {
	require.Nil(t, splitParts(nil))
	require.Empty(t, splitParts([]byte{}))
	one := splitParts(bytes.Repeat([]byte("a"), stepPartSize))
	require.Len(t, one, 1)
	require.Len(t, one[0], stepPartSize)

	// One byte over the cap spills into a second part; the maximum output is
	// exactly 16 full parts.
	over := splitParts(bytes.Repeat([]byte("b"), stepPartSize+1))
	require.Len(t, over, 2)
	require.Len(t, over[0], stepPartSize)
	require.Len(t, over[1], 1)

	max := splitParts(bytes.Repeat([]byte("c"), maxStepOutputBytes))
	require.Len(t, max, 16)
	total := 0
	for _, p := range max {
		require.LessOrEqual(t, len(p), stepPartSize)
		total += len(p)
	}
	require.Equal(t, maxStepOutputBytes, total)
}

func TestExtractJSONObject(t *testing.T) {
	cases := []struct {
		name string
		in   string
		want string
	}{
		{"plain", `{"a":1}`, `{"a":1}`},
		{"prose around", "Here is the plan:\n{\"a\":1}\nThanks!", `{"a":1}`},
		{"fenced", "```json\n{\"a\":{\"b\":2}}\n```", `{"a":{"b":2}}`},
		{"nested braces", `{"a":{"b":{"c":3}}}`, `{"a":{"b":{"c":3}}}`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := extractJSONObject(tc.in)
			require.NoError(t, err)
			require.Equal(t, tc.want, string(got))
		})
	}

	for _, bad := range []string{"", "no braces", "{broken", "array [1,2]", "{} trailing }"} {
		_, err := extractJSONObject(bad)
		require.Error(t, err, "input %q", bad)
	}
}

func TestSummaryFromTypedOutput(t *testing.T) {
	require.Equal(t, "hello", summaryFromTypedOutput([]byte(`{"summary":"  hello  "}`)))
	require.Equal(t, "", summaryFromTypedOutput([]byte(`{"other":1}`)))
	require.Equal(t, "", summaryFromTypedOutput([]byte(`not json`)))
	long := string(bytes.Repeat([]byte("é"), 2500))
	require.Equal(t, 2000, len([]rune(summaryFromTypedOutput([]byte(`{"summary":"`+long+`"}`)))))
}

func TestSafeFilename(t *testing.T) {
	require.Equal(t, "node-1_a", safeFilename("node-1_a"))
	require.Equal(t, "step", safeFilename(""))
	require.Equal(t, "step", safeFilename("../etc"))
	require.Equal(t, "step", safeFilename("a/b"))
	require.Equal(t, "step", safeFilename(`a\b`))
	require.Equal(t, "step", safeFilename("Upper"))
	require.Equal(t, "step", safeFilename("sp ace"))
	require.Equal(t, "step", safeFilename("a.b"))
}

func TestTypedOfflineOutputsValidateAgainstSchemas(t *testing.T) {
	spec := fixture.SpecOutput{
		SchemaVersion: 1, Kind: "requirements", Title: "Orders", Summary: "Orders API",
		Digest: digestOf([]byte("orders")), Requirements: []string{"GET /orders lists orders"},
		Operations: []fixture.SpecOperation{{Method: "GET", Path: "/orders"}},
	}
	approved := fixture.TestCase{Target: "api", Method: "GET", Path: "/orders", Expected: 200}
	plan := fixture.PlanOffline(spec, approved, nil)
	suite := fixture.SuiteOffline(plan.Cases)
	exec := fixture.BuildExecutionOutput(nil, "unavailable", approved, &suite, nil)

	inputs := []fixture.IntelligenceInput{
		{Schema: "context-v1", Target: "api", Method: "GET", Path: "/orders", Query: "orders"},
		{Schema: "test-plan-v1", Spec: &spec, ApprovedTest: &approved},
		{Schema: "test-plan-v1", ApprovedTest: &approved}, // fallback spec
		{Schema: "test-suite-v1", Plan: &plan},
		{Schema: "test-suite-v1", ApprovedTest: &approved}, // fallback case
		{Schema: "analysis-v1", Method: "GET", Path: "/orders", Expected: 200, Verdict: fixture.VerdictPass},
		{Schema: "analysis-v1", Method: "GET", Path: "/orders", Expected: 200, Verdict: fixture.VerdictNotExecuted},
		{Schema: "analysis-v1", Method: "GET", Path: "/orders", Expected: 200, Actual: 500, Verdict: fixture.VerdictFail},
		{Schema: "analysis-v1", Method: "GET", Path: "/orders", Expected: 200, Verdict: "BOGUS"},
		{Schema: "report-v1", Execution: &exec, ExecutionNode: "execute", ExecutionDigest: "sha256:x", AnalysisNode: "triage", AnalysisDigest: "sha256:y"},
		{Schema: "report-v1", Method: "GET", Path: "/orders", Expected: 200, Verdict: fixture.VerdictPass},
		{Schema: "report-v1", Method: "GET", Path: "/orders", Expected: 200, Verdict: fixture.VerdictNotExecuted},
	}
	for _, in := range inputs {
		raw, summary, err := typedOffline(in, nil)
		require.NoError(t, err, in.Schema)
		require.NotEmpty(t, summary, in.Schema)
		require.NoError(t, steps.Validate(in.Schema, raw), in.Schema)

		// Deterministic output is stable under canonicalization. Every schema
		// except context-v1 carries the summary inside the JSON document; the
		// context builder returns its summary alongside the chunks.
		canon, err := canonicalJSON(raw)
		require.NoError(t, err)
		if in.Schema != "context-v1" {
			require.Equal(t, summary, summaryFromTypedOutput(canon), in.Schema)
		}
	}

	_, _, err := typedOffline(fixture.IntelligenceInput{Schema: "unknown-v1"}, nil)
	require.Error(t, err)
}

func TestTypedPayloadCarriesStructuredUpstream(t *testing.T) {
	in := fixture.IntelligenceInput{
		Schema: "analysis-v1", Query: "q", Target: "api", Method: "GET", Path: "/orders",
		Expected: 200, Actual: 503, Verdict: fixture.VerdictFail,
		Execution: &fixture.ExecutionOutput{SchemaVersion: 1}, ExecutionDigest: "sha256:exec",
	}
	raw := typedPayload(in)
	require.Contains(t, raw, `"execution_digest":"sha256:exec"`)
	require.Contains(t, raw, `"verdict":"FAIL"`)
	require.Contains(t, raw, `"query":"q"`)
	require.NotContains(t, raw, `"plan"`)
}
