package steps

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
)

// SafeCell neutralises spreadsheet formula injection. A cell whose first
// non-space byte could start a formula in Excel, LibreOffice or Sheets is
// prefixed with a single quote, which spreadsheets treat as literal text.
func SafeCell(s string) string {
	if s == "" {
		return s
	}
	if s[0] == '\t' || s[0] == '\r' {
		return "'" + s
	}
	trimmed := strings.TrimLeft(s, " ")
	if trimmed == "" {
		return s
	}
	switch trimmed[0] {
	case '=', '+', '-', '@', '\t', '\r':
		return "'" + s
	}
	return s
}

// mdText collapses line breaks and escapes angle brackets so untrusted model
// text cannot inject HTML when a downloaded Markdown file is rendered.
func mdText(s string) string {
	s = strings.ReplaceAll(s, "<", "&lt;")
	s = strings.ReplaceAll(s, ">", "&gt;")
	s = strings.ReplaceAll(s, "\r\n", " ")
	s = strings.ReplaceAll(s, "\n", " ")
	s = strings.ReplaceAll(s, "\r", " ")
	return s
}

func mdCell(s string) string {
	return strings.ReplaceAll(mdText(s), "|", "\\|")
}

func mdLine(b *strings.Builder, label, value string) {
	if value == "" {
		return
	}
	fmt.Fprintf(b, "**%s:** %s\n\n", label, mdText(value))
}

func mdTable(b *strings.Builder, headers []string, rows [][]string) {
	b.WriteString("| " + strings.Join(headers, " | ") + " |\n")
	b.WriteString("|" + strings.Repeat(" --- |", len(headers)) + "\n")
	for _, row := range rows {
		cells := make([]string, len(row))
		for i, c := range row {
			cells[i] = mdCell(c)
		}
		b.WriteString("| " + strings.Join(cells, " | ") + " |\n")
	}
	b.WriteString("\n")
}

func mdCitations(b *strings.Builder, cits []mdCitation) {
	if len(cits) == 0 {
		return
	}
	b.WriteString("## Citations\n\n")
	rows := make([][]string, 0, len(cits))
	for _, c := range cits {
		rows = append(rows, []string{c.Title, c.Version, c.Source, strconv.Itoa(c.Chunk), c.Excerpt})
	}
	mdTable(b, []string{"Title", "Version", "Source", "Chunk", "Excerpt"}, rows)
}

func bullets(b *strings.Builder, heading string, items []string) {
	if len(items) == 0 {
		return
	}
	fmt.Fprintf(b, "## %s\n\n", heading)
	for _, item := range items {
		fmt.Fprintf(b, "- %s\n", mdText(item))
	}
	b.WriteString("\n")
}

type mdCitation struct {
	Source   string `json:"source"`
	Document string `json:"document"`
	Title    string `json:"title"`
	Version  string `json:"version"`
	Chunk    int    `json:"chunk"`
	Digest   string `json:"digest"`
	Excerpt  string `json:"excerpt"`
}

type mdTest struct {
	Target   string `json:"Target"`
	Method   string `json:"Method"`
	Path     string `json:"Path"`
	Expected int    `json:"Expected"`
}

func mdTestLine(t mdTest) string {
	return fmt.Sprintf("%s %s on %s (expected HTTP %d)", t.Method, t.Path, t.Target, t.Expected)
}

func renderSpec(b *strings.Builder, raw []byte) error {
	var doc struct {
		Kind         string   `json:"kind"`
		Title        string   `json:"title"`
		Summary      string   `json:"summary"`
		Digest       string   `json:"digest"`
		Requirements []string `json:"requirements"`
		Operations   []struct {
			Method      string `json:"method"`
			Path        string `json:"path"`
			OperationID string `json:"operation_id"`
			Summary     string `json:"summary"`
		} `json:"operations"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return err
	}
	title := doc.Title
	if title == "" {
		title = "API spec"
	}
	fmt.Fprintf(b, "# %s\n\n", mdText(title))
	mdLine(b, "Kind", doc.Kind)
	mdLine(b, "Summary", doc.Summary)
	mdLine(b, "Source digest", doc.Digest)
	bullets(b, "Requirements", doc.Requirements)
	if len(doc.Operations) > 0 {
		b.WriteString("## Operations\n\n")
		rows := make([][]string, 0, len(doc.Operations))
		for _, op := range doc.Operations {
			rows = append(rows, []string{op.Method, op.Path, op.OperationID, op.Summary})
		}
		mdTable(b, []string{"Method", "Path", "Operation ID", "Summary"}, rows)
	}
	return nil
}

func renderContext(b *strings.Builder, raw []byte) error {
	var doc struct {
		Query     string       `json:"query"`
		Citations []mdCitation `json:"citations"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return err
	}
	b.WriteString("# Context\n\n")
	mdLine(b, "Query", doc.Query)
	mdCitations(b, doc.Citations)
	return nil
}

