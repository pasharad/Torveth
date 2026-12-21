package control

import (
	"bytes"
	"encoding/json"
	"torveth/internal/graph"
)

func compile(raw json.RawMessage) (graph.Plan, error) {
	p, err := graph.Compile(bytes.NewReader(raw))
	if err != nil || len(p.Workflow.Nodes) > 128 {
		return graph.Plan{}, problem{400, "invalid graph or node limit exceeded"}
	}
	return p, nil
}

func validate(q *request) (any, error) {
	var raw json.RawMessage
	if q.decode(&raw) != nil {
		return nil, invalid
	}
	return compile(raw)
}
