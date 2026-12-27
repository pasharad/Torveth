package control

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"go.temporal.io/sdk/activity"
	"go.temporal.io/sdk/temporal"
	"torveth/internal/fixture"
	"torveth/internal/steps"
)

const (
	stepPartSize       = 524288
	maxStepOutputBytes = 16 * stepPartSize
	maxDownloadBytes   = 32 << 20
)

// canonicalJSON re-encodes a JSON value with sorted keys and no insignificant
// whitespace so the stored digest is stable regardless of model formatting.
func canonicalJSON(raw []byte) ([]byte, error) {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	var v any
	if err := dec.Decode(&v); err != nil {
		return nil, err
	}
	if dec.More() {
		return nil, errors.New("trailing JSON content")
	}
	return json.Marshal(v)
}

func splitParts(raw []byte) [][]byte {
	var parts [][]byte
	for len(raw) > 0 {
		n := min(len(raw), stepPartSize)
		parts = append(parts, raw[:n])
		raw = raw[n:]
	}
	return parts
}

// saveStepOutput validates and persists a typed step output idempotently. The
// provenance row is immutable and survives expiry; content is split into
// bounded parts and removed on expiry.
func saveStepOutput(ctx context.Context, tx pgx.Tx, workspace, run, node, stepType, schema string, schemaRaw json.RawMessage, provider, model string, agentVersion any, raw []byte) (string, error) {
	var verr error
	if len(schemaRaw) > 0 {
		verr = steps.ValidateRaw(schemaRaw, raw)
	} else {
		verr = steps.Validate(schema, raw)
	}
	if verr != nil {
		return "", verr
	}
	if len(raw) == 0 || len(raw) > maxStepOutputBytes {
		return "", problem{400, "step output exceeds the size limit"}
	}
	digest := digestOf(raw)
	_, err := tx.Exec(ctx, `INSERT INTO step_outputs(workspace,run,node,step_type,schema_name,schema_version,digest,size_bytes,agent_version,provider,model) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(workspace,run,node) DO NOTHING`,
		workspace, run, node, stepType, schema, steps.SchemaVersion(schema), digest, len(raw), agentVersion, provider, model)
	if err != nil {
		return "", err
	}
	var storedDigest, storedSchema string
	if err := tx.QueryRow(ctx, `SELECT digest,schema_name FROM step_outputs WHERE workspace=$1 AND run=$2 AND node=$3`, workspace, run, node).Scan(&storedDigest, &storedSchema); err != nil {
		return "", err
	}
	if storedDigest != digest || storedSchema != schema {
		return "", temporal.NewNonRetryableApplicationError("conflicting step output replay", "InvalidOutput", nil)
	}
	for i, part := range splitParts(raw) {
		if _, err := tx.Exec(ctx, `INSERT INTO step_output_parts(workspace,run,node,part,content) VALUES($1,$2,$3,$4,$5) ON CONFLICT(workspace,run,node,part) DO NOTHING`, workspace, run, node, i+1, part); err != nil {
			return "", err
		}
	}
	return digest, nil
}

type storedStep struct {
	Node         string
	StepType     string
	Schema       string
	SchemaVer    int
	Digest       string
	Size         int
	AgentVersion string
	Provider     string
	Model        string
	CreatedAt    time.Time
	ExpiresAt    time.Time
	Available    bool
}

func readStepParts(ctx context.Context, tx pgx.Tx, workspace, run, node string) ([]byte, error) {
	rows, err := tx.Query(ctx, `SELECT content FROM step_output_parts WHERE workspace=$1 AND run=$2 AND node=$3 ORDER BY part`, workspace, run, node)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []byte
	for rows.Next() {
		var part []byte
		if err := rows.Scan(&part); err != nil {
			return nil, err
		}
		out = append(out, part...)
	}
	return out, rows.Err()
}

