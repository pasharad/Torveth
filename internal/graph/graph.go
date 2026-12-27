// Package graph compiles typed Torveth workflow snapshots.
package graph

import (
	"cmp"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
)

type Node struct {
	ID        string    `json:"id"`
	Component string    `json:"component"`
	Position  *Position `json:"position,omitempty"`
	Config    *Config   `json:"config,omitempty"`
}

type Position struct {
	X *float64 `json:"x"`
	Y *float64 `json:"y"`
}

type Config struct {
	Version      int     `json:"version"`
	Label        *string `json:"label,omitempty"`
	Timeout      *int    `json:"timeout_seconds,omitempty"`
	AgentVersion string  `json:"agent_version,omitempty"`
	ModelProfile string  `json:"model_profile,omitempty"`
}

var uuidPattern = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

var agentComponents = map[string]bool{
	"retrieve@1.0.0": true, "planner@1.0.0": true, "generate@1.0.0": true,
	"triage@1.0.0": true, "report@1.0.0": true, "http@1.0.0": true,
}

func (n Node) validateSettings() error {
	if pos := n.Position; pos != nil {
		for _, v := range []*float64{pos.X, pos.Y} {
			if v == nil || *v < -100000 || *v > 100000 {
				return &NodeError{n.ID, "position requires x and y between -100000 and 100000"}
			}
		}
	}
	if c := n.Config; c != nil {
		if c.Version != 1 {
			return &NodeError{n.ID, "expected node config version 1"}
		}
		if c.Label != nil && (strings.TrimSpace(*c.Label) == "" || utf8.RuneCountInString(*c.Label) > 80) {
			return &NodeError{n.ID, "label must contain 1–80 characters"}
		}
		if c.Timeout != nil && (*c.Timeout < 1 || *c.Timeout > 30 || (n.Component != "http@1.0.0" && n.Component != "triage@1.0.0")) {
			return &NodeError{n.ID, "only HTTP and triage support a 1–30 second timeout"}
		}
		if (c.AgentVersion != "" || c.ModelProfile != "") && !agentComponents[n.Component] {
			return &NodeError{n.ID, "only agent steps accept agent or model settings"}
		}
		if c.AgentVersion != "" && !uuidPattern.MatchString(c.AgentVersion) {
			return &NodeError{n.ID, "agent_version must be a UUID"}
		}
		if c.ModelProfile != "" && !uuidPattern.MatchString(c.ModelProfile) {
			return &NodeError{n.ID, "model_profile must be a UUID"}
		}
	}
	return nil
}

type Edge struct {
	From   string `json:"from"`
	Output string `json:"output"`
	To     string `json:"to"`
	Input  string `json:"input"`
}

type Workflow struct {
	Version string `json:"version"`
	Nodes   []Node `json:"nodes"`
	Edges   []Edge `json:"edges"`
}

type Plan struct {
	Workflow Workflow   `json:"workflow"`
	Digest   string     `json:"digest"`
	Levels   [][]string `json:"levels"`
}

type ports map[string]string
type descriptor struct{ inputs, outputs ports }

// Closed fixture catalog. The graph cannot supply its own port declarations.
var catalog = map[string]descriptor{
	"merge@1.0.0":     {ports{"left": "Analysis", "right": "Analysis"}, ports{"analysis": "Analysis"}},
	"spec@1.0.0":      {nil, ports{"spec": "Spec"}},
	"retrieve@1.0.0":  {ports{"spec": "Spec"}, ports{"context": "Context"}},
	"filter@1.0.0":    {ports{"context": "Context"}, ports{"context": "Context"}},
	"planner@1.0.0":   {ports{"spec": "Spec", "context": "Context"}, ports{"plan": "TestPlan"}},
	"approval@1.0.0":  {ports{"plan": "TestPlan"}, ports{"approved": "ApprovedPlan"}},
	"generate@1.0.0":  {ports{"plan": "ApprovedPlan"}, ports{"tests": "TestSuite"}},
	"http@1.0.0":      {ports{"tests": "TestSuite"}, ports{"result": "TestResult"}},
	"condition@1.0.0": {ports{"result": "TestResult"}, ports{"pass": "TestResult", "fail": "TestResult"}},
	"triage@1.0.0":    {ports{"result": "TestResult"}, ports{"analysis": "Analysis"}},
	"report@1.0.0":    {ports{"result": "TestResult", "analysis": "Analysis"}, nil},
}

