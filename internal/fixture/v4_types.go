package fixture

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"sort"
	"strings"
	"unicode/utf8"

	"gopkg.in/yaml.v3"
)

// Versioned output schema names (mirrors internal/steps/schemas).
const (
	SchemaSpec         = "spec-v1"
	SchemaContext      = "context-v1"
	SchemaTestPlan     = "test-plan-v1"
	SchemaApprovedPlan = "approved-plan-v1"
	SchemaTestSuite    = "test-suite-v1"
	SchemaExecution    = "execution-v1"
	SchemaAnalysis     = "analysis-v1"
	SchemaReport       = "report-v1"
)

// Executions verdicts. NOT_EXECUTED is never equivalent to PASS.
const (
	VerdictPass        = "PASS"
	VerdictFail        = "FAIL"
	VerdictNotExecuted = "NOT_EXECUTED"
)

// SpecInput is the user-submitted spec for a run: free-form requirements text
// or an OpenAPI document (YAML or JSON). Stored as submitted in the run plan.
type SpecInput struct {
	Kind string `json:"kind"`
	Text string `json:"text"`
}

const (
	SpecRequirements = "requirements"
	SpecOpenAPI      = "openapi"
	MaxSpecBytes     = 65536
)

var requirementBullet = regexp.MustCompile(`^\s*(?:[-*•]|\d+[.)])\s+`)
var operationMention = regexp.MustCompile(`(?i)\b(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(/[A-Za-z0-9_\-./{}]*)`)

var openapiMethods = []string{"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"}

// Validate checks a submitted spec without storing it.
func (in *SpecInput) Validate() error {
	if in == nil {
		return nil
	}
	if in.Kind != SpecRequirements && in.Kind != SpecOpenAPI {
		return errors.New("spec kind must be requirements or openapi")
	}
	if len(in.Text) == 0 || len(in.Text) > MaxSpecBytes {
		return fmt.Errorf("spec text must be between 1 and %d bytes", MaxSpecBytes)
	}
	if !utf8.ValidString(in.Text) {
		return errors.New("spec text must be valid UTF-8")
	}
	if in.Kind == SpecOpenAPI {
		if _, _, _, err := parseOpenAPI(in.Text); err != nil {
			return err
		}
	}
	return nil
}

func digestString(parts ...string) string {
	h := sha256.New()
	for _, p := range parts {
		h.Write([]byte(p))
		h.Write([]byte{'\n'})
	}
	return fmt.Sprintf("sha256:%x", h.Sum(nil))
}

func truncateRunes(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n])
}

type SpecOperation struct {
	Method      string `json:"method"`
	Path        string `json:"path"`
	OperationID string `json:"operation_id,omitempty"`
	Summary     string `json:"summary,omitempty"`
}

type SpecOutput struct {
	SchemaVersion int             `json:"schema_version"`
	Kind          string          `json:"kind"`
	Title         string          `json:"title"`
	Summary       string          `json:"summary"`
	Digest        string          `json:"digest"`
	Requirements  []string        `json:"requirements"`
	Operations    []SpecOperation `json:"operations"`
}

