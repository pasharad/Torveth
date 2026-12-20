package contracts

import (
	"crypto/sha256"
	"embed"
	"encoding/json"
	"fmt"
	"slices"

	pb "torveth/gen/platform/runtime/v1"
)

//go:embed manifests/*.json
var descriptors embed.FS

// Agent identifies an immutable fixture descriptor, not a signed executable.
type Agent struct {
	SchemaDigest           string            `json:"schema_digest"`
	Schemas                map[string]string `json:"schemas"`
	Permissions            []string          `json:"permissions"`
	Resources              map[string]int    `json:"resources"`
	Name, Kind, Entrypoint string
	SDK                    string       `json:"sdk_compatibility"`
	Schema                 string       `json:"schema"`
	ID                     string       `json:"id"`
	Version                string       `json:"version"`
	Language               string       `json:"language"`
	Framework              string       `json:"framework"`
	Required               []string     `json:"required_features"`
	Manifest               *pb.Manifest `json:"-"`
}

func Resolve(framework string) (Agent, error) {
	language := map[string]string{"eino": "go", "langgraph": "python"}[framework]
	if language == "" {
		return Agent{}, fmt.Errorf("expected eino or langgraph")
	}
	raw, err := descriptors.ReadFile("manifests/" + framework + ".json")
	if err != nil {
		return Agent{}, err
	}
	var a Agent
	if json.Unmarshal(raw, &a) != nil || a.Schema != "torveth.agent/v1" || a.ID != "triage" || a.Version != "1.0.0" || a.Language != language || a.Framework != framework || !slices.Equal(a.Required, []string{"structured-output", framework}) {
		return Agent{}, fmt.Errorf("invalid %s fixture manifest", framework)
	}
	if a.Name == "" || a.Kind != "agent" || a.SDK != "fixture-v1" || a.Entrypoint != "triage" || a.Permissions == nil || len(a.Permissions) != 0 || a.Resources["max_calls"] != 2 || a.Resources["max_output_bytes"] != 8192 || a.Resources["max_memory_bytes"] != 268435456 || a.SchemaDigest != fmt.Sprintf("sha256:%x", sha256.Sum256(schemaBytes)) {
		return Agent{}, fmt.Errorf("invalid fixture metadata")
	}
	for _, name := range []string{"input", "config", "output"} {
		if a.Schemas[name] != "triage-v1.json#/$defs/"+name {
			return Agent{}, fmt.Errorf("invalid schema reference")
		}
	}
	ref := &pb.ComponentRef{Id: a.ID, Version: a.Version, Digest: fmt.Sprintf("sha256:%x", sha256.Sum256(raw))}
	a.Manifest = &pb.Manifest{Component: ref, DescriptorJson: raw}
	return a, nil
}