func renderPlanBody(b *strings.Builder, raw []byte) error {
	var plan struct {
		Title     string       `json:"title"`
		Summary   string       `json:"summary"`
		Cases     []mdPlanCase `json:"cases"`
		Risks     []string     `json:"risks"`
		Citations []mdCitation `json:"citations"`
	}
	if err := json.Unmarshal(raw, &plan); err != nil {
		return err
	}
	mdLine(b, "Plan", plan.Title)
	mdLine(b, "Summary", plan.Summary)
	if len(plan.Cases) > 0 {
		b.WriteString("## Cases\n\n")
		rows := make([][]string, 0, len(plan.Cases))
		for _, c := range plan.Cases {
			rows = append(rows, []string{c.ID, c.Title, c.Method, c.Path, strconv.Itoa(c.ExpectedStatus), c.Priority, c.Rationale})
		}
		mdTable(b, []string{"ID", "Title", "Method", "Path", "Expected", "Priority", "Rationale"}, rows)
	}
	bullets(b, "Risks", plan.Risks)
	mdCitations(b, plan.Citations)
	return nil
}

type mdPlanCase struct {
	ID             string `json:"id"`
	Title          string `json:"title"`
	Method         string `json:"method"`
	Path           string `json:"path"`
	ExpectedStatus int    `json:"expected_status"`
	Priority       string `json:"priority"`
	Rationale      string `json:"rationale"`
}

func renderTestPlan(b *strings.Builder, raw []byte) error {
	var plan struct {
		Title string `json:"title"`
	}
	if err := json.Unmarshal(raw, &plan); err != nil {
		return err
	}
	if plan.Title != "" {
		fmt.Fprintf(b, "# Test plan: %s\n\n", mdText(plan.Title))
	} else {
		b.WriteString("# Test plan\n\n")
	}
	return renderPlanBody(b, raw)
}

func renderApprovedPlan(b *strings.Builder, raw []byte) error {
	var doc struct {
		ApprovalID string          `json:"approval_id"`
		Decision   string          `json:"decision"`
		Test       mdTest          `json:"test"`
		Plan       json.RawMessage `json:"plan"`
		PlanDigest string          `json:"plan_digest"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return err
	}
	b.WriteString("# Approved plan\n\n")
	mdLine(b, "Approval ID", doc.ApprovalID)
	mdLine(b, "Decision", doc.Decision)
	fmt.Fprintf(b, "**Approved request:** %s\n\n", mdText(mdTestLine(doc.Test)))
	mdLine(b, "Plan digest", doc.PlanDigest)
	if len(doc.Plan) > 0 {
		b.WriteString("## Plan\n\n")
		if err := renderPlanBody(b, doc.Plan); err != nil {
			return err
		}
	}
	return nil
}

type mdSuiteCase struct {
	ID             string   `json:"id"`
	Title          string   `json:"title"`
	Method         string   `json:"method"`
	Path           string   `json:"path"`
	ExpectedStatus int      `json:"expected_status"`
	Steps          []string `json:"steps"`
	Priority       string   `json:"priority"`
	Rationale      string   `json:"rationale"`
}

func renderTestSuite(b *strings.Builder, raw []byte) error {
	var doc struct {
		Summary string        `json:"summary"`
		Cases   []mdSuiteCase `json:"cases"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return err
	}
	b.WriteString("# Test cases\n\n")
	mdLine(b, "Summary", doc.Summary)
	if len(doc.Cases) > 0 {
		rows := make([][]string, 0, len(doc.Cases))
		for _, c := range doc.Cases {
			rows = append(rows, []string{c.ID, c.Title, c.Method, c.Path, strconv.Itoa(c.ExpectedStatus), c.Priority, strings.Join(c.Steps, "; ")})
		}
		mdTable(b, []string{"ID", "Title", "Method", "Path", "Expected", "Priority", "Steps"}, rows)
	}
	return nil
}