// ParseSpec turns the run's spec (or the fixture scenario when none was
// supplied) into the typed spec output. Deterministic: no clock or randomness.
func ParseSpec(in *SpecInput, scenario string, exec *Execution) (SpecOutput, error) {
	if in == nil {
		ops := []SpecOperation{{Method: "GET", Path: "/health"}}
		title := "Fixture scenario " + scenario
		if exec != nil {
			ops = []SpecOperation{{Method: "GET", Path: exec.Path}}
			title = "Environment request"
		}
		return SpecOutput{
			SchemaVersion: 1, Kind: "fixture", Title: title,
			Summary:      fmt.Sprintf("Deterministic fixture request for scenario %s.", scenario),
			Digest:       digestString("fixture", scenario, ops[0].Path),
			Requirements: []string{}, Operations: ops,
		}, nil
	}
	if err := in.Validate(); err != nil {
		return SpecOutput{}, err
	}
	switch in.Kind {
	case SpecOpenAPI:
		title, version, ops, err := parseOpenAPI(in.Text)
		if err != nil {
			return SpecOutput{}, err
		}
		if title == "" {
			title = "OpenAPI document"
		}
		return SpecOutput{
			SchemaVersion: 1, Kind: SpecOpenAPI, Title: truncateRunes(title, 200),
			Summary:      fmt.Sprintf("OpenAPI %s with %d operation(s).", version, len(ops)),
			Digest:       digestString("openapi", in.Text),
			Requirements: []string{}, Operations: ops,
		}, nil
	default:
		reps := requirementLines(in.Text)
		ops := requirementOperations(in.Text)
		summary := fmt.Sprintf("%d requirement(s), %d mentioned operation(s).", len(reps), len(ops))
		return SpecOutput{
			SchemaVersion: 1, Kind: SpecRequirements, Title: "Requirements",
			Summary: summary, Digest: digestString("requirements", in.Text),
			Requirements: reps, Operations: ops,
		}, nil
	}
}

func requirementLines(text string) []string {
	text = strings.ReplaceAll(text, "\r\n", "\n")
	out := []string{}
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(requirementBullet.ReplaceAllString(line, ""))
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		out = append(out, truncateRunes(line, 1000))
		if len(out) == 200 {
			break
		}
	}
	return out
}

func requirementOperations(text string) []SpecOperation {
	seen := map[string]bool{}
	out := []SpecOperation{}
	for _, m := range operationMention.FindAllStringSubmatch(text, -1) {
		method := strings.ToUpper(m[1])
		path := strings.TrimRight(m[2], ".,;:")
		key := method + " " + path
		if seen[key] || len(path) > 500 {
			continue
		}
		seen[key] = true
		out = append(out, SpecOperation{Method: method, Path: path})
		if len(out) == 50 {
			break
		}
	}
	return out
}

func parseOpenAPI(text string) (title, version string, ops []SpecOperation, err error) {
	var doc map[string]any
	if y := yaml.Unmarshal([]byte(text), &doc); y != nil || doc == nil {
		return "", "", nil, errors.New("spec document is not valid OpenAPI JSON or YAML")
	}
	if v, _ := doc["openapi"].(string); v != "" {
		version = v
	} else if v, _ := doc["swagger"].(string); v != "" {
		version = v
	} else {
		return "", "", nil, errors.New("spec document is missing an openapi or swagger version")
	}
	if info, ok := doc["info"].(map[string]any); ok {
		title, _ = info["title"].(string)
	}
	paths, ok := doc["paths"].(map[string]any)
	if !ok {
		return "", "", nil, errors.New("spec document is missing a paths object")
	}
	var pathsList []string
	for p := range paths {
		pathsList = append(pathsList, p)
	}
	sort.Strings(pathsList)
	for _, p := range pathsList {
		if strings.TrimSpace(p) != p || !strings.HasPrefix(p, "/") || strings.ContainsAny(p, " \t") || len([]rune(p)) > 500 {
			return "", "", nil, fmt.Errorf("spec document has an invalid path %q", truncateRunes(p, 60))
		}
		item, ok := paths[p].(map[string]any)
		if !ok {
			continue
		}
		for _, method := range openapiMethods {
			op, ok := item[strings.ToLower(method)].(map[string]any)
			if !ok {
				continue
			}
			entry := SpecOperation{Method: method, Path: p}
			if id, ok := op["operationId"].(string); ok {
				entry.OperationID = truncateRunes(id, 200)
			}
			if s, ok := op["summary"].(string); ok {
				entry.Summary = truncateRunes(s, 1000)
			}
			ops = append(ops, entry)
			if len(ops) > 50 {
				return "", "", nil, errors.New("spec document has more than 50 operations")
			}
		}
	}
	if len(ops) == 0 {
		return "", "", nil, errors.New("spec document has no operations under paths")
	}
	return title, version, ops, nil
}

// --- typed outputs ---------------------------------------------------------

