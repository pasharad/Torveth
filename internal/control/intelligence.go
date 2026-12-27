package control

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"sort"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"go.temporal.io/sdk/activity"
	"go.temporal.io/sdk/temporal"
	"torveth/internal/fixture"
	"torveth/internal/steps"
)

var allowedAgents = map[string]bool{
	fixture.AgentKnowledgeRetriever: true,
	fixture.AgentTestPlanner:        true,
	fixture.AgentAPITestGenerator:   true,
	fixture.AgentFailureAnalysis:    true,
	fixture.AgentReport:             true,
}

var allowedTools = map[string]bool{
	"knowledge.query": true,
	"model.complete":  true,
	"evidence.read":   true,
}

// requiredTools are the Tool Gateway grants an agent activity must hold.
var requiredTools = map[string][]string{
	fixture.AgentKnowledgeRetriever: {"knowledge.query"},
	fixture.AgentTestPlanner:        {"model.complete"},
	fixture.AgentAPITestGenerator:   {"model.complete"},
	fixture.AgentFailureAnalysis:    {"model.complete", "evidence.read"},
	fixture.AgentReport:             {"model.complete", "evidence.read"},
}

var defaultGrants = [][2]string{
	{fixture.AgentKnowledgeRetriever, "knowledge.query"},
	{fixture.AgentTestPlanner, "model.complete"},
	{fixture.AgentTestPlanner, "knowledge.query"},
	{fixture.AgentAPITestGenerator, "model.complete"},
	{fixture.AgentAPITestGenerator, "knowledge.query"},
	{fixture.AgentFailureAnalysis, "model.complete"},
	{fixture.AgentFailureAnalysis, "evidence.read"},
	{fixture.AgentFailureAnalysis, "knowledge.query"},
	{fixture.AgentReport, "model.complete"},
	{fixture.AgentReport, "evidence.read"},
}

func chunkText(body string) []string {
	var chunks []string
	var cur strings.Builder
	flush := func() {
		if s := strings.TrimSpace(cur.String()); s != "" {
			chunks = append(chunks, s)
		}
		cur.Reset()
	}
	for _, line := range strings.Split(body, "\n") {
		if utf8.RuneCountInString(cur.String())+utf8.RuneCountInString(line) > 600 && cur.Len() > 0 {
			flush()
		}
		cur.WriteString(line)
		cur.WriteString("\n")
	}
	flush()
	return chunks
}

func tokenEstimate(s string) int {
	n := utf8.RuneCountInString(s)/4 + 8
	if n < 1 {
		return 1
	}
	return n
}

func queryTerms(query string) []string {
	seen := map[string]bool{}
	var terms []string
	for _, w := range strings.FieldsFunc(strings.ToLower(query), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	}) {
		if len(w) >= 3 && !seen[w] {
			seen[w] = true
			terms = append(terms, w)
		}
	}
	return terms
}

type rowQuerier interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

type scoredChunk struct {
	citation fixture.Citation
	score    int
}

