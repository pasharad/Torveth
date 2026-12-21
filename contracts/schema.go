package contracts

import (
	_ "embed"
	"encoding/json"
	"github.com/santhosh-tekuri/jsonschema/v6"
	"sync"
)

//go:embed triage-v1.json
var schemaBytes []byte

var compiled = sync.OnceValue(func() map[string]*jsonschema.Schema {
	var doc any
	if err := json.Unmarshal(schemaBytes, &doc); err != nil {
		panic(err)
	}
	const base = "https://torveth.invalid/triage-v1.json"
	c := jsonschema.NewCompiler()
	if err := c.AddResource(base, doc); err != nil {
		panic(err)
	}
	schemas := map[string]*jsonschema.Schema{}
	for _, name := range []string{"input", "config", "output"} {
		schemas[name] = c.MustCompile(base + "#/$defs/" + name)
	}
	return schemas
})

func Valid(name string, raw []byte) bool {
	var value any
	schema := compiled()[name]
	return schema != nil && json.Unmarshal(raw, &value) == nil && schema.Validate(value) == nil
}