type ContextOutput struct {
	SchemaVersion int        `json:"schema_version"`
	Query         string     `json:"query"`
	Citations     []Citation `json:"citations"`
}

type PlanCase struct {
	ID             string `json:"id"`
	Title          string `json:"title"`
	Method         string `json:"method"`
	Path           string `json:"path"`
	ExpectedStatus int    `json:"expected_status"`
	Priority       string `json:"priority"`
	Rationale      string `json:"rationale,omitempty"`
}

type TestPlanOutput struct {
	SchemaVersion int        `json:"schema_version"`
	Title         string     `json:"title"`
	Summary       string     `json:"summary"`
	Cases         []PlanCase `json:"cases"`
	Risks         []string   `json:"risks"`
	Citations     []Citation `json:"citations"`
}

type ApprovedPlanOutput struct {
	SchemaVersion int             `json:"schema_version"`
	ApprovalID    string          `json:"approval_id"`
	Decision      string          `json:"decision"`
	Test          TestCase        `json:"test"`
	Plan          json.RawMessage `json:"plan"`
	PlanDigest    string          `json:"plan_digest"`
}

type SuiteCase struct {
	ID             string   `json:"id"`
	Title          string   `json:"title"`
	Method         string   `json:"method"`
	Path           string   `json:"path"`
	ExpectedStatus int      `json:"expected_status"`
	Steps          []string `json:"steps"`
	Priority       string   `json:"priority"`
	Rationale      string   `json:"rationale,omitempty"`
}

type TestSuiteOutput struct {
	SchemaVersion int         `json:"schema_version"`
	Summary       string      `json:"summary"`
	Cases         []SuiteCase `json:"cases"`
}

type ExecutedCase struct {
	ID             string `json:"id"`
	Title          string `json:"title"`
	Method         string `json:"method"`
	Path           string `json:"path"`
	ExpectedStatus int    `json:"expected_status"`
	ActualStatus   int    `json:"actual_status"`
	Verdict        string `json:"verdict"`
}

type CaseResult struct {
	ID             string `json:"id"`
	Title          string `json:"title"`
	Method         string `json:"method"`
	Path           string `json:"path"`
	ExpectedStatus int    `json:"expected_status"`
	Status         string `json:"status"`
	ActualStatus   int    `json:"actual_status,omitempty"`
	Reason         string `json:"reason,omitempty"`
}

const (
	StatusPassed      = "passed"
	StatusFailed      = "failed"
	StatusNotExecuted = "not_executed"
)

type ExecutionSummary struct {
	Passed      int `json:"passed"`
	Failed      int `json:"failed"`
	NotExecuted int `json:"not_executed"`
}

type ExecutionOutput struct {
	SchemaVersion int              `json:"schema_version"`
	Verdict       string           `json:"verdict"`
	Target        string           `json:"target"`
	Executed      *ExecutedCase    `json:"executed,omitempty"`
	Cases         []CaseResult     `json:"cases"`
	Summary       ExecutionSummary `json:"summary"`
}

type AnalysisOutput struct {
	SchemaVersion int        `json:"schema_version"`
	Verdict       string     `json:"verdict"`
	Summary       string     `json:"summary"`
	Causes        []string   `json:"causes"`
	Citations     []Citation `json:"citations"`
	MergedFrom    []string   `json:"merged_from,omitempty"`
}

type ReportFinding struct {
	Title  string `json:"title"`
	Status string `json:"status"`
	Detail string `json:"detail"`
}

type ReportSource struct {
	Node   string `json:"node"`
	Digest string `json:"digest"`
}

type ReportOutput struct {
	SchemaVersion int              `json:"schema_version"`
	Title         string           `json:"title"`
	Summary       string           `json:"summary"`
	Verdict       string           `json:"verdict"`
	Counts        ExecutionSummary `json:"counts"`
	Findings      []ReportFinding  `json:"findings"`
	Sources       []ReportSource   `json:"sources"`
}

// --- deterministic builders ------------------------------------------------

