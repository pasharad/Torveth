package sdk

import (
	"context"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestLocal(t *testing.T) {
	m := Describe("qa.tool", "Example", "1.0.0", "tool", []byte("build"), map[string]Property{"title": {Type: "string"}}, "title")
	tool := ToolFunc(func(ctx context.Context, i Invocation, c Check) (Result, error) {
		return Result{Summary: i.Config["title"].(string)}, i.Progress(100)
	})
	check := Check{200, 200, "PASS"}
	_, err := Invoke(t.Context(), m, tool, Invocation{}, check)
	require.Error(t, err)
	i := Invocation{Config: map[string]any{"title": "done"}}
	out, err := Invoke(t.Context(), m, tool, i, check)
	require.NoError(t, err)
	require.Equal(t, "done", out.Summary)
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	_, err = Invoke(ctx, m, tool, i, check)
	require.ErrorIs(t, err, context.Canceled)
	m.Permissions = []string{"network"}
	_, err = Package(m)
	require.Error(t, err)
}
