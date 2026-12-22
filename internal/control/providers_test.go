package control

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestValidBaseURL(t *testing.T) {
	valid := []string{
		"https://ai.snapp.tech/anthropic",
		"https://api.anthropic.com",
		"https://gateway.example.com/v1",
		"http://127.0.0.1:11434",
		"http://localhost:8080/v1",
	}
	for _, raw := range valid {
		if !validBaseURL(raw) {
			t.Errorf("rejected valid %q", raw)
		}
	}
	invalid := []string{
		"",
		"http://192.168.1.10:8080/v1", // http only for loopback
		"http://gateway.example.com",
		"https://user:pass@example.com",
		"https://example.com/v1?key=1",
		"https://example.com/v1#frag",
		"https://169.254.169.254/latest",
		"https://metadata.google.internal/computeMetadata/",
		"ftp://example.com",
		"https://example.com/a/../b",
		"https://example.com/a//b",
	}
	for _, raw := range invalid {
		if validBaseURL(raw) {
			t.Errorf("accepted invalid %q", raw)
		}
	}
}

func TestCallModelAnthropic(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/anthropic/v1/messages" {
			t.Errorf("path = %s", r.URL.Path)
		}
		if r.Header.Get("x-api-key") != "test-secret" {
			t.Errorf("api key header = %q", r.Header.Get("x-api-key"))
		}
		if r.Header.Get("anthropic-version") == "" {
			t.Error("missing anthropic-version")
		}
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		if body["model"] != "aion/auto" || body["max_tokens"] != float64(512) {
			t.Errorf("body = %v", body)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"content":[{"type":"text","text":"remote summary"}],"usage":{"input_tokens":11,"output_tokens":7}}`))
	}))
	defer srv.Close()
	text, inTok, outTok, err := callModel(context.Background(), "anthropic", srv.URL+"/anthropic", "aion/auto", "test-secret", "api-key", "sys", "prompt")
	if err != nil {
		t.Fatal(err)
	}
	if text != "remote summary" || inTok != 11 || outTok != 7 {
		t.Fatalf("got %q %d %d", text, inTok, outTok)
	}
}

func TestCallModelOpenAIAndRejection(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/chat/completions" {
			t.Errorf("path = %s", r.URL.Path)
		}
		if r.Header.Get("Authorization") != "Bearer test-secret" {
			t.Errorf("authorization = %q", r.Header.Get("Authorization"))
		}
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"openai summary"}}],"usage":{"prompt_tokens":5,"completion_tokens":3}}`))
	}))
	defer srv.Close()
	text, inTok, outTok, err := callModel(context.Background(), "openai", srv.URL, "zai/glm-5.3", "test-secret", "bearer", "", "prompt")
	if err != nil {
		t.Fatal(err)
	}
	if text != "openai summary" || inTok != 5 || outTok != 3 {
		t.Fatalf("got %q %d %d", text, inTok, outTok)
	}

	bad := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":{"message":"invalid key"}}`))
	}))
	defer bad.Close()
	_, _, _, err = callModel(context.Background(), "openai", bad.URL, "m", "x", "api-key", "", "p")
	if !errors.Is(err, errProviderRejected) {
		t.Fatalf("401 error = %v, want errProviderRejected", err)
	}
}