// ApprovedTest is the single request a human approves and the executor may
// run: the pinned environment's path for external runs, or the fixture case.
func ApprovedTest(exec *Execution, scenario string) TestCase {
	if exec != nil {
		return TestCase{Target: exec.Target, Method: "GET", Path: exec.Path, Expected: 200}
	}
	return plan(scenario)
}

// Executable reports whether a test is inside the approved runner scope.
func Executable(exec *Execution, scenario string, test TestCase) bool {
	return test == ApprovedTest(exec, scenario)
}

func nonNilCitations(c []Citation) []Citation {
	if c == nil {
		return []Citation{}
	}
	return c
}

func ContextOffline(query string, citations []Citation) ContextOutput {
	return ContextOutput{SchemaVersion: 1, Query: truncateRunes(query, 2000), Citations: nonNilCitations(citations)}
}

// PlanOffline builds a deterministic test plan from the spec: the approved
// request first, then other mentioned operations as review-only cases.
func PlanOffline(spec SpecOutput, approved TestCase, citations []Citation) TestPlanOutput {
	cases := []PlanCase{{
		ID: "c1", Title: fmt.Sprintf("%s %s returns HTTP %d", approved.Method, approved.Path, approved.Expected),
		Method: approved.Method, Path: approved.Path, ExpectedStatus: approved.Expected,
		Priority: "high", Rationale: "Approved request derived from the environment binding or fixture scenario.",
	}}
	risks := []string{}
	hasExtra := false
	for _, op := range spec.Operations {
		if op.Method == approved.Method && op.Path == approved.Path {
			continue
		}
		if len(cases) >= 10 {
			break
		}
		expected := 200
		if op.Method == "POST" {
			expected = 201
		}
		cases = append(cases, PlanCase{
			ID: fmt.Sprintf("c%d", len(cases)+1), Title: fmt.Sprintf("%s %s returns HTTP %d", op.Method, op.Path, expected),
			Method: op.Method, Path: op.Path, ExpectedStatus: expected, Priority: "medium",
			Rationale: "Derived from the spec operation; execution is limited to the approved request.",
		})
		hasExtra = true
	}
	if hasExtra {
		risks = append(risks, "Cases outside the approved GET request are listed for review but are not executed.")
	}
	title := "Test plan"
	if spec.Title != "" {
		title = truncateRunes(spec.Title+" test plan", 200)
	}
	return TestPlanOutput{
		SchemaVersion: 1, Title: title,
		Summary: fmt.Sprintf("%d case(s) for %s.", len(cases), truncateRunes(spec.Title, 120)),
		Cases:   cases, Risks: risks, Citations: nonNilCitations(citations),
	}
}

// SuiteOffline turns a test plan into concrete test cases.
func SuiteOffline(planCases []PlanCase) TestSuiteOutput {
	cases := make([]SuiteCase, 0, len(planCases))
	for i, c := range planCases {
		cases = append(cases, SuiteCase{
			ID:             fmt.Sprintf("tc-%d", i+1),
			Title:          c.Title,
			Method:         c.Method,
			Path:           c.Path,
			ExpectedStatus: c.ExpectedStatus,
			Steps:          []string{fmt.Sprintf("Send %s %s", c.Method, c.Path), fmt.Sprintf("Expect HTTP %d", c.ExpectedStatus)},
			Priority:       c.Priority,
			Rationale:      c.Rationale,
		})
		if len(cases) == 50 {
			break
		}
	}
	if len(cases) == 0 {
		cases = append(cases, SuiteCase{
			ID: "tc-1", Title: "Approved request", Method: "GET", Path: "/health", ExpectedStatus: 200,
			Steps: []string{"Send GET /health", "Expect HTTP 200"}, Priority: "high",
		})
	}
	return TestSuiteOutput{SchemaVersion: 1, Summary: fmt.Sprintf("%d test case(s).", len(cases)), Cases: cases}
}

func caseScopeReason(method, path string, expected, approvedExpected int, approvedPath string) string {
	switch {
	case method != "GET":
		return fmt.Sprintf("method %s is not executed; the approved runner only executes GET", method)
	case path != approvedPath:
		return fmt.Sprintf("path %s is outside the approved path %s", path, approvedPath)
	case expected != approvedExpected:
		return fmt.Sprintf("expected status %d differs from the approved expected status %d", expected, approvedExpected)
	}
	return ""
}