// loadStoredStep reads one step output's content, verifying availability,
// size, and digest. Missing or expired content is a 410.
func loadStoredStep(ctx context.Context, tx pgx.Tx, workspace, project, run, node string) (storedStep, []byte, error) {
	var s storedStep
	err := tx.QueryRow(ctx, `SELECT o.node,o.step_type,o.schema_name,o.schema_version,o.digest,o.size_bytes,coalesce(o.agent_version::text,''),o.provider,o.model,o.created_at,o.expires_at,o.expires_at>now() FROM step_outputs o JOIN runs r ON r.workspace=o.workspace AND r.id=o.run WHERE r.workspace=$1 AND r.project=$2 AND r.id=$3 AND o.node=$4`,
		workspace, project, run, node).Scan(&s.Node, &s.StepType, &s.Schema, &s.SchemaVer, &s.Digest, &s.Size, &s.AgentVersion, &s.Provider, &s.Model, &s.CreatedAt, &s.ExpiresAt, &s.Available)
	if err != nil {
		return s, nil, err
	}
	if !s.Available {
		return s, nil, problem{410, "step output expired or removed"}
	}
	raw, err := readStepParts(ctx, tx, workspace, run, node)
	if err != nil {
		return s, nil, err
	}
	if len(raw) == 0 {
		return s, nil, problem{410, "step output expired or removed"}
	}
	if len(raw) != s.Size || digestOf(raw) != s.Digest {
		return s, nil, problem{500, "step output integrity check failed"}
	}
	return s, raw, nil
}

// StepOutput is the persist activity for deterministic local steps. It
// revalidates the run binding and the node's catalog schema, then stores the
// typed output with provenance. Model-backed steps persist inside
// Dispatcher.Intelligence in the same transaction as usage.
func (d Dispatcher) StepOutput(ctx context.Context, in fixture.StepPersistInput) (fixture.StepPersistResult, error) {
	deny := temporal.NewNonRetryableApplicationError("unapproved step binding", "PermissionDenied", nil)
	info := activity.GetInfo(ctx)
	b := in.Binding
	if b == nil || b.Run != info.WorkflowExecution.ID || !validID(b.Run) || !validID(b.Component) || in.Node == "" || len(in.Output) == 0 {
		return fixture.StepPersistResult{}, deny
	}
	var p plan
	var approved bool
	var digest string
	err := d.Store.QueryRow(ctx, `SELECT r.plan,t.approved,c.digest FROM runs r
  JOIN projections x ON x.run=r.id AND x.temporal_run=$4 AND x.state IN ('RUNNING','WAITING_APPROVAL')
  JOIN versions v ON (v.workspace,v.project,v.id)=(r.workspace,r.project,r.version)
  JOIN components c ON c.workspace=r.workspace AND c.id=v.component
  JOIN trust t ON t.workspace=c.workspace AND t.component=c.id
  WHERE r.id=$1 AND c.id=$2 AND r.digest=$3`, b.Run, b.Component, b.Plan, info.WorkflowExecution.RunID).Scan(&p, &approved, &digest)
	if err != nil || !approved || p.hash() != b.Plan || digest != b.Digest || p.Digest != digest || !p.validTarget() {
		return fixture.StepPersistResult{}, deny
	}
	var comp steps.Component
	found := false
	for _, n := range p.Graph.Nodes {
		if n.ID == in.Node {
			comp, found = steps.Find(n.Component)
			break
		}
	}
	if !found || comp.StepType != in.StepType || comp.OutputSchema != in.Schema {
		return fixture.StepPersistResult{}, temporal.NewNonRetryableApplicationError("step does not match the published graph", "InvalidInput", nil)
	}
	raw, err := canonicalJSON(in.Output)
	if err != nil {
		return fixture.StepPersistResult{}, temporal.NewNonRetryableApplicationError("invalid step output", "InvalidOutput", nil)
	}
	if err := steps.Validate(in.Schema, raw); err != nil {
		return fixture.StepPersistResult{}, temporal.NewNonRetryableApplicationError(err.Error(), "InvalidOutput", nil)
	}
	var agentVersion any
	if pin, ok := p.AgentPins[in.Node]; ok && pin.AgentVersion != "" {
		agentVersion = pin.AgentVersion
	}
	var outDigest string
	err = pgx.BeginFunc(ctx, d.Store.Pool, func(tx pgx.Tx) error {
		var e error
		outDigest, e = saveStepOutput(ctx, tx, p.Workspace, b.Run, in.Node, in.StepType, in.Schema, nil, "", "", agentVersion, raw)
		return e
	})
	if err != nil {
		return fixture.StepPersistResult{}, err
	}
	return fixture.StepPersistResult{Digest: outDigest}, nil
}