func retrieveCitations(ctx context.Context, q rowQuerier, workspace, query string, limit int) ([]fixture.Citation, error) {
	rows, err := q.Query(ctx, `SELECT s.name,d.id::text,d.title,d.version,c.section,c.text,c.digest FROM knowledge_chunks c JOIN knowledge_documents d ON d.workspace=c.workspace AND d.id=c.document JOIN knowledge_sources s ON s.workspace=d.workspace AND s.id=d.source WHERE c.workspace=$1 AND s.enabled ORDER BY d.title,c.section`, workspace)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	terms := queryTerms(query)
	var scored []scoredChunk
	for rows.Next() {
		var c fixture.Citation
		var text string
		if err := rows.Scan(&c.Source, &c.Document, &c.Title, &c.Version, &c.Chunk, &text, &c.Digest); err != nil {
			return nil, err
		}
		lower := strings.ToLower(c.Title + " " + text)
		score := 0
		for _, t := range terms {
			score += strings.Count(lower, t)
		}
		if len(terms) > 0 && score == 0 {
			continue
		}
		runes := []rune(text)
		if len(runes) > 240 {
			c.Excerpt = string(runes[:240])
		} else {
			c.Excerpt = text
		}
		scored = append(scored, scoredChunk{c, score})
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	sort.SliceStable(scored, func(i, j int) bool {
		if scored[i].score != scored[j].score {
			return scored[i].score > scored[j].score
		}
		if scored[i].citation.Title != scored[j].citation.Title {
			return scored[i].citation.Title < scored[j].citation.Title
		}
		return scored[i].citation.Chunk < scored[j].citation.Chunk
	})
	out := []fixture.Citation{}
	for i, s := range scored {
		if i >= limit {
			break
		}
		out = append(out, s.citation)
	}
	return out, nil
}

func (a *API) intelligence(m *http.ServeMux) {
	// Credentials: values are write-only over this API; only fingerprints list.
	m.HandleFunc("GET "+root+"/credentials", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT id,name,kind,fingerprint,revoked,created_at FROM credentials WHERE workspace=$1 ORDER BY name`, q.workspace)
	}))
	m.HandleFunc("POST "+root+"/credentials", a.wrap("owner", func(q *request) (any, error) {
		var in struct {
			Name   string `json:"name"`
			Kind   string `json:"kind"`
			Secret string `json:"secret"`
		}
		if q.decode(&in) != nil || !validName(in.Name) || len(in.Secret) < 1 || len(in.Secret) > 512 {
			return nil, invalid
		}
		kind := in.Kind
		if kind == "" {
			kind = "api-key"
		}
		if kind != "api-key" && kind != "bearer" {
			return nil, invalid
		}
		fp := fmt.Sprintf("sha256:%x", sha256.Sum256([]byte(in.Secret)))
		var id string
		err := q.tx.QueryRow(q, `INSERT INTO credentials(workspace,name,kind,fingerprint) VALUES($1,$2,$3,$4) RETURNING id::text`, q.workspace, in.Name, kind, fp).Scan(&id)
		if err != nil {
			return nil, err
		}
		key, kerr := a.Store.credentialKey()
		if kerr != nil {
			return nil, problem{503, "credential encryption is not configured on the server"}
		}
		ciphertext, err := encryptSecret(key, q.workspace, id, []byte(in.Secret))
		if err != nil {
			return nil, err
		}
		if _, err := q.tx.Exec(q, `INSERT INTO credential_secrets(workspace,id,ciphertext) VALUES($1,$2,$3)`, q.workspace, id, ciphertext); err != nil {
			return nil, err
		}
		return object{"id": id, "fingerprint": fp}, q.audit("credential.create", id)
	}))
	m.HandleFunc("PUT "+root+"/credentials/{id}", a.wrap("owner", func(q *request) (any, error) {
		var in struct {
			Revoked *bool `json:"revoked"`
		}
		id := q.PathValue("id")
		if !validID(id) || q.decode(&in) != nil || in.Revoked == nil {
			return nil, invalid
		}
		tag, err := q.tx.Exec(q, `UPDATE credentials SET revoked=$3 WHERE workspace=$1 AND id=$2`, q.workspace, id, *in.Revoked)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() != 1 {
			return nil, missing
		}
		return object{"revoked": *in.Revoked}, q.audit("credential.revoked", id)
	}))

	// Model providers and profiles. Offline is deterministic and local;
	// anthropic/openai kinds call an owner-configured endpoint server-side.
	m.HandleFunc("GET "+root+"/model-providers", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT id,name,kind,base_url,enabled,created_at FROM model_providers WHERE workspace=$1 ORDER BY name`, q.workspace)
	}))
	m.HandleFunc("POST "+root+"/model-providers", a.wrap("owner", func(q *request) (any, error) {
		var in struct {
			Name    string `json:"name"`
			Kind    string `json:"kind"`
			BaseURL string `json:"base_url"`
		}
		if q.decode(&in) != nil || !validName(in.Name) {
			return nil, invalid
		}
		kind := in.Kind
		if kind == "" {
			kind = "offline"
		}
		if !providerKinds[kind] {
			return nil, invalid
		}
		baseURL := strings.TrimSpace(in.BaseURL)
		if kind == "offline" {
			if baseURL != "" {
				return nil, problem{400, "offline providers do not take a base_url"}
			}
		} else if !validBaseURLFor(baseURL, allowLocalProviders(), allowedProviderHosts()) {
			return nil, problem{400, "base_url must be an https URL without credentials, query, or fragment (private/loopback addresses require the operator setting TORVETH_ALLOW_LOCAL_PROVIDERS=1 or a TORVETH_PROVIDER_ALLOWED_HOSTS entry)"}
		}
		var id string
		err := q.tx.QueryRow(q, `INSERT INTO model_providers(workspace,name,kind,base_url) VALUES($1,$2,$3,$4) RETURNING id::text`, q.workspace, in.Name, kind, baseURL).Scan(&id)
		if err != nil {
			return nil, err
		}
		return object{"id": id}, q.audit("model-provider.create", id)
	}))
	m.HandleFunc("PUT "+root+"/model-providers/{id}", a.wrap("owner", toggleModel("model_providers")))
	m.HandleFunc("DELETE "+root+"/model-providers/{id}", a.wrap("owner", func(q *request) (any, error) {
		id := q.PathValue("id")
		if !validID(id) {
			return nil, invalid
		}
		var refs int
		if err := q.tx.QueryRow(q, `SELECT count(*) FROM model_profiles WHERE workspace=$1 AND provider=$2`, q.workspace, id).Scan(&refs); err != nil {
			return nil, err
		}
		if refs > 0 {
			return nil, problem{409, fmt.Sprintf("provider is referenced by %d model profile(s); disable or delete those profiles first", refs)}
		}
		tag, err := q.tx.Exec(q, `DELETE FROM model_providers WHERE workspace=$1 AND id=$2`, q.workspace, id)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() != 1 {
			return nil, missing
		}
		return object{"deleted": true}, q.audit("model-provider.delete", id)
	}))
	// resolveProviderSecret decrypts a workspace credential server-side for
	// a provider probe. The secret is used only for the outbound header.
	resolveProviderSecret := func(q *request, credID string) (string, string, error) {
		var kind string
		var revoked bool
		var ciphertext []byte
		err := q.tx.QueryRow(q, `SELECT c.kind,c.revoked,cs.ciphertext FROM credentials c JOIN credential_secrets cs ON cs.workspace=c.workspace AND cs.id=c.id WHERE c.workspace=$1 AND c.id=$2`, q.workspace, credID).Scan(&kind, &revoked, &ciphertext)
		if err != nil {
			return "", "", missing
		}
		if revoked {
			return "", "", problem{400, "credential is revoked"}
		}
		key, kerr := a.Store.credentialKey()
		if kerr != nil {
			return "", "", problem{503, "credential encryption is not configured on the server"}
		}
		plain, derr := decryptSecret(key, q.workspace, credID, ciphertext)
		if derr != nil {
			return "", "", problem{503, errCredentialKey.Error()}
		}
		return string(plain), kind, nil
	}
	providerProbeProblem := func(err error) error {
		switch {
		case errors.Is(err, errProviderAuth):
			return problem{502, "provider authentication failed (401/403): check the credential and its permissions for this model"}
		case errors.Is(err, errProviderRateLimited):
			return problem{429, "provider rate limited the probe (429); wait and retry"}
		case errors.Is(err, errProviderBlocked):
			return problem{400, "provider address is blocked by the server SSRF guard; local/private endpoints require the operator setting TORVETH_ALLOW_LOCAL_PROVIDERS=1 or a TORVETH_PROVIDER_ALLOWED_HOSTS entry"}
		case errors.Is(err, errProviderRejected):
			return problem{502, err.Error()}
		default:
			return problem{502, "provider unreachable or invalid response: " + truncateRunes(err.Error(), 200)}
		}
	}
	loadProvider := func(q *request, id string) (string, string, error) {
		var kind, baseURL string
		err := q.tx.QueryRow(q, `SELECT kind,base_url FROM model_providers WHERE workspace=$1 AND id=$2`, q.workspace, id).Scan(&kind, &baseURL)
		if err != nil {
			return "", "", missing
		}
		return kind, baseURL, nil
	}
	m.HandleFunc("POST "+root+"/model-providers/{id}/test", a.wrap("owner", func(q *request) (any, error) {
		id := q.PathValue("id")
		var in struct {
			Credential string `json:"credential"`
			Model      string `json:"model"`
		}
		if !validID(id) || q.decode(&in) != nil || !validID(in.Credential) || !validName(in.Model) || len(in.Model) > 128 {
			return nil, invalid
		}
		kind, baseURL, err := loadProvider(q, id)
		if err != nil {
			return nil, err
		}
		if kind == "offline" {
			return nil, problem{400, "offline providers have no connection to test"}
		}
		secret, credKind, err := resolveProviderSecret(q, in.Credential)
		if err != nil {
			return nil, err
		}
		latency, err := testProviderConnection(q, kind, baseURL, in.Model, secret, credKind)
		if err != nil {
			return nil, providerProbeProblem(err)
		}
		return object{"ok": true, "model": in.Model, "latency_ms": latency}, q.audit("model-provider.test", id)
	}))
	m.HandleFunc("POST "+root+"/model-providers/{id}/models", a.wrap("owner", func(q *request) (any, error) {
		id := q.PathValue("id")
		var in struct {
			Credential string `json:"credential"`
		}
		if !validID(id) || q.decode(&in) != nil || !validID(in.Credential) {
			return nil, invalid
		}
		kind, baseURL, err := loadProvider(q, id)
		if err != nil {
			return nil, err
		}
		if kind == "offline" {
			return nil, problem{400, "offline providers have no models endpoint; enter a model ID manually"}
		}
		secret, credKind, err := resolveProviderSecret(q, in.Credential)
		if err != nil {
			return nil, err
		}
		models, err := listModels(q, kind, baseURL, secret, credKind)
		if err != nil {
			return nil, providerProbeProblem(err)
		}
		return object{"models": models}, q.audit("model-provider.models", id)
	}))
	m.HandleFunc("GET "+root+"/model-profiles", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT mp.id,mp.name,mp.model,mp.token_budget,mp.enabled,mp.created_at,p.name provider,c.name credential,coalesce((SELECT sum(input_tokens+output_tokens) FROM model_usage u WHERE u.workspace=mp.workspace AND u.profile=mp.id),0) used_tokens FROM model_profiles mp JOIN model_providers p ON p.workspace=mp.workspace AND p.id=mp.provider LEFT JOIN credentials c ON c.workspace=mp.workspace AND c.id=mp.credential WHERE mp.workspace=$1 ORDER BY mp.name`, q.workspace)
	}))
	m.HandleFunc("POST "+root+"/model-profiles", a.wrap("owner", func(q *request) (any, error) {
		var in struct {
			Name        string  `json:"name"`
			Provider    string  `json:"provider"`
			Model       string  `json:"model"`
			Credential  *string `json:"credential"`
			TokenBudget int64   `json:"token_budget"`
		}
		if q.decode(&in) != nil || !validName(in.Name) || !validID(in.Provider) || !validName(in.Model) || len(in.Model) > 128 || (in.Credential != nil && !validID(*in.Credential)) {
			return nil, invalid
		}
		budget := in.TokenBudget
		if budget == 0 {
			budget = 100000
		}
		if budget < 1 || budget > 100000000 {
			return nil, invalid
		}
		var cred any
		if in.Credential != nil {
			cred = *in.Credential
		}
		var kind string
		if err := q.tx.QueryRow(q, `SELECT kind FROM model_providers WHERE workspace=$1 AND id=$2`, q.workspace, in.Provider).Scan(&kind); err != nil {
			return nil, invalid
		}
		if kind != "offline" {
			if in.Credential == nil {
				return nil, problem{400, "remote providers require a credential on the profile"}
			}
			var revoked bool
			if err := q.tx.QueryRow(q, `SELECT revoked FROM credentials WHERE workspace=$1 AND id=$2`, q.workspace, *in.Credential).Scan(&revoked); err != nil || revoked {
				return nil, problem{400, "credential is missing or revoked"}
			}
		}
		var id string
		err := q.tx.QueryRow(q, `INSERT INTO model_profiles(workspace,name,provider,model,credential,token_budget) VALUES($1,$2,$3,$4,$5,$6) RETURNING id::text`, q.workspace, in.Name, in.Provider, in.Model, cred, budget).Scan(&id)
		if err != nil {
			return nil, err
		}
		return object{"id": id}, q.audit("model-profile.create", id)
	}))
	m.HandleFunc("PUT "+root+"/model-profiles/{id}", a.wrap("owner", toggleModel("model_profiles")))
	m.HandleFunc("GET "+root+"/model-usage", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT profile,run,node,agent,provider,model,input_tokens,output_tokens,created_at FROM model_usage WHERE workspace=$1 ORDER BY created_at DESC LIMIT 200`, q.workspace)
	}))

	// Knowledge sources and documents.
	m.HandleFunc("GET "+root+"/knowledge-sources", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT id,name,kind,enabled,created_at FROM knowledge_sources WHERE workspace=$1 ORDER BY name`, q.workspace)
	}))
	m.HandleFunc("POST "+root+"/knowledge-sources", a.wrap("owner", func(q *request) (any, error) {
		var in struct {
			Name string `json:"name"`
		}
		if q.decode(&in) != nil || !validName(in.Name) {
			return nil, invalid
		}
		var id string
		err := q.tx.QueryRow(q, `INSERT INTO knowledge_sources(workspace,name) VALUES($1,$2) RETURNING id::text`, q.workspace, in.Name).Scan(&id)
		if err != nil {
			return nil, err
		}
		return object{"id": id}, q.audit("knowledge-source.create", id)
	}))
	m.HandleFunc("PUT "+root+"/knowledge-sources/{id}", a.wrap("owner", toggleModel("knowledge_sources")))
	m.HandleFunc("GET "+root+"/knowledge-documents", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT d.id,d.source,d.title,d.version,d.digest,d.created_at,char_length(d.body) body_chars,(SELECT count(*) FROM knowledge_chunks c WHERE c.workspace=d.workspace AND c.document=d.id) chunks FROM knowledge_documents d WHERE d.workspace=$1 ORDER BY d.title,d.version`, q.workspace)
	}))
	m.HandleFunc("POST "+root+"/knowledge-sources/{source}/documents", a.wrap("editor", func(q *request) (any, error) {
		var in struct {
			Title   string `json:"title"`
			Version string `json:"version"`
			Body    string `json:"body"`
		}
		source := q.PathValue("source")
		if !validID(source) || q.decode(&in) != nil || !validName(in.Title) || !validName(in.Version) || len(in.Version) > 64 || len(in.Body) < 1 || len(in.Body) > 65536 {
			return nil, invalid
		}
		chunks := chunkText(in.Body)
		if len(chunks) == 0 || len(chunks) > 100 {
			return nil, invalid
		}
		digest := fmt.Sprintf("sha256:%x", sha256.Sum256([]byte(in.Body)))
		var id string
		err := q.tx.QueryRow(q, `INSERT INTO knowledge_documents(workspace,source,title,version,body,digest) VALUES($1,$2,$3,$4,$5,$6) RETURNING id::text`, q.workspace, source, in.Title, in.Version, in.Body, digest).Scan(&id)
		if err != nil {
			return nil, err
		}
		for i, ch := range chunks {
			if _, err := q.tx.Exec(q, `INSERT INTO knowledge_chunks(workspace,document,section,text,digest) VALUES($1,$2,$3,$4,$5)`, q.workspace, id, i, ch, fmt.Sprintf("sha256:%x", sha256.Sum256([]byte(ch)))); err != nil {
				return nil, err
			}
		}
		return object{"id": id, "digest": digest, "chunks": len(chunks)}, q.audit("knowledge-document.create", id)
	}))

	// Tool Gateway grants.
	m.HandleFunc("GET "+root+"/tool-grants", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT id,agent,tool,enabled,created_at FROM tool_grants WHERE workspace=$1 ORDER BY agent,tool`, q.workspace)
	}))
	m.HandleFunc("POST "+root+"/tool-grants", a.wrap("owner", func(q *request) (any, error) {
		var in struct {
			Agent string `json:"agent"`
			Tool  string `json:"tool"`
		}
		if q.decode(&in) != nil || !allowedAgents[in.Agent] || !allowedTools[in.Tool] {
			return nil, invalid
		}
		var id string
		err := q.tx.QueryRow(q, `INSERT INTO tool_grants(workspace,agent,tool) VALUES($1,$2,$3) RETURNING id::text`, q.workspace, in.Agent, in.Tool).Scan(&id)
		if err != nil {
			return nil, err
		}
		return object{"id": id}, q.audit("tool-grant.create", id)
	}))
	m.HandleFunc("POST "+root+"/tool-grants/defaults", a.wrap("owner", func(q *request) (any, error) {
		created := 0
		for _, g := range defaultGrants {
			tag, err := q.tx.Exec(q, `INSERT INTO tool_grants(workspace,agent,tool) VALUES($1,$2,$3) ON CONFLICT(workspace,agent,tool) DO NOTHING`, q.workspace, g[0], g[1])
			if err != nil {
				return nil, err
			}
			created += int(tag.RowsAffected())
		}
		return object{"created": created}, q.audit("tool-grant.defaults", q.workspace)
	}))
	m.HandleFunc("PUT "+root+"/tool-grants/{id}", a.wrap("owner", toggleModel("tool_grants")))

	// Grant-checked manual knowledge query (the same path agents use).
	m.HandleFunc("POST "+root+"/knowledge/query", a.wrap("editor", func(q *request) (any, error) {
		var in struct {
			Agent string `json:"agent"`
			Query string `json:"query"`
		}
		if q.decode(&in) != nil || len(in.Query) < 1 || len(in.Query) > 512 {
			return nil, invalid
		}
		agent := in.Agent
		if agent == "" {
			agent = fixture.AgentTestPlanner
		}
		if !allowedAgents[agent] {
			return nil, invalid
		}
		var granted bool
		err := q.tx.QueryRow(q, `SELECT enabled FROM tool_grants WHERE workspace=$1 AND agent=$2 AND tool='knowledge.query'`, q.workspace, agent).Scan(&granted)
		if err != nil || !granted {
			return nil, forbidden
		}
		citations, err := retrieveCitations(q, q.tx, q.workspace, in.Query, 5)
		if err != nil {
			return nil, err
		}
		return object{"agent": agent, "citations": citations, "count": len(citations)}, q.audit("knowledge.query", agent)
	}))

	// Persisted agent outputs for a run, with citations.
	m.HandleFunc("GET "+runPath+"/intelligence", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT node,agent,coalesce(agent_version::text,'') AS agent_version,step_type,provider,model,output,citations,digest,created_at FROM agent_outputs WHERE workspace=$1 AND run=$2 ORDER BY created_at,node`, q.workspace, q.PathValue("run"))
	}))
}

