package control

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Remote model providers are owner-configured HTTP endpoints (Anthropic- or
// OpenAI-compatible). The control plane calls them server-side with the
// profile's credential; secret values never reach workflow definitions, the
// UI, or Temporal history. Owners are trusted operators, but endpoints are
// still constrained at creation time (validBaseURL) and again at dial time
// (guardedTransport): non-public addresses are refused unless the operator
// explicitly opted in with TORVETH_ALLOW_LOCAL_PROVIDERS=1 or listed the
// host in TORVETH_PROVIDER_ALLOWED_HOSTS, and cloud metadata targets are
// always refused.

var providerKinds = map[string]bool{"offline": true, "anthropic": true, "openai": true}

// errProviderRejected marks 4xx/malformed-response failures that retrying
// the same activity cannot fix; transport and 5xx failures stay retryable.
var errProviderRejected = errors.New("model provider rejected the request")

// errProviderAuth marks 401/403 responses: the credential is wrong or lacks
// permission for the model. Retrying with the same credential cannot help.
var errProviderAuth = errors.New("model provider authentication failed")

// errProviderRateLimited marks a 429 that persisted through all retries.
var errProviderRateLimited = errors.New("model provider rate limited")

// errProviderBlocked marks destinations refused by the dial-time SSRF guard.
var errProviderBlocked = errors.New("model provider address blocked")

func allowLocalProviders() bool { return os.Getenv("TORVETH_ALLOW_LOCAL_PROVIDERS") == "1" }

// allowedProviderHosts parses TORVETH_PROVIDER_ALLOWED_HOSTS: a
// comma-separated list of exact hostnames or IP literals that may resolve
// to loopback/private addresses without the broad local-provider opt-in.
// Metadata targets are still refused. An allowlisted host must still use
// https unless TORVETH_ALLOW_LOCAL_PROVIDERS=1.
func allowedProviderHosts() map[string]bool {
	out := map[string]bool{}
	for _, entry := range strings.Split(os.Getenv("TORVETH_PROVIDER_ALLOWED_HOSTS"), ",") {
		if h := normalizeHost(entry); h != "" {
			out[h] = true
		}
	}
	return out
}

func normalizeHost(host string) string {
	h := strings.ToLower(strings.TrimSpace(host))
	h = strings.TrimSuffix(h, ".")
	if h == "" {
		return ""
	}
	if ip, err := netip.ParseAddr(strings.Trim(h, "[]")); err == nil {
		return ip.Unmap().String()
	}
	return h
}

func hostAllowed(host string, allowed map[string]bool) bool {
	h := normalizeHost(host)
	return h != "" && allowed[h]
}

func isMetadataHost(host string) bool {
	switch strings.ToLower(host) {
	case "metadata.google.internal", "metadata":
		return true
	}
	if ip, err := netip.ParseAddr(host); err == nil {
		return ip == netip.MustParseAddr("169.254.169.254") || ip.IsLinkLocalUnicast()
	}
	return false
}

func validBaseURL(raw string, allowLocal bool) bool {
	return validBaseURLFor(raw, allowLocal, nil)
}

func validBaseURLFor(raw string, allowLocal bool, allowedHosts map[string]bool) bool {
	if len(raw) < 1 || len(raw) > 512 {
		return false
	}
	u, err := url.Parse(raw)
	if err != nil || u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || u.RawPath != "" {
		return false
	}
	if u.Scheme != "https" && u.Scheme != "http" {
		return false
	}
	host := u.Hostname()
	if host == "" || isMetadataHost(host) {
		return false
	}
	p := u.Path
	if strings.Contains(p, "..") || strings.Contains(p, "//") {
		return false
	}
	if ip, err := netip.ParseAddr(host); err == nil {
		if ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsUnspecified() {
			return false
		}
		if ip.IsLoopback() || ip.IsPrivate() {
			// Literal non-public addresses need the operator opt-in, or a
			// host allowlist entry (which still requires https). Plain http
			// is only ever allowed inside the broad opt-in.
			return allowLocal || (u.Scheme == "https" && hostAllowed(host, allowedHosts))
		}
		return u.Scheme == "https"
	}
	// DNS name: literal rules cannot decide, so dial-time validation is
	// authoritative. Plain http to a name is refused unless the operator
	// opted into local providers (e.g. a LAN Ollama).
	if u.Scheme == "http" && !allowLocal {
		return false
	}
	return true
}

func providerPath(base, suffix string) string {
	base = strings.TrimSuffix(base, "/")
	if strings.HasSuffix(base, "/v1") {
		return base + suffix
	}
	return base + "/v1" + suffix
}

// guardedTransport refuses to dial non-public addresses unless the operator
// opted in. DNS is resolved here and the validated IP is dialed directly,
// which closes the rebinding gap between validation-time and dial-time
// resolution. TLS still uses the original hostname (http.Transport derives
// ServerName from the request URL, not from the dialed address).
type guardedTransport struct {
	allowLocal   bool
	allowedHosts map[string]bool
}

func (g *guardedTransport) DialContext(ctx context.Context, network, addr string) (net.Conn, error) {
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		return nil, err
	}
	if isMetadataHost(host) {
		return nil, fmt.Errorf("%w: %s is a metadata target", errProviderBlocked, host)
	}
	var ips []netip.Addr
	if ip, err := netip.ParseAddr(host); err == nil {
		ips = []netip.Addr{ip}
	} else {
		addrs, err := net.DefaultResolver.LookupIPAddr(ctx, host)
		if err != nil {
			return nil, err
		}
		for _, a := range addrs {
			if ip, ok := netip.AddrFromSlice(a.IP); ok {
				ips = append(ips, ip.Unmap())
			}
		}
	}
	if len(ips) == 0 {
		return nil, fmt.Errorf("%w: %s resolved to no addresses", errProviderBlocked, host)
	}
	dialer := &net.Dialer{Timeout: 10 * time.Second, KeepAlive: 30 * time.Second}
	var lastErr error
	for _, ip := range ips {
		if ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsUnspecified() || isMetadataHost(ip.String()) {
			lastErr = fmt.Errorf("%w: %s resolves to a blocked address (%s)", errProviderBlocked, host, ip)
			continue
		}
		if !g.allowLocal && !hostAllowed(host, g.allowedHosts) && (ip.IsLoopback() || ip.IsPrivate()) {
			lastErr = fmt.Errorf("%w: %s resolves to a non-public address (%s); set TORVETH_ALLOW_LOCAL_PROVIDERS=1 or list the host in TORVETH_PROVIDER_ALLOWED_HOSTS for trusted endpoints", errProviderBlocked, host, ip)
			continue
		}
		conn, err := dialer.DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
		if err == nil {
			return conn, nil
		}
		lastErr = err
	}
	if lastErr == nil {
		lastErr = fmt.Errorf("%w: %s", errProviderBlocked, host)
	}
	return nil, lastErr
}