// BuildExecutionOutput records the executor result for every suite case.
// Only the approved request can be executed; everything else is not_executed
// with a reason, and an unexecuted case is never reported as passed.
func BuildExecutionOutput(exec *Execution, scenario string, approved TestCase, suite *TestSuiteOutput, evidence *Evidence) ExecutionOutput {
	target := approved.Target
	if target == "" {
		if exec != nil {
			target = exec.Target
		} else {
			target = "fixture/v1/" + scenario
		}
	}
	canExecute := Executable(exec, scenario, approved) && evidence != nil
	out := ExecutionOutput{SchemaVersion: 1, Target: target, Cases: []CaseResult{}}
	present, executedMatch := false, false
	if suite != nil {
		for _, c := range suite.Cases {
			r := CaseResult{ID: truncateRunes(c.ID, 64), Title: truncateRunes(c.Title, 200), Method: c.Method, Path: c.Path, ExpectedStatus: c.ExpectedStatus}
			if r.ID == "" {
				r.ID = "case"
			}
			isApproved := c.Method == approved.Method && c.Path == approved.Path && c.ExpectedStatus == approved.Expected
			if isApproved {
				present = true
			}
			switch {
			case !Executable(exec, scenario, approved):
				r.Status = StatusNotExecuted
				r.Reason = truncateRunes(fmt.Sprintf("approved request %s %s is outside the approved runner scope", approved.Method, approved.Path), 500)
			case isApproved:
				switch {
				case executedMatch:
					r.Status = StatusNotExecuted
					r.Reason = "another case for the same request was already executed in this node"
				case evidence == nil || (evidence.Verdict != VerdictPass && evidence.Verdict != VerdictFail):
					r.Status = StatusNotExecuted
					r.Reason = "no confirmed execution result"
				default:
					executedMatch = true
					r.Status = StatusFailed
					if evidence.Verdict == VerdictPass {
						r.Status = StatusPassed
					}
					r.ActualStatus = evidence.Actual
					out.Executed = &ExecutedCase{ID: r.ID, Title: r.Title, Method: approved.Method, Path: approved.Path, ExpectedStatus: approved.Expected, ActualStatus: evidence.Actual, Verdict: evidence.Verdict}
				}
			default:
				r.Status = StatusNotExecuted
				r.Reason = truncateRunes(caseScopeReason(c.Method, c.Path, c.ExpectedStatus, approved.Expected, approved.Path), 500)
			}
			out.Cases = append(out.Cases, r)
		}
	}
	if !present {
		// The approved request is always represented, even when the suite
		// omitted it or nothing could be executed.
		entry := CaseResult{ID: "approved", Title: fmt.Sprintf("%s %s", approved.Method, approved.Path), Method: approved.Method, Path: approved.Path, ExpectedStatus: approved.Expected}
		if canExecute && (evidence.Verdict == VerdictPass || evidence.Verdict == VerdictFail) {
			entry.Status = StatusFailed
			if evidence.Verdict == VerdictPass {
				entry.Status = StatusPassed
			}
			entry.ActualStatus = evidence.Actual
			out.Executed = &ExecutedCase{ID: entry.ID, Title: entry.Title, Method: approved.Method, Path: approved.Path, ExpectedStatus: approved.Expected, ActualStatus: evidence.Actual, Verdict: evidence.Verdict}
		} else {
			entry.Status = StatusNotExecuted
			entry.Reason = truncateRunes(fmt.Sprintf("approved request %s %s is outside the approved runner scope", approved.Method, approved.Path), 500)
		}
		out.Cases = append(out.Cases, entry)
	}
	for _, c := range out.Cases {
		switch c.Status {
		case StatusPassed:
			out.Summary.Passed++
		case StatusFailed:
			out.Summary.Failed++
		default:
			out.Summary.NotExecuted++
		}
	}
	switch {
	case out.Executed == nil:
		out.Verdict = VerdictNotExecuted
	case out.Executed.Verdict == VerdictPass:
		out.Verdict = VerdictPass
	default:
		out.Verdict = VerdictFail
	}
	return out
}

