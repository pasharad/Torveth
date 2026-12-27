package graph_test

import (
	"bytes"
	"encoding/json"
	"os"
	"reflect"
	"slices"
	"strings"
	"testing"

	"torveth/internal/graph"
	"torveth/internal/steps"
)

func example(t *testing.T) graph.Workflow {
	t.Helper()
	data, err := os.ReadFile("../../examples/api-qa.json")
	if err != nil {
		t.Fatal(err)
	}
	var w graph.Workflow
	if err := json.Unmarshal(data, &w); err != nil {
		t.Fatal(err)
	}
	return w
}

func compile(t *testing.T, w graph.Workflow) (graph.Plan, error) {
	t.Helper()
	data, err := json.Marshal(w)
	if err != nil {
		t.Fatal(err)
	}
	return graph.Compile(bytes.NewReader(data))
}

func TestParallelPlanStableAcrossEditorReordering(t *testing.T) {
	w := example(t)
	w.Nodes = append(w.Nodes, graph.Node{ID: "docs", Component: "retrieve@1.0.0"})
	w.Edges = append(w.Edges, graph.Edge{From: "spec", Output: "spec", To: "docs", Input: "spec"})
	p, err := compile(t, w)
	if err != nil {
		t.Fatal(err)
	}
	want := [][]string{{"spec"}, {"docs", "knowledge"}, {"plan"}, {"review"}, {"generate"}, {"execute"}, {"triage"}, {"report"}}
	if !reflect.DeepEqual(p.Levels, want) {
		t.Fatalf("levels: %v", p.Levels)
	}
	slices.Reverse(w.Nodes)
	slices.Reverse(w.Edges)
	q, err := compile(t, w)
	if err != nil || !reflect.DeepEqual(p, q) {
		t.Fatalf("reordering changed plan: %v", err)
	}
	for i, e := range w.Edges {
		if e.To == "plan" && e.Input == "context" {
			w.Edges[i].From = "docs"
		}
	}
	changed, err := compile(t, w)
	if err != nil || changed.Digest == p.Digest {
		t.Fatalf("rewiring must change digest: %v", err)
	}
}

func TestRejectInvalidWorkflow(t *testing.T) {
	cases := map[string]func(*graph.Workflow){
		"unsupported graph version": func(w *graph.Workflow) { w.Version = "v2" },
		"unknown component":         func(w *graph.Workflow) { w.Nodes[1].Component = "retrieve@latest" },
		"duplicate node":            func(w *graph.Workflow) { w.Nodes = append(w.Nodes, w.Nodes[0]) },
		"unknown node or port":      func(w *graph.Workflow) { w.Edges[0].Output = "missing" },
		"multiple writers":          func(w *graph.Workflow) { w.Edges = append(w.Edges, w.Edges[0]) },
		"missing required":          func(w *graph.Workflow) { w.Edges = w.Edges[:len(w.Edges)-1] },
		"incompatible ports":        func(w *graph.Workflow) { w.Edges[4].From = "plan"; w.Edges[4].Output = "plan" },
		"cycle": func(w *graph.Workflow) {
			w.Nodes = append(w.Nodes, graph.Node{ID: "loop", Component: "filter@1.0.0"})
			w.Edges = append(w.Edges, graph.Edge{From: "loop", Output: "context", To: "loop", Input: "context"})
		},
	}
	for reason, mutate := range cases {
		t.Run(reason, func(t *testing.T) {
			w := example(t)
			mutate(&w)
			if _, err := compile(t, w); err == nil || !strings.Contains(err.Error(), reason) {
				t.Fatalf("got %v", err)
			}
		})
	}
}

