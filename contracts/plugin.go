package contracts

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"

	pb "torveth/gen/platform/runtime/v1"
)

// Plugin v1 has one typed extension point. Descriptors are data only. Installed
// workers supply code, and no descriptor can select a filesystem or network target.
type Plugin struct {
	Schema      string       `json:"schema"`
	ID          string       `json:"id"`
	Name        string       `json:"name"`
	Version     string       `json:"version"`
	Kind        string       `json:"kind"`
	Language    string       `json:"language"`
	Entrypoint  string       `json:"entrypoint"`
	SDK         string       `json:"sdk_compatibility"`
	Permissions []string     `json:"permissions"`
	Required    []string     `json:"required_features"`
	Input       string       `json:"input_schema"`
	Output      string       `json:"output_schema"`
	Config      ConfigSchema `json:"config_schema"`
	Build       string       `json:"build_digest"`
}

type ConfigSchema struct {
	Type       string              `json:"type"`
	Properties map[string]Property `json:"properties"`
	Required   []string            `json:"required,omitempty"`
	Additional *bool               `json:"additionalProperties"`
}
type Property struct {
	Type      string `json:"type"`
	MaxLength *int   `json:"maxLength,omitempty"`
	Minimum   *int   `json:"minimum,omitempty"`
	Maximum   *int   `json:"maximum,omitempty"`
}

var (
	pluginID      = regexp.MustCompile(`^[a-z][a-z0-9_.-]{0,63}$`)
	pluginVersion = regexp.MustCompile(`^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$`)
	buildDigest   = regexp.MustCompile(`^sha256:[0-9a-f]{64}$`)
	badPlugin     = errors.New("invalid or unsupported plugin package")
)

func (s ConfigSchema) valid() bool {
	if s.Type != "object" || s.Additional == nil || *s.Additional || s.Properties == nil || len(s.Properties) > 16 {
		return false
	}
	seen := map[string]bool{}
	for _, k := range s.Required {
		if _, ok := s.Properties[k]; !ok || seen[k] {
			return false
		}
		seen[k] = true
	}
	for k, p := range s.Properties {
		if !pluginID.MatchString(k) || k == "hold" || k == "suspend" || k == "constructor" || k == "prototype" {
			return false
		}
		if p.Type != "integer" && (p.Minimum != nil || p.Maximum != nil) {
			return false
		}
		if p.Type != "string" && p.MaxLength != nil {
			return false
		}
		switch p.Type {
		case "string":
			if p.MaxLength != nil && (*p.MaxLength < 1 || *p.MaxLength > 256) {
				return false
			}
		case "integer":
			for _, limit := range []*int{p.Minimum, p.Maximum} {
				if limit != nil && (*limit < -2147483648 || *limit > 2147483647) {
					return false
				}
			}
			if p.Minimum != nil && p.Maximum != nil && *p.Minimum > *p.Maximum {
				return false
			}
		case "boolean":
		default:
			return false
		}
	}
	return true
}

func (s ConfigSchema) Validate(raw []byte) error {
	var cfg map[string]json.RawMessage
	if !s.valid() || len(raw) > 4096 || json.Unmarshal(raw, &cfg) != nil || cfg == nil {
		return badPlugin
	}
	for _, key := range s.Required {
		if cfg[key] == nil {
			return badPlugin
		}
	}
	for k, v := range cfg {
		p, ok := s.Properties[k]
		if !ok || string(v) == "null" {
			return badPlugin
		}
		switch p.Type {
		case "string":
			var x string
			if json.Unmarshal(v, &x) != nil || utf8.RuneCountInString(x) > 256 || p.MaxLength != nil && utf8.RuneCountInString(x) > *p.MaxLength {
				return badPlugin
			}
		case "integer":
			var x int
			if json.Unmarshal(v, &x) != nil || x < -2147483648 || x > 2147483647 || p.Minimum != nil && x < *p.Minimum || p.Maximum != nil && x > *p.Maximum {
				return badPlugin
			}
		case "boolean":
			var x bool
			if json.Unmarshal(v, &x) != nil {
				return badPlugin
			}
		}
	}
	return nil
}

// ParsePlugin normalizes field order and rejects extensions to the v1 contract.
func ParsePlugin(raw []byte) (Plugin, *pb.Manifest, error) {
	var p Plugin
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if len(raw) > 16384 || !utf8.Valid(raw) || d.Decode(&p) != nil || d.Decode(new(any)) != io.EOF ||
		p.Schema != "torveth.plugin/v1" || !pluginID.MatchString(p.ID) || !pluginVersion.MatchString(p.Version) ||
		!buildDigest.MatchString(p.Build) || strings.TrimSpace(p.Name) == "" || len(p.Name) > 128 ||
		strings.ContainsAny(p.Name, "<>&\u2028\u2029") || (p.Kind != "agent" && p.Kind != "tool") ||
		(p.Language != "go" && p.Language != "python") || p.Entrypoint != "triage" || p.SDK != "1" ||
		p.Permissions == nil || len(p.Permissions) != 0 || !slices.Equal(p.Required, []string{"structured-output"}) ||
		p.Input != "triage-v1.json#/$defs/input" || p.Output != "triage-v1.json#/$defs/output" || !p.Config.valid() {
		return Plugin{}, nil, badPlugin
	}
	// Encode through an object with sorted keys, mirroring the Python SDK.
	normalized, err := json.Marshal(p)
	if err != nil {
		return Plugin{}, nil, err
	}
	var obj map[string]any
	if err = json.Unmarshal(normalized, &obj); err != nil {
		return Plugin{}, nil, err
	}
	canonical, err := json.Marshal(obj)
	if err != nil {
		return Plugin{}, nil, err
	}
	ref := &pb.ComponentRef{Id: p.ID, Version: p.Version, Digest: fmt.Sprintf("sha256:%x", sha256.Sum256(canonical))}
	return p, &pb.Manifest{Component: ref, DescriptorJson: canonical}, nil
}

func Installed(framework string, raw []byte) (Agent, error) {
	if !strings.HasPrefix(framework, "sdk-") {
		return Resolve(framework)
	}
	p, m, err := ParsePlugin(raw)
	if err != nil || framework != "sdk-"+p.Language {
		return Agent{}, badPlugin
	}
	return Agent{ID: p.ID, Version: p.Version, Kind: p.Kind, Language: p.Language, Framework: framework, Required: p.Required, Manifest: m, SDK: p.SDK, SchemaDigest: fmt.Sprintf("sha256:%x", sha256.Sum256(schemaBytes))}, nil
}