func (a *API) stepOutputs(m *http.ServeMux) {
	m.HandleFunc("GET "+root+"/step-catalog", a.wrap("viewer", func(q *request) (any, error) {
		_, rows, err := workspaceStepCatalog(q)
		if err != nil {
			return nil, err
		}
		enabled := map[string]bool{}
		for _, r := range rows {
			enabled[r.Ref] = r.Enabled
		}
		list := []steps.Component{}
		for _, c := range steps.All() {
			if enabled[c.Ref] {
				list = append(list, c)
			}
		}
		schemas := map[string]json.RawMessage{}
		for _, name := range steps.SchemaNames() {
			if raw, ok := steps.SchemaRaw(name); ok {
				schemas[name] = raw
			}
		}
		for _, r := range rows {
			if r.Builtin || !r.Enabled {
				continue
			}
			list = append(list, r.component())
			schemas[r.SchemaName] = r.OutputSchema
		}
		return object{"catalog_version": steps.CatalogVersion, "steps": list, "schemas": schemas}, nil
	}))
	m.HandleFunc("GET "+runPath+"/steps", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT o.node,o.step_type,o.schema_name schema,o.schema_version,o.digest,o.size_bytes,
  coalesce(o.agent_version::text,'') agent_version,o.provider,o.model,o.created_at,o.expires_at,
  (o.expires_at>now() AND EXISTS(SELECT 1 FROM step_output_parts p WHERE p.workspace=o.workspace AND p.run=o.run AND p.node=o.node AND p.part=1)) available,
  (o.schema_name='test-suite-v1') csv, coalesce(a.output->>'summary','') summary
  FROM step_outputs o JOIN runs r ON r.workspace=o.workspace AND r.id=o.run
  LEFT JOIN agent_outputs a ON a.workspace=o.workspace AND a.run=o.run AND a.node=o.node
  WHERE r.workspace=$1 AND r.project=$2 AND r.id=$3 ORDER BY o.created_at,o.node`, q.workspace, q.project, q.PathValue("run"))
	}))
	const stepPath = runPath + "/steps/{node}"
	m.HandleFunc("GET "+stepPath+"/output.json", a.wrap("viewer", func(q *request) (any, error) {
		s, raw, err := loadStoredStep(q, q.tx, q.workspace, q.project, q.PathValue("run"), q.PathValue("node"))
		if err != nil {
			return nil, err
		}
		return download{media: "application/json", digest: s.Digest, data: raw, filename: safeFilename(s.Node) + ".json"}, q.audit("step-output.read", s.Node)
	}))
	m.HandleFunc("GET "+stepPath+"/output.md", a.wrap("viewer", func(q *request) (any, error) {
		s, raw, err := loadStoredStep(q, q.tx, q.workspace, q.project, q.PathValue("run"), q.PathValue("node"))
		if err != nil {
			return nil, err
		}
		md, err := steps.Markdown(s.Schema, raw)
		if err != nil {
			return nil, err
		}
		return download{media: "text/markdown; charset=utf-8", digest: digestOf(md), data: md, filename: safeFilename(s.Node) + ".md"}, q.audit("step-output.read", s.Node)
	}))
	m.HandleFunc("GET "+stepPath+"/cases.csv", a.wrap("viewer", func(q *request) (any, error) {
		s, raw, err := loadStoredStep(q, q.tx, q.workspace, q.project, q.PathValue("run"), q.PathValue("node"))
		if err != nil {
			return nil, err
		}
		if s.Schema != "test-suite-v1" {
			return nil, problem{400, "cases.csv is only available for test-suite outputs"}
		}
		agentVersion := s.AgentVersion
		if agentVersion == "" {
			agentVersion = "local"
		}
		csv, err := steps.TestCasesCSV(raw, s.Node, agentVersion)
		if err != nil {
			return nil, err
		}
		return download{media: "text/csv; charset=utf-8", digest: digestOf(csv), data: csv, filename: safeFilename(s.Node) + ".csv"}, q.audit("step-output.read", s.Node)
	}))
	m.HandleFunc("GET "+runPath+"/download.zip", a.wrap("viewer", func(q *request) (any, error) {
		run := q.PathValue("run")
		rows, err := q.tx.Query(q, `SELECT o.node FROM step_outputs o JOIN runs r ON r.workspace=o.workspace AND r.id=o.run WHERE r.workspace=$1 AND r.project=$2 AND r.id=$3 ORDER BY o.created_at,o.node`, q.workspace, q.project, run)
		if err != nil {
			return nil, err
		}
		nodes, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return nil, err
		}
		var buf bytes.Buffer
		zw := zip.NewWriter(&buf)
		type manifestStep struct {
			Node         string   `json:"node"`
			StepType     string   `json:"step_type"`
			Schema       string   `json:"schema"`
			SchemaVer    int      `json:"schema_version"`
			Digest       string   `json:"digest"`
			AgentVersion string   `json:"agent_version"`
			Provider     string   `json:"provider"`
			Model        string   `json:"model"`
			CreatedAt    string   `json:"created_at"`
			ExpiresAt    string   `json:"expires_at"`
			Available    bool     `json:"available"`
			Files        []string `json:"files"`
		}
		manifest := struct {
			Run         string         `json:"run"`
			GeneratedAt string         `json:"generated_at"`
			Steps       []manifestStep `json:"steps"`
		}{Run: run, GeneratedAt: time.Now().UTC().Format(time.RFC3339), Steps: []manifestStep{}}
		total := 0
		for _, node := range nodes {
			if safeFilename(node) != node {
				continue
			}
			s, raw, err := loadStoredStep(q, q.tx, q.workspace, q.project, run, node)
			if err != nil {
				var p problem
				if errors.As(err, &p) && p.code == 410 {
					s = storedStep{Node: node}
					// Provenance for expired outputs is still listed in the manifest.
					_ = q.tx.QueryRow(q, `SELECT o.node,o.step_type,o.schema_name,o.schema_version,o.digest,coalesce(o.agent_version::text,''),o.provider,o.model,o.created_at,o.expires_at FROM step_outputs o JOIN runs r ON r.workspace=o.workspace AND r.id=o.run WHERE r.workspace=$1 AND r.project=$2 AND r.id=$3 AND o.node=$4`, q.workspace, q.project, run, node).Scan(&s.Node, &s.StepType, &s.Schema, &s.SchemaVer, &s.Digest, &s.AgentVersion, &s.Provider, &s.Model, &s.CreatedAt, &s.ExpiresAt)
					manifest.Steps = append(manifest.Steps, manifestStep{Node: node, StepType: s.StepType, Schema: s.Schema, SchemaVer: s.SchemaVer, Digest: s.Digest, AgentVersion: s.AgentVersion, Provider: s.Provider, Model: s.Model, CreatedAt: s.CreatedAt.UTC().Format(time.RFC3339), ExpiresAt: s.ExpiresAt.UTC().Format(time.RFC3339), Available: false, Files: []string{}})
					continue
				}
				return nil, err
			}
			md, err := steps.Markdown(s.Schema, raw)
			if err != nil {
				return nil, err
			}
			files := map[string][]byte{
				path.Join("steps", node, "output.json"): raw,
				path.Join("steps", node, "output.md"):   md,
			}
			names := []string{path.Join("steps", node, "output.json"), path.Join("steps", node, "output.md")}
			if s.Schema == "test-suite-v1" {
				av := s.AgentVersion
				if av == "" {
					av = "local"
				}
				csv, err := steps.TestCasesCSV(raw, node, av)
				if err != nil {
					return nil, err
				}
				files[path.Join("steps", node, "cases.csv")] = csv
				names = append(names, path.Join("steps", node, "cases.csv"))
			}
			for _, name := range names {
				total += len(files[name])
				if total > maxDownloadBytes {
					return nil, problem{413, "download too large"}
				}
				w, err := zw.Create(name)
				if err != nil {
					return nil, err
				}
				if _, err := w.Write(files[name]); err != nil {
					return nil, err
				}
			}
			manifest.Steps = append(manifest.Steps, manifestStep{Node: node, StepType: s.StepType, Schema: s.Schema, SchemaVer: s.SchemaVer, Digest: s.Digest, AgentVersion: s.AgentVersion, Provider: s.Provider, Model: s.Model, CreatedAt: s.CreatedAt.UTC().Format(time.RFC3339), ExpiresAt: s.ExpiresAt.UTC().Format(time.RFC3339), Available: true, Files: names})
		}
		mraw, err := json.MarshalIndent(manifest, "", "  ")
		if err != nil {
			return nil, err
		}
		w, err := zw.Create("manifest.json")
		if err != nil {
			return nil, err
		}
		if _, err := w.Write(mraw); err != nil {
			return nil, err
		}
		if err := zw.Close(); err != nil {
			return nil, err
		}
		data := buf.Bytes()
		return download{media: "application/zip", digest: digestOf(data), data: data, filename: fmt.Sprintf("run-%s.zip", run)}, q.audit("run.download", run)
	}))
}

// extractJSONObject pulls the first JSON object out of a model completion,
// tolerating surrounding prose or markdown fences.
func extractJSONObject(text string) ([]byte, error) {
	s := strings.TrimSpace(text)
	if strings.HasPrefix(s, "```") {
		if i := strings.IndexByte(s, '\n'); i >= 0 {
			s = s[i+1:]
		}
		if j := strings.LastIndex(s, "```"); j >= 0 {
			s = s[:j]
		}
		s = strings.TrimSpace(s)
	}
	start := strings.IndexByte(s, '{')
	end := strings.LastIndexByte(s, '}')
	if start < 0 || end <= start {
		return nil, errors.New("model output is not a JSON object")
	}
	raw := []byte(s[start : end+1])
	if !json.Valid(raw) {
		return nil, errors.New("model output is not valid JSON")
	}
	return raw, nil
}