var nodeID = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,63}$`)

// NodeError lets editors focus a failing node without parsing compiler text.
type NodeError struct {
	ID      string
	Message string
}

func (e *NodeError) Error() string { return e.Message }

func Compile(r io.Reader) (Plan, error) {
	const maxBytes = 1 << 20
	input := &io.LimitedReader{R: r, N: maxBytes + 1}
	dec := json.NewDecoder(input)
	dec.DisallowUnknownFields()
	var w Workflow
	if err := dec.Decode(&w); err != nil {
		return Plan{}, err
	}
	if dec.Decode(new(json.RawMessage)) != io.EOF || input.N == 0 {
		return Plan{}, fmt.Errorf("expected one workflow of at most %d bytes", maxBytes)
	}
	if w.Version != "torveth.graph/v0.1" {
		return Plan{}, fmt.Errorf("unsupported graph version %q", w.Version)
	}
	slices.SortFunc(w.Nodes, func(a, b Node) int { return cmp.Compare(a.ID, b.ID) })
	slices.SortFunc(w.Edges, func(a, b Edge) int {
		return cmp.Or(cmp.Compare(a.To, b.To), cmp.Compare(a.Input, b.Input), cmp.Compare(a.From, b.From), cmp.Compare(a.Output, b.Output))
	})
	levels, err := w.validate()
	if err != nil {
		return Plan{}, err
	}
	snapshot, err := json.Marshal(w)
	if err != nil {
		return Plan{}, err
	}
	return Plan{Workflow: w, Digest: fmt.Sprintf("sha256:%x", sha256.Sum256(snapshot)), Levels: levels}, nil
}

func (w Workflow) validate() ([][]string, error) {
	nodes := make(map[string]descriptor)
	var entry string
	for _, n := range w.Nodes {
		if !nodeID.MatchString(n.ID) {
			return nil, fmt.Errorf("invalid node ID %q", n.ID)
		}
		if _, ok := nodes[n.ID]; ok {
			return nil, &NodeError{n.ID, fmt.Sprintf("duplicate node %q", n.ID)}
		}
		d, ok := catalog[n.Component]
		if !ok {
			return nil, &NodeError{n.ID, fmt.Sprintf("%s: unknown component", n.ID)}
		}
		if err := n.validateSettings(); err != nil {
			return nil, err
		}
		nodes[n.ID] = d
		if len(d.inputs) == 0 {
			if entry != "" {
				return nil, &NodeError{n.ID, fmt.Sprintf("multiple entry nodes: %s and %s", entry, n.ID)}
			}
			entry = n.ID
		}
	}
	if entry == "" {
		return nil, fmt.Errorf("missing spec entry node")
	}

	writers := make(map[string]string)
	children := make(map[string][]string)
	pending := make(map[string]int)
	for _, e := range w.Edges {
		src, dst := e.From+"."+e.Output, e.To+"."+e.Input
		out, in := nodes[e.From].outputs[e.Output], nodes[e.To].inputs[e.Input]
		if out == "" || in == "" {
			if _, ok := nodes[e.To]; ok {
				return nil, &NodeError{e.To, "unknown node or port on incoming connection"}
			}
			return nil, fmt.Errorf("unknown node or port")
		}
		if out != in {
			return nil, &NodeError{e.To, fmt.Sprintf("incompatible ports: %s (%s) -> %s (%s)", src, out, dst, in)}
		}
		if prev, ok := writers[dst]; ok {
			return nil, &NodeError{e.To, fmt.Sprintf("multiple writers for %s: %s and %s", dst, prev, src)}
		}
		writers[dst] = src
		children[e.From] = append(children[e.From], e.To)
		pending[e.To]++
	}
	for _, n := range w.Nodes {
		var missing []string
		for port := range nodes[n.ID].inputs {
			if writers[n.ID+"."+port] == "" {
				missing = append(missing, port)
			}
		}
		if len(missing) > 0 {
			slices.Sort(missing)
			return nil, &NodeError{n.ID, fmt.Sprintf("%s: missing required inputs %v", n.ID, missing)}
		}
	}
	return order(entry, children, pending, len(nodes))
}

// Levels describe dependency depth, not synchronization barriers for a worker.
func order(entry string, children map[string][]string, pending map[string]int, remaining int) ([][]string, error) {
	var levels [][]string
	ready := []string{entry}
	for len(ready) > 0 {
		slices.Sort(ready)
		levels = append(levels, ready)
		remaining -= len(ready)
		var next []string
		for _, id := range ready {
			for _, child := range children[id] {
				pending[child]--
				if pending[child] == 0 {
					next = append(next, child)
				}
			}
		}
		ready = next
	}
	if remaining != 0 {
		return nil, fmt.Errorf("cycle or unreachable nodes: %d unscheduled", remaining)
	}
	return levels, nil
}
