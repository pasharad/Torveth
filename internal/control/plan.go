package control

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"torveth/internal/fixture"
	"torveth/internal/graph"
)

type plan struct {
	Execution                                  *fixture.Execution             `json:",omitempty"`
	Intelligence                               *fixture.IntelligenceRef       `json:",omitempty"`
	AgentPins                                  map[string]fixture.AgentPin    `json:",omitempty"`
	StepTypes                                  map[string]fixture.StepTypeDef `json:",omitempty"`
	Config                                     map[string]any                 `json:",omitempty"`
	Workspace, Project                         string
	Interpreter, Version, GraphDigest          string
	Graph                                      graph.Workflow
	Component, Framework, Digest, SchemaDigest string
	Target, Policy, Scenario                   string
	Spec                                       *fixture.SpecInput `json:",omitempty"`
}

func (p plan) hash() string {
	raw, _ := json.Marshal(p)
	return fmt.Sprintf("sha256:%x", sha256.Sum256(raw))
}

func (p plan) validTarget() bool {
	if p.Execution != nil {
		return p.Scenario == "external" && p.Target == p.Execution.Target && p.Policy == "qa-get/v1"
	}
	return p.Policy == "demo-policy/rev1" && p.Target == "fixture/v1/"+p.Scenario
}
func (p plan) input(id string) fixture.DAGInput {
	return fixture.DAGInput{Graph: p.Graph, Scenario: p.Scenario, Execution: p.Execution, Intelligence: p.Intelligence, Agents: p.AgentPins, StepTypes: p.StepTypes, Spec: p.Spec, Binding: &fixture.Binding{Run: id, Component: p.Component, Digest: p.Digest, Plan: p.hash()}}
}

func (q *request) snapshot(version, scenario string) (plan, error) {
	p := plan{Workspace: q.workspace, Project: q.project, Interpreter: "RunDAGV4", Version: version, Scenario: scenario, Target: "fixture/v1/" + scenario, Policy: "demo-policy/rev1"}
	var pinsRaw, defsRaw []byte
	err := q.tx.QueryRow(q, `SELECT graph,digest,component::text,config,coalesce(agent_pins,'{}'::jsonb),coalesce(step_types,'{}'::jsonb) FROM versions WHERE workspace=$1 AND project=$2 AND id=$3`, q.workspace, q.project, version).Scan(&p.Graph, &p.GraphDigest, &p.Component, &p.Config, &pinsRaw, &defsRaw)
	if err != nil {
		return p, err
	}
	if len(pinsRaw) > 2 {
		if err := json.Unmarshal(pinsRaw, &p.AgentPins); err != nil {
			return p, err
		}
	}
	if len(defsRaw) > 2 {
		if err := json.Unmarshal(defsRaw, &p.StepTypes); err != nil {
			return p, err
		}
	}
	agent, err := q.resolve(p.Component)
	if err != nil {
		return p, err
	}
	p.Framework = agent.Framework
	p.Digest = agent.Manifest.Component.Digest
	p.SchemaDigest = agent.SchemaDigest
	return p, nil
}