func AnalysisOffline(verdict, summary string, causes, mergedFrom []string, citations []Citation) AnalysisOutput {
	if verdict != VerdictPass && verdict != VerdictFail && verdict != VerdictNotExecuted {
		verdict = VerdictFail
	}
	if strings.TrimSpace(summary) == "" {
		summary = "No analysis summary was provided."
	}
	if causes == nil {
		causes = []string{}
	}
	if mergedFrom != nil {
		mergedFrom = slices.Clone(mergedFrom)
	}
	return AnalysisOutput{
		SchemaVersion: 1, Verdict: verdict, Summary: truncateRunes(summary, 4000),
		Causes: causes, Citations: nonNilCitations(citations), MergedFrom: mergedFrom,
	}
}

// MergeAnalyses combines two analysis outputs without losing their origin.
func MergeAnalyses(left, right AnalysisOutput, leftNode, rightNode string) AnalysisOutput {
	var parts, causes, merged []string
	var cits []Citation
	if strings.TrimSpace(left.Summary) != "" {
		parts = append(parts, left.Summary)
	}
	if strings.TrimSpace(right.Summary) != "" {
		parts = append(parts, right.Summary)
	}
	causes = append(causes, left.Causes...)
	causes = append(causes, right.Causes...)
	cits = append(cits, left.Citations...)
	cits = append(cits, right.Citations...)
	merged = append(merged, left.MergedFrom...)
	if len(merged) == 0 {
		merged = append(merged, leftNode)
	}
	merged = append(merged, right.MergedFrom...)
	if len(right.MergedFrom) == 0 {
		merged = append(merged, rightNode)
	}
	verdict := VerdictPass
	for _, v := range []string{left.Verdict, right.Verdict} {
		if v == VerdictFail {
			verdict = VerdictFail
			break
		}
		if v == VerdictNotExecuted {
			verdict = VerdictNotExecuted
		}
	}
	if len(causes) > 20 {
		causes = causes[:20]
	}
	if len(merged) > 20 {
		merged = merged[:20]
	}
	if len(cits) > 20 {
		cits = cits[:20]
	}
	return AnalysisOffline(verdict, truncateRunes(strings.Join(parts, "\n\n"), 4000), causes, merged, cits)
}

func ReportOffline(title string, exec ExecutionOutput, execNode, execDigest string, analysis AnalysisOutput, analysisNode, analysisDigest string) ReportOutput {
	if title == "" {
		title = "Run report"
	}
	findings := make([]ReportFinding, 0, len(exec.Cases))
	for _, c := range exec.Cases {
		detail := c.Reason
		if c.ActualStatus != 0 {
			detail = fmt.Sprintf("Expected HTTP %d, received HTTP %d.", c.ExpectedStatus, c.ActualStatus)
		}
		findings = append(findings, ReportFinding{Title: truncateRunes(c.Title, 200), Status: c.Status, Detail: truncateRunes(detail, 1000)})
		if len(findings) == 50 {
			break
		}
	}
	sources := []ReportSource{}
	if execNode != "" {
		sources = append(sources, ReportSource{Node: execNode, Digest: execDigest})
	}
	if analysisNode != "" {
		sources = append(sources, ReportSource{Node: analysisNode, Digest: analysisDigest})
	}
	summary := analysis.Summary
	if strings.TrimSpace(summary) == "" {
		summary = fmt.Sprintf("%s: %d passed, %d failed, %d not executed.", exec.Verdict, exec.Summary.Passed, exec.Summary.Failed, exec.Summary.NotExecuted)
	}
	return ReportOutput{
		SchemaVersion: 1, Title: truncateRunes(title, 200), Summary: truncateRunes(summary, 4000),
		Verdict: exec.Verdict, Counts: exec.Summary, Findings: findings, Sources: sources,
	}
}