func TestNodeSettings(t *testing.T) {
	w := example(t)
	label := "Health check"
	seconds := 8
	x, y := 5.25, -100000.0
	for i, n := range w.Nodes {
		if n.ID == "execute" {
			w.Nodes[i].Position = &graph.Position{X: &x, Y: &y}
			w.Nodes[i].Config = &graph.Config{Version: 1, Timeout: &seconds, Label: &label}
		}
	}
	if _, err := compile(t, w); err != nil {
		t.Fatal(err)
	}
	seconds = 31
	if _, err := compile(t, w); err == nil {
		t.Fatal("accepted unbounded timeout")
	}
	seconds = 1
	y = -100001
	if _, err := compile(t, w); err == nil {
		t.Fatal("accepted invalid position")
	}
	y = 2
	w.Nodes[0].Config = &graph.Config{Version: 1, Timeout: &seconds}
	if _, err := compile(t, w); err == nil {
		t.Fatal("accepted spec timeout")
	}
}

func TestAgentNodeSettings(t *testing.T) {
	w := example(t)
	valid := "11111111-2222-3333-4444-555555555555"
	specIdx := -1
	for i, n := range w.Nodes {
		if n.Component == "planner@1.0.0" {
			w.Nodes[i].Config = &graph.Config{Version: 1, AgentVersion: valid, ModelProfile: valid}
		}
		if n.Component == "spec@1.0.0" {
			specIdx = i
		}
	}
	if _, err := compile(t, w); err != nil {
		t.Fatalf("rejected agent settings on planner: %v", err)
	}
	w.Nodes[specIdx].Config = &graph.Config{Version: 1, AgentVersion: valid}
	if _, err := compile(t, w); err == nil {
		t.Fatal("accepted agent settings on a non-agent step")
	}
	w.Nodes[specIdx].Config = nil
	for i, n := range w.Nodes {
		if n.Component == "planner@1.0.0" {
			w.Nodes[i].Config = &graph.Config{Version: 1, AgentVersion: "not-a-uuid"}
		}
	}
	if _, err := compile(t, w); err == nil {
		t.Fatal("accepted malformed agent_version")
	}
}

func TestCompileWithCustomComponents(t *testing.T) {
	components := graph.BuiltinComponents()
	components["contract-check@1.0.0"] = steps.Component{
		Ref: "contract-check@1.0.0", Name: "Contract check", Description: "Custom",
		StepType: "contract-check", Inputs: map[string]string{"spec": "Spec"},
		Outputs: map[string]string{"spec": "Spec"}, OutputSchema: "custom-contract-check-v1", AgentCapable: true,
	}
	w := example(t)
	w.Nodes = append(w.Nodes, graph.Node{ID: "contract", Component: "contract-check@1.0.0"})
	w.Edges = append(w.Edges, graph.Edge{From: "spec", Output: "spec", To: "contract", Input: "spec"})
	raw, err := json.Marshal(w)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := graph.CompileWith(bytes.NewReader(raw), components); err != nil {
		t.Fatalf("custom component rejected: %v", err)
	}
	if _, err := graph.Compile(bytes.NewReader(raw)); err == nil {
		t.Fatal("custom component must be rejected without a workspace catalog")
	}
	// A custom component is agent-capable but has no timeout support.
	timeout := 5
	w.Nodes[len(w.Nodes)-1].Config = &graph.Config{Version: 1, Timeout: &timeout}
	raw, _ = json.Marshal(w)
	if _, err := graph.CompileWith(bytes.NewReader(raw), components); err == nil {
		t.Fatal("custom component must reject timeouts")
	}
	label := "Contract"
	w.Nodes[len(w.Nodes)-1].Config = &graph.Config{Version: 1, Label: &label, AgentVersion: "00000000-0000-0000-0000-000000000000"}
	raw, _ = json.Marshal(w)
	if _, err := graph.CompileWith(bytes.NewReader(raw), components); err != nil {
		t.Fatalf("custom component must accept agent settings: %v", err)
	}
	// A disabled component is absent from the catalog.
	delete(components, "contract-check@1.0.0")
	w.Nodes[len(w.Nodes)-1].Config = nil
	raw, _ = json.Marshal(w)
	if _, err := graph.CompileWith(bytes.NewReader(raw), components); err == nil {
		t.Fatal("disabled custom component must be rejected")
	}
}
