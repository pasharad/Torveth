package control

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"time"
)

// Remote model providers are owner-configured HTTP endpoints (Anthropic- or
// OpenAI-compatible). The control plane calls them server-side with the
// profile's credential; secret values never reach workflow definitions, the
// UI, or Temporal history. Owners are trusted operators, but endpoints are
// still constrained: HTTPS everywhere except loopback HTTP, no userinfo,
// query, or fragment, and cloud metadata addresses are refused outright.

var providerKinds = map[string]bool{"offline": true, "anthropic": true, "openai": true}

// errProviderRejected marks 4xx/ malformed-response failures that retrying
// the same activity cannot fix; transport and 5xx failures stay retryable.
var errProviderRejected = errors.New("model provider rejected the request")

func validBaseURL(raw string) bool {
	if len(raw) < 1 || len(raw) > 512 {
		return false
	}
	u, err := url.Parse(raw)
	if err != nil || u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || u.RawPath != "" {
		return false
	}
	host := u.Hostname()
	if host == "" {
		return false
	}
	switch strings.ToLower(host) {
	case "metadata.google.internal", "metadata":
		return false
	}
	if ip, err := netip.ParseAddr(host); err == nil {
		if ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() {
			return false // covers 169.254.169.254 and other metadata targets
		}
		if u.Scheme == "http" && !ip.IsLoopback() {
			return false
		}
	} else if u.Scheme == "http" && !strings.EqualFold(host, "localhost") {
		return false
	}
	if u.Scheme != "https" && u.Scheme != "http" {
		return false
	}
	p := u.Path
	return !strings.Contains(p, "..") && !strings.Contains(p, "//")
}

func providerPath(base, suffix string) string {
	base = strings.TrimSuffix(base, "/")
	if strings.HasSuffix(base, "/v1") {
		return base + suffix
	}
	return base + "/v1" + suffix
}

// callModel performs one bounded chat completion against an Anthropic- or
// OpenAI-compatible endpoint and returns the text plus provider-reported
// token usage (zero when the provider does not report any).
func callModel(ctx context.Context, kind, baseURL, model, secret, credKind, system, prompt string) (string, int, int, error) {
	var endpoint string
	var payload map[string]any
	switch kind {
	case "anthropic":
		endpoint = providerPath(baseURL, "/messages")
		payload = map[string]any{
			"model":      model,
			"max_tokens": 512,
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
		payload = map[string]any{"model": model, "max_tokens": 512, "messages": msgs}
	default:
		return "", 0, 0, errors.New("unsupported provider kind")
	}
	body, _ := json.Marshal(payload)
	reqCtx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return "", 0, 0, err
	}
	req.Header.Set("Content-Type", "application/json")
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
		return "", 0, 0, errors.New("unsupported credential kind")
	}
	if kind == "anthropic" {
		req.Header.Set("anthropic-version", "2023-06-01")
	}
	client := &http.Client{
		Timeout:         25 * time.Second,
		CheckRedirect:   func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		Transport:       &http.Transport{MaxIdleConns: 1},
	}
	res, err := client.Do(req)
	if err != nil {
		return "", 0, 0, fmt.Errorf("model provider unreachable: %w", err)
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil {
		return "", 0, 0, err
	}
	if res.StatusCode == http.StatusTooManyRequests || res.StatusCode >= 500 {
		return "", 0, 0, fmt.Errorf("model provider returned %d (retryable)", res.StatusCode)
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return "", 0, 0, fmt.Errorf("%w: %d %s", errProviderRejected, res.StatusCode, providerError(raw))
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
	"knowledge-retriever":  "You retrieve cited knowledge for QA workflows. Answer only from the cited excerpts provided.",
	"test-planner":         "You are a QA test planner. Given the target API operation, propose a concise test plan a human will review at an approval gate.",
	"api-test-generator":   "You generate API test cases for QA. Describe concrete requests and expected status codes a runner can execute.",
	"failure-analysis":     "You analyze QA failures. Explain the likely cause from the recorded expected and actual results; do not invent logs you were not given.",
	"report-agent":         "You write QA reports. Summarize the test verdict, evidence, and analysis faithfully and concisely.",
}