func providerClient() *http.Client {
	guard := &guardedTransport{allowLocal: allowLocalProviders(), allowedHosts: allowedProviderHosts()}
	return &http.Client{
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		Transport:     &http.Transport{Proxy: nil, MaxIdleConns: 1, DialContext: guard.DialContext},
	}
}

func applyAuth(req *http.Request, kind, credKind, secret string) error {
	switch credKind {
	case "bearer":
		req.Header.Set("Authorization", "Bearer "+secret)
	case "api-key":
		if kind == "anthropic" {
			req.Header.Set("x-api-key", secret)
		} else {
			req.Header.Set("Authorization", "Bearer "+secret)
		}
	default:
		return errors.New("unsupported credential kind")
	}
	if kind == "anthropic" {
		req.Header.Set("anthropic-version", "2023-06-01")
	}
	return nil
}

func retryAfterDelay(header string) time.Duration {
	if header == "" {
		return 300 * time.Millisecond
	}
	if secs, err := strconv.Atoi(strings.TrimSpace(header)); err == nil {
		return capDelay(time.Duration(secs) * time.Second)
	}
	if t, err := http.ParseTime(header); err == nil {
		return capDelay(time.Until(t))
	}
	return 300 * time.Millisecond
}

func capDelay(d time.Duration) time.Duration {
	if d < 100*time.Millisecond {
		return 100 * time.Millisecond
	}
	if d > 2*time.Second {
		return 2 * time.Second
	}
	return d
}

