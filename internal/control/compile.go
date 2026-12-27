package control

import (
	"encoding/json"
	"torveth/internal/graph"
)

func compile(raw json.RawMessage) (graph.Plan, error) {
	return compileWithCatalog(raw, graph.BuiltinComponents())
}

func validate(q *request) (any, error) {
	var raw json.RawMessage
	if q.decode(&raw) != nil {
		return nil, invalid
	}
	return compileWorkspace(q, raw)
}
