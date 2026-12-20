package runtime

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestEinoTriage(t *testing.T) {
	invoke, err := newEinoModel(t.Context())
	require.NoError(t, err)
	result, err := invoke(t.Context(), []byte(`{"expected":200,"actual":502,"verdict":"FAIL"}`))
	require.NoError(t, err)
	require.JSONEq(t, `{"summary":"Expected HTTP 200, received 502."}`, string(result))
	_, err = invoke(t.Context(), []byte(`{`))
	require.Error(t, err)
}