func renderExecution(b *strings.Builder, raw []byte) error {
	var doc struct {
		Verdict  string `json:"verdict"`
		Target   string `json:"target"`
		Executed *struct {
			ID             string `json:"id"`
			Title          string `json:"title"`
			Method         string `json:"method"`
			Path           string `json:"path"`
			ExpectedStatus int    `json:"expected_status"`
			ActualStatus   int    `json:"actual_status"`
			Verdict        string `json:"verdict"`
		} `json:"executed"`
		Cases []struct {
			ID             string `json:"id"`
			Title          string `json:"title"`
			Method         string `json:"method"`
			Path           string `json:"path"`
			ExpectedStatus int    `json:"expected_status"`
			Status         string `json:"status"`
			ActualStatus   int    `json:"actual_status"`
			Reason         string `json:"reason"`
		} `json:"cases"`
		Summary struct {
			Passed      int `json:"passed"`
			Failed      int `json:"failed"`
			NotExecuted int `json:"not_executed"`
		} `json:"summary"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return err
	}
	b.WriteString("# Execution result\n\n")
	mdLine(b, "Verdict", doc.Verdict)
	mdLine(b, "Target", doc.Target)
	fmt.Fprintf(b, "**Counts:** %d passed, %d failed, %d not executed\n\n", doc.Summary.Passed, doc.Summary.Failed, doc.Summary.NotExecuted)
	if doc.Executed != nil {
		e := doc.Executed
		fmt.Fprintf(b, "**Executed:** %s (%s %s) expected HTTP %d, received HTTP %d — %s\n\n", mdText(e.Title), e.Method, e.Path, e.ExpectedStatus, e.ActualStatus, e.Verdict)
	}
	if len(doc.Cases) > 0 {
		b.WriteString("## Cases\n\n")
		rows := make([][]string, 0, len(doc.Cases))
		for _, c := range doc.Cases {
			actual := ""
			if c.ActualStatus != 0 {
				actual = strconv.Itoa(c.ActualStatus)
			}
			rows = append(rows, []string{c.ID, c.Title, c.Method, c.Path, strconv.Itoa(c.ExpectedStatus), actual, c.Status, c.Reason})
		}
		mdTable(b, []string{"ID", "Title", "Method", "Path", "Expected", "Actual", "Status", "Reason"}, rows)
	}
	return nil
}

func renderAnalysis(b *strings.Builder, raw []byte) error {
	var doc struct {
		Verdict    string       `json:"verdict"`
		Summary    string       `json:"summary"`
		Causes     []string     `json:"causes"`
		Citations  []mdCitation `json:"citations"`
		MergedFrom []string     `json:"merged_from"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return err
	}
	b.WriteString("# Failure analysis\n\n")
	mdLine(b, "Verdict", doc.Verdict)
	mdLine(b, "Summary", doc.Summary)
	bullets(b, "Likely causes", doc.Causes)
	mdCitations(b, doc.Citations)
	if len(doc.MergedFrom) > 0 {
		mdLine(b, "Merged from", strings.Join(doc.MergedFrom, ", "))
	}
	return nil
}