func toggleModel(table string) endpoint {
	return func(q *request) (any, error) {
		var in struct {
			Enabled *bool `json:"enabled"`
		}
		id := q.PathValue("id")
		if !validID(id) || q.decode(&in) != nil || in.Enabled == nil {
			return nil, invalid
		}
		tag, err := q.tx.Exec(q, `UPDATE `+table+` SET enabled=$3 WHERE workspace=$1 AND id=$2`, q.workspace, id, *in.Enabled)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() != 1 {
			return nil, missing
		}
		return object{"enabled": *in.Enabled}, q.audit(table+".enabled", id)
	}
}

func truncateRunes(s string, n int) string {
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}

// startModelHeartbeat records activity heartbeats while a model call is in
// flight so a future interpreter version can safely allow longer calls.
// (RunDAGV3's scheduling options govern current runs; see docs/intelligence.md.)
func startModelHeartbeat(ctx context.Context) (stop func()) {
	done := make(chan struct{})
	go func() {
		ticker := time.NewTicker(2 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-done:
				return
			case <-ticker.C:
				activity.RecordHeartbeat(ctx, "waiting for model provider")
			}
		}
	}()
	return func() { close(done) }
}

// Intelligence is the Tool/Model/Knowledge gateway activity. It revalidates
// the run binding and profile pin, enforces grants and token budget, then
// produces the agent summary — deterministically for the offline provider,
// or via one bounded completion against the profile's remote provider —
// whose citations and usage are persisted idempotently. The graph's test
// case is never invented here.
func (d Dispatcher) Intelligence(ctx context.Context, in fixture.IntelligenceInput) (fixture.IntelligenceResult, error) {
	denied := temporal.NewNonRetryableApplicationError("unapproved intelligence binding", "PermissionDenied", nil)
	typed := in.Schema != ""
	custom := typed && len(in.SchemaRaw) > 0
	b := in.Binding
	if b == nil || !validID(b.Run) || !validID(b.Component) || !(allowedAgents[in.Agent] || in.AgentVersion != "" || agentStepTypes[in.StepType] || custom) {
		return fixture.IntelligenceResult{}, denied
	}
	if typed {
		if custom {
			if !stepKeyPattern.MatchString(in.StepType) || in.Schema != customSchemaName(in.StepType) || steps.ValidSchema(in.SchemaRaw) != nil {
				return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("step output schema does not match the step type", "InvalidConfig", nil)
			}
		} else if !steps.Known(in.Schema) || in.StepType == "" || steps.SchemaForStepType(in.StepType) != in.Schema {
			return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("step output schema does not match the step type", "InvalidConfig", nil)
		}
		if in.Agent == "" {
			if custom {
				return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("custom step types require an agent", "InvalidConfig", nil)
			}
			in.Agent = builtinKeyForStep(in.StepType)
		}
	}
	tx, err := d.Store.Begin(ctx)
	if err != nil {
		return fixture.IntelligenceResult{}, err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	var p plan
	var approved bool
	var digest string
	var descriptor []byte
	info := activity.GetInfo(ctx).WorkflowExecution.RunID
	err = tx.QueryRow(ctx, `SELECT r.plan,t.approved,c.digest,c.descriptor FROM runs r
  JOIN projections x ON x.run=r.id AND (x.temporal_run IS NULL OR x.temporal_run=$4) AND x.state IN ('PENDING_START','RUNNING','WAITING_APPROVAL')
  JOIN versions v ON (v.workspace,v.project,v.id)=(r.workspace,r.project,r.version)
  JOIN components c ON c.workspace=r.workspace AND c.id=v.component
  JOIN trust t ON t.workspace=c.workspace AND t.component=c.id
  WHERE r.id=$1 AND c.id=$2 AND r.digest=$3`, b.Run, b.Component, b.Plan, info).Scan(&p, &approved, &digest, &descriptor)
	if err != nil || !approved || p.hash() != b.Plan || digest != b.Digest || p.Digest != digest || !p.validTarget() || (p.Intelligence == nil && len(p.AgentPins) == 0) {
		return fixture.IntelligenceResult{}, denied
	}
	pin, hasPin := p.AgentPins[in.Node]
	if pin.AgentVersion == "" && p.Intelligence == nil {
		return fixture.IntelligenceResult{}, denied
	}
	stepType := pin.StepType
	if stepType == "" {
		stepType = in.StepType
	}
	if typed {
		if custom {
			if stepType != in.StepType || in.Schema != customSchemaName(stepType) {
				return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("step output schema does not match the pinned step type", "InvalidConfig", nil)
			}
			ref := ""
			for _, n := range p.Graph.Nodes {
				if n.ID == in.Node {
					ref = n.Component
				}
			}
			def, ok := p.StepTypes[ref]
			if !ok || def.StepType != in.StepType || def.SchemaName != in.Schema || !sameJSON(def.Schema, in.SchemaRaw) {
				return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("custom step type does not match the published version", "InvalidConfig", nil)
			}
		} else if steps.SchemaForStepType(stepType) != in.Schema {
			return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("step output schema does not match the pinned step type", "InvalidConfig", nil)
		}
	}
	// Load the pinned agent version (instructions and tool grants are data
	// read at call time; the digest pins which version was approved).
	var versionInstructions string
	var versionTools []string
	hasVersion := false
	if pin.AgentVersion != "" {
		var vDigest, vName, vStep string
		var toolsRaw []byte
		err := tx.QueryRow(ctx, `SELECT av.digest,av.instructions,av.tools,a.name,a.step_type FROM agent_versions av JOIN agents a ON a.workspace=av.workspace AND av.agent=a.id WHERE av.workspace=$1 AND av.id=$2`, p.Workspace, pin.AgentVersion).Scan(&vDigest, &versionInstructions, &toolsRaw, &vName, &vStep)
		if err != nil || vDigest != pin.AgentDigest || vName != pin.Agent || vStep != pin.StepType {
			return fixture.IntelligenceResult{}, denied
		}
		_ = json.Unmarshal(toolsRaw, &versionTools)
		hasVersion = true
	}
	effectiveProfile, wantProvider, wantModel := "", "", ""
	if pin.Profile != "" {
		effectiveProfile, wantProvider, wantModel = pin.Profile, pin.Provider, pin.Model
	} else if p.Intelligence != nil {
		effectiveProfile, wantProvider, wantModel = p.Intelligence.Profile, p.Intelligence.Provider, p.Intelligence.Model
	}
	if effectiveProfile == "" {
		return fixture.IntelligenceResult{}, denied
	}
	_ = descriptor
	if typed {
		// Idempotent replay: return the persisted typed output without re-charging.
		var storedDigest, storedProvider, storedModel, storedAgentVersion, storedStep string
		rerr := tx.QueryRow(ctx, `SELECT digest,provider,model,coalesce(agent_version::text,''),step_type FROM step_outputs WHERE workspace=$1 AND run=$2 AND node=$3`, p.Workspace, b.Run, in.Node).Scan(&storedDigest, &storedProvider, &storedModel, &storedAgentVersion, &storedStep)
		if rerr == nil {
			raw, perr := readStepParts(ctx, tx, p.Workspace, b.Run, in.Node)
			if perr != nil || len(raw) == 0 || digestOf(raw) != storedDigest {
				return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("step output expired or unavailable", "InvalidOutput", nil)
			}
			var outRaw, citRaw json.RawMessage
			var cits []fixture.Citation
			_ = tx.QueryRow(ctx, `SELECT output,citations FROM agent_outputs WHERE workspace=$1 AND run=$2 AND node=$3 AND agent=$4`, p.Workspace, b.Run, in.Node, in.Agent).Scan(&outRaw, &citRaw)
			_ = json.Unmarshal(citRaw, &cits)
			if cits == nil {
				cits = []fixture.Citation{}
			}
			summary := summaryFromTypedOutput(raw)
			var agentOut struct {
				Summary string `json:"summary"`
			}
			_ = json.Unmarshal(outRaw, &agentOut)
			if agentOut.Summary != "" {
				summary = agentOut.Summary
			}
			if summary == "" {
				summary = stepTitleFor(in) + " output"
			}
			return fixture.IntelligenceResult{Agent: in.Agent, AgentVersion: storedAgentVersion, StepType: storedStep, Provider: storedProvider, Model: storedModel, Summary: summary, Citations: cits, Digest: storedDigest, Output: raw}, nil
		}
		if !errors.Is(rerr, pgx.ErrNoRows) {
			return fixture.IntelligenceResult{}, rerr
		}
	} else {
		// Idempotent replay: return the persisted output without re-charging.
		var outRaw, citRaw json.RawMessage
		var provider, model, storedVersion, storedStep string
		err = tx.QueryRow(ctx, `SELECT provider,model,output,citations,coalesce(agent_version::text,''),step_type FROM agent_outputs WHERE workspace=$1 AND run=$2 AND node=$3 AND agent=$4`, p.Workspace, b.Run, in.Node, in.Agent).Scan(&provider, &model, &outRaw, &citRaw, &storedVersion, &storedStep)
		if err == nil {
			var out struct {
				Summary string `json:"summary"`
			}
			var cits []fixture.Citation
			_ = json.Unmarshal(outRaw, &out)
			_ = json.Unmarshal(citRaw, &cits)
			if cits == nil {
				cits = []fixture.Citation{}
			}
			return fixture.IntelligenceResult{Agent: in.Agent, AgentVersion: storedVersion, StepType: storedStep, Provider: provider, Model: model, Summary: out.Summary, Citations: cits, Digest: digestOf(append(append([]byte{}, outRaw...), citRaw...))}, nil
		}
	}
	// Profile must still be enabled, credential unrevoked, pin consistent.
	var profileID, profProvider, profModel, profKind, profBaseURL, credKind, credID string
	var ciphertext []byte
	var budget int64
	var profEnabled, provEnabled, credRevoked bool
	var hasCred bool
	err = tx.QueryRow(ctx, `SELECT mp.id::text,mp.model,mp.token_budget,mp.enabled,pr.name,pr.enabled,pr.kind,pr.base_url,c.id IS NOT NULL,coalesce(c.revoked,false),coalesce(c.kind,''),coalesce(c.id::text,''),cs.ciphertext FROM model_profiles mp JOIN model_providers pr ON pr.workspace=mp.workspace AND pr.id=mp.provider LEFT JOIN credentials c ON c.workspace=mp.workspace AND c.id=mp.credential LEFT JOIN credential_secrets cs ON cs.workspace=mp.workspace AND cs.id=mp.credential WHERE mp.workspace=$1 AND mp.id=$2`, p.Workspace, effectiveProfile).Scan(&profileID, &profModel, &budget, &profEnabled, &profProvider, &provEnabled, &profKind, &profBaseURL, &hasCred, &credRevoked, &credKind, &credID, &ciphertext)
	if err != nil || !profEnabled || !provEnabled || (hasCred && credRevoked) || (profKind != "offline" && !hasCred) || profProvider != wantProvider || profModel != wantModel {
		return fixture.IntelligenceResult{}, denied
	}
	grant := func(tool string) bool {
		if hasVersion {
			return slices.Contains(versionTools, tool)
		}
		var enabled bool
		e := tx.QueryRow(ctx, `SELECT enabled FROM tool_grants WHERE workspace=$1 AND agent=$2 AND tool=$3`, p.Workspace, in.Agent, tool).Scan(&enabled)
		return e == nil && enabled
	}
	required := requiredTools[in.Agent]
	if custom {
		required = []string{"model.complete"}
	} else if hasVersion || typed {
		required = requiredToolsForStep(stepType)
	}
	for _, tool := range required {
		if !grant(tool) {
			return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("tool grant missing: "+tool, "PermissionDenied", nil)
		}
	}
	citations := []fixture.Citation{}
	if in.Agent == fixture.AgentKnowledgeRetriever || grant("knowledge.query") {
		q := in.Query
		if q == "" {
			q = in.Target + " " + in.Method + " " + in.Path
		}
		citations, err = retrieveCitations(ctx, tx, p.Workspace, q, 5)
		if err != nil {
			return fixture.IntelligenceResult{}, err
		}
	}
	isRetriever := in.Agent == fixture.AgentKnowledgeRetriever || stepType == fixture.StepKnowledgeRetrieval
	prompt := strings.Join([]string{in.Agent, in.Query, in.Target, in.Method, in.Path, in.Analysis}, " ")
	remote := profKind != "offline" && !isRetriever
	var summary string
	var outBytes []byte
	inTokens, outTokens := 0, 0
	if typed && remote {
		// Typed remote completion: ask for one JSON object matching the
		// step's schema, validate it, and re-ask at most twice with the
		// validation error. Every attempt reserves its allowance against the
		// budget; usage is recorded once on success.
		key, kerr := d.Store.credentialKey()
		if kerr != nil {
			return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError(errCredentialKey.Error(), "CredentialKey", nil)
		}
		plain, derr := decryptSecret(key, p.Workspace, credID, ciphertext)
		if derr != nil {
			return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError(errCredentialKey.Error(), "CredentialKey", nil)
		}
		schemaRaw := in.SchemaRaw
		if !custom {
			schemaRaw, _ = steps.SchemaRaw(in.Schema)
		}
		instructions := agentInstructions[in.Agent]
		if hasVersion && strings.TrimSpace(versionInstructions) != "" {
			instructions = versionInstructions
		}
		instructions = strings.TrimSpace(instructions) + "\nReturn only one JSON object that validates against this JSON Schema. No markdown fences, no commentary.\n" + string(schemaRaw)
		var citeText strings.Builder
		for i, c := range citations {
			fmt.Fprintf(&citeText, "\n[%d] %s / %s v%s chunk %d: %s", i+1, c.Source, c.Title, c.Version, c.Chunk, truncateRunes(c.Excerpt, 300))
		}
		base := "Produce the " + in.Schema + " step output for the graph inputs below.\n" + truncateRunes(typedPayload(in)+citeText.String(), 12000)
		lastErr := ""
		for attempt := 0; attempt < 3 && outBytes == nil; attempt++ {
			modelPrompt := base
			if lastErr != "" {
				modelPrompt += "\nYour previous output was rejected: " + lastErr + "\nReturn a corrected JSON object."
			}
			estIn := tokenEstimate(instructions) + tokenEstimate(modelPrompt)
			var used int64
			if err := tx.QueryRow(ctx, `SELECT coalesce(sum(input_tokens+output_tokens),0) FROM model_usage WHERE workspace=$1 AND profile=$2`, p.Workspace, profileID).Scan(&used); err != nil {
				return fixture.IntelligenceResult{}, err
			}
			if used+int64(inTokens+outTokens+estIn+1024) > budget {
				return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("model token budget exceeded", "BudgetExceeded", nil)
			}
			stopHeartbeat := startModelHeartbeat(ctx)
			text, upIn, upOut, callErr := callModelTokens(ctx, profKind, profBaseURL, profModel, string(plain), credKind, instructions, modelPrompt, 1024)
			stopHeartbeat()
			if callErr != nil {
				switch {
				case errors.Is(callErr, errProviderAuth):
					return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("model provider authentication failed (401/403); check the profile credential", "PermissionDenied", nil)
				case errors.Is(callErr, errProviderBlocked):
					return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("model provider address blocked by the server SSRF guard", "PermissionDenied", nil)
				case errors.Is(callErr, errProviderRejected):
					return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError(callErr.Error(), "InvalidOutput", nil)
				default:
					return fixture.IntelligenceResult{}, callErr
				}
			}
			if upIn == 0 && upOut == 0 {
				upIn, upOut = estIn, tokenEstimate(text)
			}
			inTokens += upIn
			outTokens += upOut
			raw, perr := extractJSONObject(text)
			if perr == nil {
				raw, perr = canonicalJSON(raw)
			}
			if perr == nil {
				if custom {
					perr = steps.ValidateRaw(in.SchemaRaw, raw)
				} else {
					perr = steps.Validate(in.Schema, raw)
				}
			}
			if perr == nil {
				outBytes = raw
				summary = summaryFromTypedOutput(raw)
				if summary == "" {
					summary = stepTitleFor(in) + " output"
				}
				break
			}
			lastErr = truncateRunes(perr.Error(), 300)
		}
		if outBytes == nil {
			return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("model output did not match "+in.Schema+": "+lastErr, "InvalidOutput", nil)
		}
	} else if typed {
		if custom {
			return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("custom step types require a remote model provider", "InvalidConfig", nil)
		}
		out, sum, terr := typedOffline(in, citations)
		if terr != nil {
			return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError(terr.Error(), "InvalidOutput", nil)
		}
		raw, cerr := canonicalJSON(out)
		if cerr != nil {
			return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("invalid deterministic output", "InvalidOutput", nil)
		}
		if verr := steps.Validate(in.Schema, raw); verr != nil {
			return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError(verr.Error(), "InvalidOutput", nil)
		}
		outBytes = raw
		summary = sum
		if !isRetriever {
			inTokens, outTokens = tokenEstimate(prompt), tokenEstimate(summary)
			var used int64
			if err := tx.QueryRow(ctx, `SELECT coalesce(sum(input_tokens+output_tokens),0) FROM model_usage WHERE workspace=$1 AND profile=$2`, p.Workspace, profileID).Scan(&used); err != nil {
				return fixture.IntelligenceResult{}, err
			}
			if used+int64(inTokens+outTokens) > budget {
				return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("model token budget exceeded", "BudgetExceeded", nil)
			}
		}
	} else if remote {
		// Remote completion: reserve the full output allowance against the
		// budget before spending anything upstream, then record the
		// provider-reported usage when it returns. The call runs inside
		// this transaction; nothing is persisted if it fails, so an
		// activity retry re-asks the provider but never double-records
		// usage locally.
		var citeText strings.Builder
		for i, c := range citations {
			fmt.Fprintf(&citeText, "\n[%d] %s / %s v%s chunk %d: %s", i+1, c.Source, c.Title, c.Version, c.Chunk, truncateRunes(c.Excerpt, 300))
		}
		modelPrompt := truncateRunes(prompt+citeText.String(), 12000)
		estIn := tokenEstimate(modelPrompt)
		var used int64
		if err := tx.QueryRow(ctx, `SELECT coalesce(sum(input_tokens+output_tokens),0) FROM model_usage WHERE workspace=$1 AND profile=$2`, p.Workspace, profileID).Scan(&used); err != nil {
			return fixture.IntelligenceResult{}, err
		}
		if used+int64(estIn+512) > budget {
			return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("model token budget exceeded", "BudgetExceeded", nil)
		}
		key, kerr := d.Store.credentialKey()
		if kerr != nil {
			return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError(errCredentialKey.Error(), "CredentialKey", nil)
		}
		plain, derr := decryptSecret(key, p.Workspace, credID, ciphertext)
		if derr != nil {
			return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError(errCredentialKey.Error(), "CredentialKey", nil)
		}
		stopHeartbeat := startModelHeartbeat(ctx)
		instructions := agentInstructions[in.Agent]
		if hasVersion && strings.TrimSpace(versionInstructions) != "" {
			instructions = versionInstructions
		}
		text, upIn, upOut, callErr := callModel(ctx, profKind, profBaseURL, profModel, string(plain), credKind, instructions, modelPrompt)
		stopHeartbeat()
		if callErr != nil {
			switch {
			case errors.Is(callErr, errProviderAuth):
				return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("model provider authentication failed (401/403); check the profile credential", "PermissionDenied", nil)
			case errors.Is(callErr, errProviderBlocked):
				return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("model provider address blocked by the server SSRF guard", "PermissionDenied", nil)
			case errors.Is(callErr, errProviderRejected):
				return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError(callErr.Error(), "InvalidOutput", nil)
			default:
				// Rate-limited (after retries), transport, and 5xx errors
				// stay retryable; nothing was persisted, so no double-record.
				return fixture.IntelligenceResult{}, callErr
			}
		}
		summary = truncateRunes(strings.TrimSpace(text), 2000)
		if summary == "" {
			return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("model provider returned an empty completion", "InvalidOutput", nil)
		}
		inTokens, outTokens = upIn, upOut
		if inTokens == 0 && outTokens == 0 {
			inTokens, outTokens = estIn, tokenEstimate(summary)
		}
	} else {
		templateKey := in.Agent
		if hasPin {
			templateKey = builtinKeyForStep(pin.StepType)
		}
		switch templateKey {
		case fixture.AgentKnowledgeRetriever:
			summary = fmt.Sprintf("Retrieved %d cited knowledge chunks for %s %s.", len(citations), in.Method, in.Path)
		case fixture.AgentTestPlanner:
			summary = fmt.Sprintf("Planned %s %s against %s expecting HTTP %d, with %d citation(s).", in.Method, in.Path, in.Target, in.Expected, len(citations))
		case fixture.AgentAPITestGenerator:
			summary = fmt.Sprintf("Generated API test: %s %s against %s expecting HTTP %d, with %d citation(s).", in.Method, in.Path, in.Target, in.Expected, len(citations))
		case fixture.AgentFailureAnalysis:
			if in.Verdict == "PASS" {
				summary = fmt.Sprintf("No failure: %s %s returned expected HTTP %d.", in.Method, in.Path, in.Expected)
			} else {
				summary = fmt.Sprintf("Failure analysis: %s %s expected HTTP %d, received %d (%s).", in.Method, in.Path, in.Expected, in.Actual, in.Verdict)
			}
		case fixture.AgentReport:
			summary = fmt.Sprintf("Report: %s %s verdict %s (expected HTTP %d, received %d). Analysis: %s", in.Method, in.Path, in.Verdict, in.Expected, in.Actual, truncateRunes(in.Analysis, 512))
		}
		if !isRetriever {
			inTokens, outTokens = tokenEstimate(prompt), tokenEstimate(summary)
			var used int64
			if err := tx.QueryRow(ctx, `SELECT coalesce(sum(input_tokens+output_tokens),0) FROM model_usage WHERE workspace=$1 AND profile=$2`, p.Workspace, profileID).Scan(&used); err != nil {
				return fixture.IntelligenceResult{}, err
			}
			if used+int64(inTokens+outTokens) > budget {
				return fixture.IntelligenceResult{}, temporal.NewNonRetryableApplicationError("model token budget exceeded", "BudgetExceeded", nil)
			}
		}
	}
	outputObj := object{
		"agent": in.Agent, "summary": summary, "target": in.Target, "method": in.Method, "path": in.Path,
		"expected": in.Expected, "actual": in.Actual, "verdict": in.Verdict,
	}
	if in.Analysis != "" {
		outputObj["analysis"] = truncateRunes(in.Analysis, 512)
	}
	outJSON, _ := json.Marshal(outputObj)
	citJSON, _ := json.Marshal(citations)
	digestOut := digestOf(append(append([]byte{}, outJSON...), citJSON...))
	if typed {
		digestOut = digestOf(outBytes)
	}
	if !isRetriever {
		if _, err := tx.Exec(ctx, `INSERT INTO model_usage(workspace,profile,run,node,agent,provider,model,input_tokens,output_tokens) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(workspace,run,node,agent) DO NOTHING`, p.Workspace, profileID, b.Run, in.Node, in.Agent, profProvider, profModel, inTokens, outTokens); err != nil {
			return fixture.IntelligenceResult{}, err
		}
	}
	var versionArg any
	if pin.AgentVersion != "" {
		versionArg = pin.AgentVersion
	}
	if typed {
		var schemaRaw json.RawMessage
		if custom {
			schemaRaw = in.SchemaRaw
		}
		if _, err := saveStepOutput(ctx, tx, p.Workspace, b.Run, in.Node, stepType, in.Schema, schemaRaw, profProvider, profModel, versionArg, outBytes); err != nil {
			return fixture.IntelligenceResult{}, err
		}
	}
	if _, err := tx.Exec(ctx, `INSERT INTO agent_outputs(workspace,run,node,agent,provider,model,output,citations,digest,agent_version,step_type) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(workspace,run,node,agent) DO NOTHING`, p.Workspace, b.Run, in.Node, in.Agent, profProvider, profModel, outJSON, citJSON, digestOut, versionArg, stepType); err != nil {
		return fixture.IntelligenceResult{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return fixture.IntelligenceResult{}, err
	}
	result := fixture.IntelligenceResult{Agent: in.Agent, AgentVersion: pin.AgentVersion, StepType: pin.StepType, Provider: profProvider, Model: profModel, Summary: summary, Citations: citations, InputTokens: inTokens, OutputTokens: outTokens, Digest: digestOut}
	if typed {
		result.StepType = stepType
		result.Output = outBytes
	}
	return result, nil
}
