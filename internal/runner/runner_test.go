package runner

import (
	"github.com/stretchr/testify/require"
	"net/http"
	"net/http/httptest"
	"os/exec"
	"testing"
)

func TestBoundedCheck(t *testing.T) {
	for _, code := range []int{200, 503, 302} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			if req.Method != "GET" || req.URL.Path != "/health" || req.Header.Get("Authorization") != "" {
				t.Error("unexpected operation")
			}
			w.Header().Set("Location", "/elsewhere")
			w.WriteHeader(code)
		}))
		r := Runner{credential: Credential{Endpoint: server.URL + "/health"}}
		got := r.execute(t.Context(), "http")
		server.Close()
		if code == 302 {
			require.Equal(t, "unsupported_response", got.Error)
		} else {
			require.Equal(t, code, got.Actual)
			require.NotEmpty(t, got.Digest)
		}
	}
}

func TestPytest(t *testing.T) {
	python, err := exec.LookPath("python3")
	if err != nil || exec.Command(python, "-IB", "-c", "import pytest").Run() != nil {
		t.Skip("install requirements-runner.txt")
	}
	r := Runner{Python: python}
	for _, code := range []int{200, 503} {
		require.NoError(t, r.pytest(t.Context(), code))
	}
}
