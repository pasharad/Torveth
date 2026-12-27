package control

import (
	"errors"
	"fmt"
	"sort"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"torveth/internal/fixture"
)

// A start is accepted only once the request transaction commits. The reconciler
// dispatches it with this same workflow ID even after a lost response.
func start(q *request) (any, error) {
	var in struct {
		Version      string `json:"version"`
		Scenario     string `json:"scenario"`
		Environment  string `json:"environment"`
		Adapter      string `json:"adapter"`
		ModelProfile string `json:"model_profile"`
		Spec         *struct {
			Kind string `json:"kind"`
			Text string `json:"text"`
		} `json:"spec"`
	}
	key := q.Header.Get("Idempotency-Key")
	if !validName(key) || q.decode(&in) != nil || !validID(in.Version) {
		return nil, invalid
	}
	if in.ModelProfile != "" && !validID(in.ModelProfile) {
		return nil, invalid
	}
	var spec *fixture.SpecInput
	if in.Spec != nil {
		spec = &fixture.SpecInput{Kind: in.Spec.Kind, Text: in.Spec.Text}
		if err := spec.Validate(); err != nil {
			return nil, problem{400, "invalid spec: " + err.Error()}
		}
	}
	if in.Environment != "" {
		if !validID(in.Environment) || in.Scenario != "" || in.Adapter == "" {
			return nil, invalid
		}
		in.Scenario = "external"
	} else if in.Adapter != "" || (in.Scenario != "healthy" && in.Scenario != "unavailable") {
		return nil, invalid
	}
	if _, err := q.tx.Exec(q, "SELECT pg_advisory_xact_lock(hashtextextended($1,0))", q.workspace+key); err != nil {
		return nil, err
	}
	var id, projectID, version, scenario string
	var prior plan
	err := q.tx.QueryRow(q, `SELECT id::text,project::text,version::text,scenario,plan FROM runs WHERE workspace=$1 AND request_key=$2`, q.workspace, key).Scan(&id, &projectID, &version, &scenario, &prior)
	if err == nil {
		sameSpec := (spec == nil && prior.Spec == nil) || (spec != nil && prior.Spec != nil && *spec == *prior.Spec)
		if projectID != q.project || version != in.Version || scenario != in.Scenario || !sameSpec || (in.Environment != "" && (prior.Execution == nil || prior.Execution.Environment != in.Environment || prior.Execution.Adapter != in.Adapter)) || (in.ModelProfile != "" && (prior.Intelligence == nil || prior.Intelligence.Profile != in.ModelProfile)) || (in.ModelProfile == "" && prior.Intelligence != nil) {
			return nil, conflict
		}
		return object{"id": id}, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	p, err := q.snapshot(in.Version, in.Scenario)
	if err != nil {
		return nil, err
	}
	p.Spec = spec
	if in.Environment != "" {
		e := &fixture.Execution{Environment: in.Environment, Adapter: in.Adapter}
		err = q.tx.QueryRow(q, `SELECT name,target,mode,path,binding FROM environments JOIN qa_targets USING(workspace,target) WHERE workspace=$1 AND id=$2 AND enabled AND $3=ANY(adapters) FOR SHARE`, q.workspace, in.Environment, in.Adapter).Scan(&e.Name, &e.Target, &e.Mode, &e.Path, &e.Binding)
		if err != nil {
			return nil, err
		}
		p.Execution = e
		p.Target = e.Target
		p.Policy = "qa-get/v1"
	}
	if in.ModelProfile != "" {
		var provider, model string
		err = q.tx.QueryRow(q, `SELECT pr.name,mp.model FROM model_profiles mp JOIN model_providers pr ON pr.workspace=mp.workspace AND pr.id=mp.provider LEFT JOIN credentials c ON c.workspace=mp.workspace AND c.id=mp.credential WHERE mp.workspace=$1 AND mp.id=$2 AND mp.enabled AND pr.enabled AND (mp.credential IS NULL OR NOT c.revoked) FOR SHARE OF mp`, q.workspace, in.ModelProfile).Scan(&provider, &model)
		if err != nil {
			return nil, err
		}
		p.Intelligence = &fixture.IntelligenceRef{Profile: in.ModelProfile, Provider: provider, Model: model}
	}
	// Pinned per-node models are revalidated at start: a provider or
	// credential disabled/revoked since publish fails the start with the
	// node named, instead of failing mid-run.
	if len(p.AgentPins) > 0 {
		nodes := make([]string, 0, len(p.AgentPins))
		for node := range p.AgentPins {
			nodes = append(nodes, node)
		}
		sort.Strings(nodes)
		checked := map[string]bool{}
		for _, node := range nodes {
			pin := p.AgentPins[node]
			if pin.Profile == "" || checked[pin.Profile] {
				continue
			}
			checked[pin.Profile] = true
			var profEnabled, provEnabled, credRevoked, hasCred bool
			var kind string
			err := q.tx.QueryRow(q, `SELECT mp.enabled,pr.enabled,pr.kind,c.id IS NOT NULL,coalesce(c.revoked,false) FROM model_profiles mp JOIN model_providers pr ON pr.workspace=mp.workspace AND pr.id=mp.provider LEFT JOIN credentials c ON c.workspace=mp.workspace AND c.id=mp.credential WHERE mp.workspace=$1 AND mp.id=$2`, q.workspace, pin.Profile).Scan(&profEnabled, &provEnabled, &kind, &hasCred, &credRevoked)
			switch {
			case err != nil:
				return nil, problem{400, fmt.Sprintf("pinned model for node %q is unavailable: its profile no longer exists", node)}
			case !profEnabled:
				return nil, problem{400, fmt.Sprintf("pinned model for node %q is unavailable: profile %q is disabled", node, pin.Model)}
			case !provEnabled:
				return nil, problem{400, fmt.Sprintf("pinned model for node %q is unavailable: provider %q is disabled", node, pin.Provider)}
			case kind != "offline" && !hasCred:
				return nil, problem{400, fmt.Sprintf("pinned model for node %q is unavailable: its remote profile has no credential", node)}
			case credRevoked:
				return nil, problem{400, fmt.Sprintf("pinned model for node %q is unavailable: its credential is revoked", node)}
			}
		}
	}
	id = uuid.NewString()
	_, err = q.tx.Exec(q, `INSERT INTO runs(workspace,project,id,version,actor,request_key,scenario,plan,digest) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, q.workspace, q.project, id, in.Version, q.actor, key, in.Scenario, p, p.hash())
	if err != nil {
		return nil, err
	}
	_, err = q.tx.Exec(q, `INSERT INTO projections(run) VALUES($1)`, id)
	if err != nil {
		return nil, err
	}
	_, err = q.tx.Exec(q, `INSERT INTO run_events(run,state) VALUES($1,'PENDING_START')`, id)
	if err != nil {
		return nil, err
	}
	return object{"id": id}, q.audit("run.start", id)
}