// typedPayload serializes the structured upstream step outputs an agent
// receives in RunDAGV4, replacing free-form prose prompts.
func typedPayload(in fixture.IntelligenceInput) string {
	obj := map[string]any{}
	if in.Query != "" {
		obj["query"] = in.Query
	}
	if in.Target != "" || in.Method != "" || in.Path != "" {
		obj["test"] = map[string]any{"target": in.Target, "method": in.Method, "path": in.Path, "expected_status": in.Expected, "actual_status": in.Actual, "verdict": in.Verdict}
	}
	if in.Spec != nil {
		obj["spec"] = in.Spec
	}
	if in.Context != nil {
		obj["context"] = in.Context
	}
	if in.Plan != nil {
		obj["plan"] = in.Plan
		obj["plan_digest"] = in.PlanDigest
	}
	if in.ApprovalID != "" {
		obj["approval_id"] = in.ApprovalID
		obj["decision"] = in.Decision
	}
	if in.ApprovedTest != nil {
		obj["approved_test"] = in.ApprovedTest
	}
	if in.Suite != nil {
		obj["suite"] = in.Suite
	}
	if in.Execution != nil {
		obj["execution"] = in.Execution
		obj["execution_digest"] = in.ExecutionDigest
	}
	if in.AnalysisResult != nil {
		obj["analysis"] = in.AnalysisResult
		obj["analysis_digest"] = in.AnalysisDigest
	}
	raw, err := json.Marshal(obj)
	if err != nil {
		return "{}"
	}
	return string(raw)
}

