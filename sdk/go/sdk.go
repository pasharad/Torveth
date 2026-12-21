// Package sdk provides the Torveth v1 component authoring and local testing API.
package sdk

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"torveth/contracts"
)

type Property = contracts.Property
type Schema = contracts.ConfigSchema
type Manifest = contracts.Plugin
type Check struct {
	Actual   int    `json:"actual"`
	Expected int    `json:"expected"`
	Verdict  string `json:"verdict"`
}
type Result struct {
	Summary string `json:"summary"`
}
type ArtifactRef struct {
	ID, Digest, MediaType string
	Size                  int64
}
type Invocation struct {
	WorkspaceID, ProjectID, RunID, NodeID, ExecutionID, AttemptID, ModelProfile string
	Config                                                                      map[string]any
	// Progress accepts a bounded percentage; it never forwards raw prompts or inputs.
	Progress func(int) error
}
type Agent interface {
	Run(context.Context, Invocation, Check) (Result, error)
}
type Tool interface {
	Call(context.Context, Invocation, Check) (Result, error)
}
type AgentFunc func(context.Context, Invocation, Check) (Result, error)

func (f AgentFunc) Run(ctx context.Context, i Invocation, c Check) (Result, error) {
	return f(ctx, i, c)
}

type ToolFunc func(context.Context, Invocation, Check) (Result, error)

func (f ToolFunc) Call(ctx context.Context, i Invocation, c Check) (Result, error) {
	return f(ctx, i, c)
}

// Describe uses the author's build bytes. Include all behavior-affecting sources.
func Describe(id, name, version, kind string, build []byte, properties map[string]Property, required ...string) Manifest {
	if properties == nil {
		properties = map[string]Property{}
	}
	return Manifest{Schema: "torveth.plugin/v1", ID: id, Name: name, Version: version, Language: "go", Kind: kind, Entrypoint: "triage", SDK: "1", Permissions: []string{}, Required: []string{"structured-output"}, Input: "triage-v1.json#/$defs/input", Output: "triage-v1.json#/$defs/output", Build: fmt.Sprintf("sha256:%x", sha256.Sum256(build)), Config: Schema{Type: "object", Properties: properties, Required: required, Additional: new(bool)}}
}

func Package(m Manifest) ([]byte, error) {
	raw, err := json.Marshal(m)
	if err != nil {
		return nil, err
	}
	_, manifest, err := contracts.ParsePlugin(raw)
	if err != nil {
		return nil, err
	}
	return json.Marshal(struct {
		Manifest json.RawMessage `json:"manifest"`
	}{manifest.DescriptorJson})
}

// Invoke applies the same checks locally and in the gRPC worker.
func Invoke(ctx context.Context, m Manifest, component any, i Invocation, c Check) (Result, error) {
	if err := ctx.Err(); err != nil {
		return Result{}, err
	}
	if _, err := Package(m); err != nil {
		return Result{}, err
	}
	if i.Config == nil {
		i.Config = map[string]any{}
	}
	cfg, err := json.Marshal(i.Config)
	if err != nil || m.Config.Validate(cfg) != nil {
		return Result{}, errors.New("invalid plugin configuration")
	}
	input, _ := json.Marshal(c)
	if !contracts.Valid("input", input) {
		return Result{}, errors.New("invalid HTTP check")
	}
	emit := i.Progress
	i.Progress = func(n int) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		if n < 0 || n > 100 {
			return errors.New("invalid progress")
		}
		if emit != nil {
			return emit(n)
		}
		return nil
	}
	var out Result
	switch v := component.(type) {
	case Agent:
		if m.Kind != "agent" {
			return Result{}, errors.New("expected agent manifest")
		}
		out, err = v.Run(ctx, i, c)
	case Tool:
		if m.Kind != "tool" {
			return Result{}, errors.New("expected tool manifest")
		}
		out, err = v.Call(ctx, i, c)
	default:
		return Result{}, errors.New("expected agent or tool")
	}
	if err != nil {
		return Result{}, err
	}
	if err = ctx.Err(); err != nil {
		return Result{}, err
	}
	raw, _ := json.Marshal(out)
	if !contracts.Valid("output", raw) {
		return Result{}, errors.New("invalid summary")
	}
	return out, nil
}