// doProvider performs one HTTP call against a provider endpoint with bounded
// 429 retries. The response body is returned for 2xx; failures are classified
// into the errProvider* sentinels (transport errors stay plain errors).
func doProvider(ctx context.Context, build func(attempt int) (*http.Request, error)) (int, []byte, error) {
	client := providerClient()
	var lastErr error
	for attempt := 0; attempt < 3; attempt++ {
		req, err := build(attempt)
		if err != nil {
			return 0, nil, err
		}
		reqCtx, cancel := context.WithTimeout(ctx, 25*time.Second)
		req = req.WithContext(reqCtx)
		res, err := client.Do(req)
		if err != nil {
			cancel()
			if errors.Is(err, errProviderBlocked) {
				return 0, nil, err
			}
			return 0, nil, fmt.Errorf("model provider unreachable: %w", err)
		}
		raw, rerr := io.ReadAll(io.LimitReader(res.Body, 1<<20))
		status := res.StatusCode
		retryAfter := res.Header.Get("Retry-After")
		res.Body.Close()
		cancel()
		if rerr != nil {
			return 0, nil, rerr
		}
		switch {
		case status == http.StatusTooManyRequests:
			lastErr = fmt.Errorf("%w: provider returned 429 %s", errProviderRateLimited, providerError(raw))
			if attempt < 2 {
				select {
				case <-ctx.Done():
					return 0, nil, ctx.Err()
				case <-time.After(retryAfterDelay(retryAfter)):
				}
				continue
			}
			return status, nil, lastErr
		case status == http.StatusUnauthorized || status == http.StatusForbidden:
			return status, nil, fmt.Errorf("%w: provider returned %d %s", errProviderAuth, status, providerError(raw))
		case status >= 500:
			return status, nil, fmt.Errorf("model provider returned %d (retryable): %s", status, providerError(raw))
		case status < 200 || status >= 300:
			return status, nil, fmt.Errorf("%w: provider returned %d %s", errProviderRejected, status, providerError(raw))
		default:
			return status, raw, nil
		}
	}
	return 0, nil, lastErr
}

// callModel performs one bounded chat completion against an Anthropic- or
// OpenAI-compatible endpoint and returns the text plus provider-reported
// token usage (zero when the provider does not report any).
func callModel(ctx context.Context, kind, baseURL, model, secret, credKind, system, prompt string) (string, int, int, error) {
	return callModelTokens(ctx, kind, baseURL, model, secret, credKind, system, prompt, 512)
}