func renderReport(b *strings.Builder, raw []byte) error {
	var doc struct {
		Title   string `json:"title"`
		Summary string `json:"summary"`
		Verdict string `json:"verdict"`
		Counts  struct {
			Passed      int `json:"passed"`
			Failed      int `json:"failed"`
			NotExecuted int `json:"not_executed"`
		} `json:"counts"`
		Findings []struct {
			Title  string `json:"title"`
			Status string `json:"status"`
			Detail string `json:"detail"`
		} `json:"findings"`
		Sources []struct {
			Node   string `json:"node"`
			Digest string `json:"digest"`
		} `json:"sources"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return err
	}
	title := doc.Title
	if title == "" {
		title = "Run report"
	}
	fmt.Fprintf(b, "# %s\n\n", mdText(title))
	mdLine(b, "Verdict", doc.Verdict)
	mdLine(b, "Summary", doc.Summary)
	fmt.Fprintf(b, "**Counts:** %d passed, %d failed, %d not executed\n\n", doc.Counts.Passed, doc.Counts.Failed, doc.Counts.NotExecuted)
	if len(doc.Findings) > 0 {
		b.WriteString("## Findings\n\n")
		rows := make([][]string, 0, len(doc.Findings))
		for _, f := range doc.Findings {
			rows = append(rows, []string{f.Title, f.Status, f.Detail})
		}
		mdTable(b, []string{"Title", "Status", "Detail"}, rows)
	}
	if len(doc.Sources) > 0 {
		b.WriteString("## Sources\n\n")
		rows := make([][]string, 0, len(doc.Sources))
		for _, s := range doc.Sources {
			rows = append(rows, []string{s.Node, s.Digest})
		}
		mdTable(b, []string{"Node", "Digest"}, rows)
	}
	return nil
}

// Markdown renders a validated step output as a readable Markdown document.
func Markdown(schemaName string, raw []byte) ([]byte, error) {
	var b strings.Builder
	var err error
	switch {
	case strings.HasPrefix(schemaName, "spec-v"):
		err = renderSpec(&b, raw)
	case strings.HasPrefix(schemaName, "context-v"):
		err = renderContext(&b, raw)
	case strings.HasPrefix(schemaName, "test-plan-v"):
		err = renderTestPlan(&b, raw)
	case strings.HasPrefix(schemaName, "approved-plan-v"):
		err = renderApprovedPlan(&b, raw)
	case strings.HasPrefix(schemaName, "test-suite-v"):
		err = renderTestSuite(&b, raw)
	case strings.HasPrefix(schemaName, "execution-v"):
		err = renderExecution(&b, raw)
	case strings.HasPrefix(schemaName, "analysis-v"):
		err = renderAnalysis(&b, raw)
	case strings.HasPrefix(schemaName, "report-v"):
		err = renderReport(&b, raw)
	case strings.HasPrefix(schemaName, "custom-"):
		// Admin-supplied schemas have no bespoke renderer; show the typed
		// output as an indented JSON code block (safe for any content).
		var pretty bytes.Buffer
		if err := json.Indent(&pretty, raw, "", "  "); err != nil {
			return nil, err
		}
		b.WriteString("## Output\n\n")
		for _, line := range strings.Split(pretty.String(), "\n") {
			b.WriteString("    ")
			b.WriteString(line)
			b.WriteString("\n")
		}
	default:
		return nil, fmt.Errorf("no Markdown renderer for schema %q", schemaName)
	}
	if err != nil {
		return nil, err
	}
	out := strings.TrimRight(b.String(), "\n") + "\n"
	return []byte(out), nil
}

// TestCasesCSV renders the cases of a test-suite-v1 output as CSV. The
// column set is fixed for v1 and every cell is formula-injection-safe.
func TestCasesCSV(raw []byte, sourceNode, agentVersion string) ([]byte, error) {
	var doc struct {
		Cases []mdSuiteCase `json:"cases"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil, err
	}
	var buf bytes.Buffer
	w := csv.NewWriter(&buf)
	if err := w.Write([]string{"id", "title", "steps", "expected", "priority", "source_node", "agent_version"}); err != nil {
		return nil, err
	}
	for _, c := range doc.Cases {
		row := []string{
			SafeCell(c.ID),
			SafeCell(c.Title),
			SafeCell(strings.Join(c.Steps, "; ")),
			SafeCell(strconv.Itoa(c.ExpectedStatus)),
			SafeCell(c.Priority),
			SafeCell(sourceNode),
			SafeCell(agentVersion),
		}
		if err := w.Write(row); err != nil {
			return nil, err
		}
	}
	w.Flush()
	if err := w.Error(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
