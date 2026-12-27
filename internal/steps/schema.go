package steps

import (
	"bytes"
	"embed"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"sync"
	"unicode/utf8"

	"github.com/santhosh-tekuri/jsonschema/v6"
)

//go:embed schemas/*.json
var schemaFiles embed.FS

var (
	schemasOnce sync.Once
	schemas     map[string]*jsonschema.Schema
	rawSchemas  map[string]json.RawMessage
	schemaErr   error
)

func load() {
	schemas = map[string]*jsonschema.Schema{}
	rawSchemas = map[string]json.RawMessage{}
	entries, err := schemaFiles.ReadDir("schemas")
	if err != nil {
		schemaErr = err
		return
	}
	c := jsonschema.NewCompiler()
	for _, e := range entries {
		raw, err := schemaFiles.ReadFile("schemas/" + e.Name())
		if err != nil {
			schemaErr = err
			return
		}
		name := strings.TrimSuffix(e.Name(), ".json")
		doc, err := jsonschema.UnmarshalJSON(bytes.NewReader(raw))
		if err != nil {
			schemaErr = fmt.Errorf("schema %s: %w", name, err)
			return
		}
		base := "https://torveth.invalid/steps/" + e.Name()
		if err := c.AddResource(base, doc); err != nil {
			schemaErr = err
			return
		}
		schemas[name] = c.MustCompile(base)
		var compact bytes.Buffer
		if err := json.Compact(&compact, raw); err == nil {
			rawSchemas[name] = compact.Bytes()
		}
	}
}

// SchemaError is a failed output-schema validation.
type SchemaError struct {
	Schema  string
	Message string
}

func (e *SchemaError) Error() string {
	return fmt.Sprintf("output does not match %s: %s", e.Schema, e.Message)
}

// SchemaNames lists the embedded schema versions, sorted.
func SchemaNames() []string {
	schemasOnce.Do(load)
	names := make([]string, 0, len(schemas))
	for n := range schemas {
		names = append(names, n)
	}
	sort.Strings(names)
	return names
}

// SchemaRaw returns the compact JSON Schema document for a schema name.
func SchemaRaw(name string) (json.RawMessage, bool) {
	schemasOnce.Do(load)
	raw, ok := rawSchemas[name]
	return raw, ok
}

// Known reports whether a schema name is published by this build.
func Known(name string) bool {
	schemasOnce.Do(load)
	_, ok := schemas[name]
	return ok
}

// Validate checks raw JSON against a named schema. Invalid JSON or a schema
// mismatch returns a *SchemaError with a concise, bounded message.
func Validate(name string, raw []byte) error {
	schemasOnce.Do(load)
	if schemaErr != nil {
		return fmt.Errorf("load output schemas: %w", schemaErr)
	}
	schema, ok := schemas[name]
	if !ok {
		return &SchemaError{Schema: name, Message: "unknown output schema"}
	}
	return validateWith(schema, name, raw)
}

// MaxCustomSchemaBytes bounds an admin-supplied output JSON Schema.
const MaxCustomSchemaBytes = 16384

// ValidSchema reports whether raw is a JSON Schema object that compiles.
func ValidSchema(raw []byte) error {
	if len(raw) == 0 || len(raw) > MaxCustomSchemaBytes {
		return fmt.Errorf("schema must be a JSON object of at most %d bytes", MaxCustomSchemaBytes)
	}
	var obj map[string]any
	if err := json.Unmarshal(raw, &obj); err != nil || obj == nil {
		return fmt.Errorf("schema must be a JSON object")
	}
	if _, err := compileCustom(raw); err != nil {
		return fmt.Errorf("schema is not a valid JSON Schema")
	}
	return nil
}

func compileCustom(raw []byte) (*jsonschema.Schema, error) {
	doc, err := jsonschema.UnmarshalJSON(bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	c := jsonschema.NewCompiler()
	const base = "https://torveth.invalid/custom/output.json"
	if err := c.AddResource(base, doc); err != nil {
		return nil, err
	}
	return c.Compile(base)
}

// ValidateRaw checks raw JSON against an admin-supplied JSON Schema.
func ValidateRaw(schemaRaw, raw []byte) error {
	if err := ValidSchema(schemaRaw); err != nil {
		return &SchemaError{Schema: "custom", Message: err.Error()}
	}
	schema, err := compileCustom(schemaRaw)
	if err != nil {
		return &SchemaError{Schema: "custom", Message: "invalid output schema"}
	}
	return validateWith(schema, "custom", raw)
}

func validateWith(schema *jsonschema.Schema, name string, raw []byte) error {
	if len(raw) == 0 || len(raw) > 262144 {
		return &SchemaError{Schema: name, Message: "output must be a JSON value of at most 262144 bytes"}
	}
	value, err := jsonschema.UnmarshalJSON(bytes.NewReader(raw))
	if err != nil {
		return &SchemaError{Schema: name, Message: "invalid JSON"}
	}
	if err := schema.Validate(value); err != nil {
		msg := err.Error()
		if i := strings.IndexByte(msg, '\n'); i >= 0 {
			msg = msg[:i]
		}
		msg = strings.TrimSpace(msg)
		if r := []rune(msg); len(r) > 300 {
			msg = string(r[:300])
		}
		if !utf8.ValidString(msg) {
			msg = "validation failed"
		}
		return &SchemaError{Schema: name, Message: msg}
	}
	return nil
}
