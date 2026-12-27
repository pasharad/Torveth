package control

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

func TestValidBaseURL(t *testing.T) {
	public := []string{
		"https://ai.snapp.tech/anthropic",
		"https://api.anthropic.com",
		"https://gateway.example.com/v1",
	}
	for _, raw := range public {
		if !validBaseURL(raw, false) || !validBaseURL(raw, true) {
			t.Errorf("rejected valid %q", raw)
		}
	}
	// Non-public destinations need the operator opt-in.
	localOnly := []string{
		"http://127.0.0.1:11434",
		"http://localhost:8080/v1",
		"https://127.0.0.1:8443/v1",
		"http://192.168.1.10:8080/v1",
		"https://10.0.0.5/v1",
	}
	for _, raw := range localOnly {
		if validBaseURL(raw, false) {
			t.Errorf("accepted %q without local-provider opt-in", raw)
		}
		if !validBaseURL(raw, true) {
			t.Errorf("rejected %q with local-provider opt-in", raw)
		}
	}
	invalid := []string{
		"",
		"https://user:pass@example.com",
		"https://example.com/v1?key=1",
		"https://example.com/v1#frag",
		"https://169.254.169.254/latest",
		"https://metadata.google.internal/computeMetadata/",
		"http://metadata.google.internal/",
		"ftp://example.com",
		"https://example.com/a/../b",
		"https://example.com/a//b",
		"https://0.0.0.0/v1",
	}
	for _, raw := range invalid {
		if validBaseURL(raw, false) || validBaseURL(raw, true) {
			t.Errorf("accepted invalid %q", raw)
		}
	}
	// Plain http to a public name is refused without the opt-in; with the
	// opt-in the dial guard decides based on the resolved addresses.
	if validBaseURL("http://gateway.example.com", true) != true || validBaseURL("http://gateway.example.com", false) {
		t.Error("http public name gating wrong")
	}
}

func TestCallModelAnthropic(t *testing.T) {
	t.Setenv("TORVETH_ALLOW_LOCAL_PROVIDERS", "1")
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
	t.Setenv("TORVETH_ALLOW_LOCAL_PROVIDERS", "1")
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
	if !errors.Is(err, errProviderAuth) {
		t.Fatalf("401 error = %v, want errProviderAuth", err)
	}
}

func TestProviderSSRFGuardBlocksLoopback(t *testing.T) {
	t.Setenv("TORVETH_ALLOW_LOCAL_PROVIDERS", "")
	t.Setenv("TORVETH_PROVIDER_ALLOWED_HOSTS", "")
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		hits.Add(1)
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"should not happen"}}]}`))
	}))
	defer srv.Close()
	_, _, _, err := callModel(context.Background(), "openai", srv.URL, "m", "x", "api-key", "", "p")
	if !errors.Is(err, errProviderBlocked) {
		t.Fatalf("loopback error = %v, want errProviderBlocked", err)
	}
	if hits.Load() != 0 {
		t.Fatalf("guarded provider received %d request(s)", hits.Load())
	}
}

func TestProviderHostAllowlistParsing(t *testing.T) {
	t.Setenv("TORVETH_PROVIDER_ALLOWED_HOSTS", " Aion.Snapp.Tech. , 10.21.232.4 ,, [::1] ")
	got := allowedProviderHosts()
	for _, want := range []string{"aion.snapp.tech", "10.21.232.4", "::1"} {
		if !got[want] {
			t.Errorf("allowlist missing %q: %v", want, got)
		}
	}
	if len(got) != 3 {
		t.Errorf("allowlist = %v, want 3 entries", got)
	}
	if !hostAllowed("AION.SNAPP.TECH.", got) {
		t.Error("host matching should be case-insensitive and ignore a trailing dot")
	}
	if hostAllowed("other.snapp.tech", got) {
		t.Error("allowlist must match exact hosts only")
	}
	t.Setenv("TORVETH_PROVIDER_ALLOWED_HOSTS", "")
	if len(allowedProviderHosts()) != 0 {
		t.Error("empty setting should yield an empty allowlist")
	}
}

func TestValidBaseURLAllowlist(t *testing.T) {
	allow := map[string]bool{"10.21.232.4": true, "metadata.google.internal": true}
	if validBaseURLFor("https://10.21.232.4/v1", false, nil) {
		t.Error("accepted private literal without opt-in or allowlist")
	}
	if !validBaseURLFor("https://10.21.232.4/v1", false, allow) {
		t.Error("rejected https private literal on the allowlist")
	}
	if validBaseURLFor("http://10.21.232.4/v1", false, allow) {
		t.Error("allowlisted hosts must still use https without the broad opt-in")
	}
	if validBaseURLFor("https://10.21.232.5/v1", false, allow) {
		t.Error("accepted private literal not on the allowlist")
	}
	// Metadata targets stay blocked even when named in the allowlist.
	for _, raw := range []string{"https://169.254.169.254/latest", "https://metadata.google.internal/computeMetadata/"} {
		if validBaseURLFor(raw, true, allow) {
			t.Errorf("accepted metadata target %q", raw)
		}
	}
}

func TestProviderSSRFGuardAllowsListedHost(t *testing.T) {
	t.Setenv("TORVETH_ALLOW_LOCAL_PROVIDERS", "")
	t.Setenv("TORVETH_PROVIDER_ALLOWED_HOSTS", "127.0.0.1")
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		hits.Add(1)
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"allowed"}}]}`))
	}))
	defer srv.Close()
	text, _, _, err := callModel(context.Background(), "openai", srv.URL, "m", "x", "api-key", "", "p")
	if err != nil {
		t.Fatalf("allowlisted loopback failed: %v", err)
	}
	if text != "allowed" || hits.Load() != 1 {
		t.Fatalf("got %q after %d hit(s)", text, hits.Load())
	}
}