func stepTitleFor(in fixture.IntelligenceInput) string {
	if in.StepTitle != "" {
		return in.StepTitle
	}
	return steps.StepTitle(in.StepType)
}

func sameJSON(a, b []byte) bool {
	ca, errA := canonicalJSON(a)
	cb, errB := canonicalJSON(b)
	return errA == nil && errB == nil && bytes.Equal(ca, cb)
}

func summaryFromTypedOutput(raw []byte) string {
	var out struct {
		Summary string `json:"summary"`
	}
	_ = json.Unmarshal(raw, &out)
	return truncateRunes(strings.TrimSpace(out.Summary), 2000)
}

// typedOffline builds the deterministic typed output for each model-capable
// step when the profile is offline (or the step is a deterministic retrieval).
func typedOffline(in fixture.IntelligenceInput, citations []fixture.Citation) ([]byte, string, error) {
	approved := fixture.TestCase{Target: in.Target, Method: in.Method, Path: in.Path, Expected: in.Expected}
	if in.ApprovedTest != nil {
		approved = *in.ApprovedTest
	}
	switch in.Schema {
	case "context-v1":
		q := in.Query
		if q == "" {
			q = strings.Join([]string{in.Target, in.Method, in.Path}, " ")
		}
		out := fixture.ContextOffline(q, citations)
		raw, err := json.Marshal(out)
		return raw, fmt.Sprintf("Retrieved %d cited knowledge chunks for %s %s.", len(citations), in.Method, in.Path), err
	case "test-plan-v1":
		spec := fixture.SpecOutput{}
		if in.Spec != nil {
			spec = *in.Spec
		} else {
			spec = fixture.SpecOutput{SchemaVersion: 1, Kind: "fixture", Title: "Spec", Summary: "Spec for " + approved.Target, Digest: digestOf([]byte(approved.Target)), Requirements: []string{}, Operations: []fixture.SpecOperation{{Method: approved.Method, Path: approved.Path}}}
		}
		out := fixture.PlanOffline(spec, approved, citations)
		raw, err := json.Marshal(out)
		return raw, out.Summary, err
	case "test-suite-v1":
		var cases []fixture.PlanCase
		if in.Plan != nil {
			cases = in.Plan.Cases
		} else {
			cases = []fixture.PlanCase{{ID: "c1", Title: fmt.Sprintf("%s %s returns HTTP %d", approved.Method, approved.Path, approved.Expected), Method: approved.Method, Path: approved.Path, ExpectedStatus: approved.Expected, Priority: "high"}}
		}
		out := fixture.SuiteOffline(cases)
		raw, err := json.Marshal(out)
		return raw, out.Summary, err
	case "analysis-v1":
		verdict := in.Verdict
		if verdict != fixture.VerdictPass && verdict != fixture.VerdictFail && verdict != fixture.VerdictNotExecuted {
			verdict = fixture.VerdictFail
		}
		var summary string
		switch verdict {
		case fixture.VerdictPass:
			summary = fmt.Sprintf("No failure: %s %s returned expected HTTP %d.", in.Method, in.Path, in.Expected)
		case fixture.VerdictNotExecuted:
			summary = fmt.Sprintf("Not executed: %s %s was not executed (expected HTTP %d).", in.Method, in.Path, in.Expected)
		default:
			summary = fmt.Sprintf("Failure analysis: %s %s expected HTTP %d, received %d (%s).", in.Method, in.Path, in.Expected, in.Actual, verdict)
		}
		out := fixture.AnalysisOffline(verdict, summary, nil, nil, citations)
		raw, err := json.Marshal(out)
		return raw, out.Summary, err
	case "report-v1":
		var exec fixture.ExecutionOutput
		if in.Execution != nil {
			exec = *in.Execution
		} else {
			status := fixture.StatusNotExecuted
			if in.Verdict == fixture.VerdictPass {
				status = fixture.StatusPassed
			} else if in.Verdict == fixture.VerdictFail {
				status = fixture.StatusFailed
			}
			verdict := in.Verdict
			if verdict == "" {
				verdict = fixture.VerdictNotExecuted
			}
			counts := fixture.ExecutionSummary{}
			switch status {
			case fixture.StatusPassed:
				counts.Passed = 1
			case fixture.StatusFailed:
				counts.Failed = 1
			default:
				counts.NotExecuted = 1
			}
			exec = fixture.ExecutionOutput{SchemaVersion: 1, Verdict: verdict, Target: in.Target, Cases: []fixture.CaseResult{{ID: "c1", Title: fmt.Sprintf("%s %s", in.Method, in.Path), Method: in.Method, Path: in.Path, ExpectedStatus: in.Expected, ActualStatus: in.Actual, Status: status}}, Summary: counts}
		}
		analysis := fixture.AnalysisOffline(fixture.VerdictFail, in.Analysis, nil, nil, citations)
		if in.AnalysisResult != nil {
			analysis = *in.AnalysisResult
		}
		out := fixture.ReportOffline("Run report", exec, in.ExecutionNode, in.ExecutionDigest, analysis, in.AnalysisNode, in.AnalysisDigest)
		raw, err := json.Marshal(out)
		return raw, out.Summary, err
	}
	return nil, "", fmt.Errorf("no deterministic builder for %s", in.Schema)
}

func safeFilename(node string) string {
	if node == "" || strings.ContainsAny(node, `/\`) || strings.Contains(node, "..") {
		return "step"
	}
	for _, r := range node {
		if !(r >= 'a' && r <= 'z' || r >= '0' && r <= '9' || r == '-' || r == '_') {
			return "step"
		}
	}
	return node
}
