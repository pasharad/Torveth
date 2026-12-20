package fixture

import (
	"context"
	"crypto/sha256"
	"fmt"
	"net/http"
	"net/http/httptest"

	"go.temporal.io/sdk/temporal"
)

// CheckV1 dispatches only to an in-process handler. Retries have no external effect.
func CheckV1(ctx context.Context, test TestCase) (Evidence, error) {
	if test != plan("healthy") && test != plan("unavailable") {
		return Evidence{}, temporal.NewNonRetryableApplicationError("outside fixture scope", "InvalidTarget", nil)
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		if test.Target == "fixture/v1/unavailable" {
			http.Error(w, "unavailable", http.StatusServiceUnavailable)
			return
		}
		fmt.Fprintln(w, "healthy")
	})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequestWithContext(ctx, test.Method, test.Path, nil))
	verdict := "FAIL"
	if rec.Code == test.Expected {
		verdict = "PASS"
	}
	return Evidence{rec.Code, verdict, fmt.Sprintf("sha256:%x", sha256.Sum256(rec.Body.Bytes()))}, nil
}
