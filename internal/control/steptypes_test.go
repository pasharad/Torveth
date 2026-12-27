package control

import (
	"encoding/json"
	"testing"

	"torveth/internal/graph"
	"torveth/internal/steps"
)

func TestValidateStepType(t *testing.T) {
	ports := map[string]string{"spec": "Spec"}
	schema := json.RawMessage(`{"type":"object","required":["summary"],"properties":{"summary":{"type":"string"}}}`)
	if err := validateStepType("contract-check", "Contract check", "Checks contracts", ports, ports, schema); err != nil {
		t.Fatalf("valid custom step type rejected: %v", err)
	}
	bad := []struct {
		name, key, label, desc string
		inputs, outputs        map[string]string
		schema                 json.RawMessage
	}{
		{"builtin step type", "planner", "Plan", "", ports, ports, schema},
		{"builtin component", "http", "HTTP", "", ports, ports, schema},
		{"bad key", "Contract", "Contract", "", ports, ports, schema},
		{"empty name", "contract", " ", "", ports, ports, schema},
		{"long description", "contract", "Contract", string(make([]byte, 501)), ports, ports, schema},
		{"no inputs", "contract", "Contract", "", map[string]string{}, ports, schema},
		{"no outputs", "contract", "Contract", "", ports, map[string]string{}, schema},
		{"two outputs", "contract", "Contract", "", ports, map[string]string{"a": "Spec", "b": "Spec"}, schema},
		{"bad port name", "contract", "Contract", "", map[string]string{"Spec": "Spec"}, ports, schema},
		{"empty port type", "contract", "Contract", "", map[string]string{"spec": " "}, ports, schema},
		{"array schema", "contract", "Contract", "", ports, ports, json.RawMessage(`[]`)},
		{"invalid schema", "contract", "Contract", "", ports, ports, json.RawMessage(`{"type":`)},
		{"empty schema", "contract", "Contract", "", ports, ports, nil},
	}
	for _, tc := range bad {
		if err := validateStepType(tc.key, tc.label, tc.desc, tc.inputs, tc.outputs, tc.schema); err == nil {
			t.Errorf("%s: expected an error", tc.name)
		}
	}
}

func TestRoleOrder(t *testing.T) {
	if !(roleRank["admin"] > roleRank["owner"] && roleRank["owner"] > roleRank["editor"] && roleRank["editor"] > roleRank["viewer"]) {
		t.Fatalf("unexpected role order: %v", roleRank)
	}
	if roleRank["removed"] != 0 {
		t.Fatalf("removed must have no rank")
	}
}

func TestCompileWithCatalogCustomStepType(t *testing.T) {
	raw := []byte(`{"version":"torveth.graph/v0.1","nodes":[{"id":"spec","component":"spec@1.0.0"},{"id":"contract","component":"contract-check@1.0.0"}],"edges":[{"from":"spec","output":"spec","to":"contract","input":"spec"}]}`)
	components := graph.BuiltinComponents()
	components["contract-check@1.0.0"] = steps.Component{
		Ref: "contract-check@1.0.0", Name: "Contract check", StepType: "contract-check",
		Inputs: map[string]string{"spec": "Spec"}, Outputs: map[string]string{"spec": "Spec"},
		OutputSchema: "custom-contract-check-v1", AgentCapable: true,
	}
	p, err := compileWithCatalog(raw, components)
	if err != nil {
		t.Fatalf("custom catalog rejected graph: %v", err)
	}
	if len(p.Workflow.Nodes) != 2 {
		t.Fatalf("nodes: %v", p.Workflow.Nodes)
	}
	if _, err := compile(raw); err == nil {
		t.Fatal("built-in catalog must reject a custom component")
	}
}