func callModelTokens(ctx context.Context, kind, baseURL, model, secret, credKind, system, prompt string, maxTokens int) (string, int, int, error) {
	var endpoint string
	var payload map[string]any
	switch kind {
	case "anthropic":
		endpoint = providerPath(baseURL, "/messages")
		payload = map[string]any{
			"model":      model,
			"max_tokens": maxTokens,
			"messages":   []map[string]string{{"role": "user", "content": prompt}},
		}
		if system != "" {
			payload["system"] = system
		}
	case "openai":
		endpoint = providerPath(baseURL, "/chat/completions")
		msgs := []map[string]string{{"role": "user", "content": prompt}}
		if system != "" {
			msgs = append([]map[string]string{{"role": "system", "content": system}}, msgs...)
		}
		payload = map[string]any{"model": model, "max_tokens": maxTokens, "messages": msgs}
	default:
		return "", 0, 0, errors.New("unsupported provider kind")
	}
	body, _ := json.Marshal(payload)
	_, raw, err := doProvider(ctx, func(attempt int) (*http.Request, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
		if err != nil {
			return nil, err
		}
		req.Header.Set("Content-Type", "application/json")
		if err := applyAuth(req, kind, credKind, secret); err != nil {
			return nil, err
		}
		return req, nil
	})
	if err != nil {
		return "", 0, 0, err
	}
	if kind == "anthropic" {
		var out struct {
			Content []struct {
				Type string `json:"type"`
				Text string `json:"text"`
			} `json:"content"`
			Usage struct {
				InputTokens  int `json:"input_tokens"`
				OutputTokens int `json:"output_tokens"`
			} `json:"usage"`
		}
		if err := json.Unmarshal(raw, &out); err != nil {
			return "", 0, 0, fmt.Errorf("%w: invalid response", errProviderRejected)
		}
		var text strings.Builder
		for _, block := range out.Content {
			if block.Type == "text" {
				text.WriteString(block.Text)
			}
		}
		return text.String(), out.Usage.InputTokens, out.Usage.OutputTokens, nil
	}
	var out struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
		Usage struct {
			PromptTokens     int `json:"prompt_tokens"`
			CompletionTokens int `json:"completion_tokens"`
		} `json:"usage"`
	}
	if err := json.Unmarshal(raw, &out); err != nil || len(out.Choices) == 0 {
		return "", 0, 0, fmt.Errorf("%w: invalid response", errProviderRejected)
	}
	return out.Choices[0].Message.Content, out.Usage.PromptTokens, out.Usage.CompletionTokens, nil
}

// listModels returns up to 200 model IDs from the provider's models endpoint.
func listModels(ctx context.Context, kind, baseURL, secret, credKind string) ([]string, error) {
	if kind != "anthropic" && kind != "openai" {
		return nil, errors.New("unsupported provider kind")
	}
	endpoint := providerPath(baseURL, "/models")
	_, raw, err := doProvider(ctx, func(attempt int) (*http.Request, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
		if err != nil {
			return nil, err
		}
		if err := applyAuth(req, kind, credKind, secret); err != nil {
			return nil, err
		}
		return req, nil
	})
	if err != nil {
		return nil, err
	}
	var out struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("%w: invalid models response", errProviderRejected)
	}
	seen := map[string]bool{}
	models := []string{}
	for _, m := range out.Data {
		if m.ID == "" || seen[m.ID] {
			continue
		}
		seen[m.ID] = true
		models = append(models, m.ID)
		if len(models) >= 200 {
			break
		}
	}
	sort.Strings(models)
	return models, nil
}

// testProviderConnection performs a minimal 1-token completion and reports
// the round-trip latency. No completion text is returned or persisted.
func testProviderConnection(ctx context.Context, kind, baseURL, model, secret, credKind string) (int64, error) {
	start := time.Now()
	text, _, _, err := callModelTokens(ctx, kind, baseURL, model, secret, credKind, "", "ping", 1)
	if err != nil {
		return 0, err
	}
	_ = text
	return time.Since(start).Milliseconds(), nil
}

func providerError(raw []byte) string {
	var out struct {
		Error struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	if json.Unmarshal(raw, &out) == nil && out.Error.Message != "" {
		return truncateRunes(out.Error.Message, 200)
	}
	return truncateRunes(string(raw), 200)
}

var agentInstructions = map[string]string{
	"knowledge-retriever": "You retrieve cited knowledge for QA workflows. Answer only from the cited excerpts provided.",
	"test-planner":        "You are a QA test planner. Given the target API operation, propose a concise test plan a human will review at an approval gate.",
	"api-test-generator":  "You generate API test cases for QA. Describe concrete requests and expected status codes a runner can execute.",
	"failure-analysis":    "You analyze QA failures. Explain the likely cause from the recorded expected and actual results; do not invent logs you were not given.",
	"report-agent":        "You write QA reports. Summarize the test verdict, evidence, and analysis faithfully and concisely.",
}