func TestProviderSSRFGuardAllowlistIsExact(t *testing.T) {
	t.Setenv("TORVETH_ALLOW_LOCAL_PROVIDERS", "")
	t.Setenv("TORVETH_PROVIDER_ALLOWED_HOSTS", "gateway.example.com")
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		hits.Add(1)
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"should not happen"}}]}`))
	}))
	defer srv.Close()
	_, _, _, err := callModel(context.Background(), "openai", srv.URL, "m", "x", "api-key", "", "p")
	if !errors.Is(err, errProviderBlocked) {
		t.Fatalf("loopback error = %v, want errProviderBlocked", err)
	}
	if hits.Load() != 0 {
		t.Fatalf("guarded provider received %d request(s)", hits.Load())
	}
}

func TestProviderSSRFGuardAllowlistNeverUnblocksMetadata(t *testing.T) {
	t.Setenv("TORVETH_PROVIDER_ALLOWED_HOSTS", "169.254.169.254,metadata.google.internal")
	guard := &guardedTransport{allowedHosts: allowedProviderHosts()}
	for _, addr := range []string{"169.254.169.254:443", "metadata.google.internal:443"} {
		if _, err := guard.DialContext(context.Background(), "tcp", addr); !errors.Is(err, errProviderBlocked) {
			t.Errorf("dial %s error = %v, want errProviderBlocked", addr, err)
		}
	}
}

func TestCallModelRateLimitRetry(t *testing.T) {
	t.Setenv("TORVETH_ALLOW_LOCAL_PROVIDERS", "1")
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if calls.Add(1) < 3 {
			w.Header().Set("Retry-After", "0")
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`{"error":{"message":"slow down"}}`))
			return
		}
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"after retry"}}]}`))
	}))
	defer srv.Close()
	text, _, _, err := callModel(context.Background(), "openai", srv.URL, "m", "x", "api-key", "", "p")
	if err != nil {
		t.Fatal(err)
	}
	if text != "after retry" || calls.Load() != 3 {
		t.Fatalf("got %q after %d calls", text, calls.Load())
	}

	always := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Retry-After", "0")
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer always.Close()
	_, _, _, err = callModel(context.Background(), "openai", always.URL, "m", "x", "api-key", "", "p")
	if !errors.Is(err, errProviderRateLimited) {
		t.Fatalf("persistent 429 error = %v, want errProviderRateLimited", err)
	}
}

func TestListModels(t *testing.T) {
	t.Setenv("TORVETH_ALLOW_LOCAL_PROVIDERS", "1")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/models" {
			t.Errorf("path = %s", r.URL.Path)
		}
		_, _ = w.Write([]byte(`{"data":[{"id":"zai/glm-5.3"},{"id":"aion/auto"},{"id":"zai/glm-5.3"}]}`))
	}))
	defer srv.Close()
	models, err := listModels(context.Background(), "openai", srv.URL, "x", "bearer")
	if err != nil {
		t.Fatal(err)
	}
	if len(models) != 2 || models[0] != "aion/auto" || models[1] != "zai/glm-5.3" {
		t.Fatalf("models = %v", models)
	}
}
