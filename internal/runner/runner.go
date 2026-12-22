// Package runner executes bounded checks against an operator-pinned endpoint.
// It owns no listener, workspace bearer token or database connection.
package runner

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/netip"
	"net/url"
	"slices"
	"strings"
	"time"
)

type Credential struct {
	Token, Mode, Target, Endpoint string
	Adapters                      []string
}
type Runner struct {
	credential Credential
	gateway    string
	transport  *http.Client
	Python     string
}
type assignment struct {
	ID, Lease, Adapter string
	Expires            time.Time `json:"expires_at"`
}
type receipt struct {
	Screenshot    []byte `json:",omitempty"`
	ID, Lease     string
	Actual        int
	Digest, Error string
}

func New(credential []byte, gateway string, ca []byte) (*Runner, error) {
	var c Credential
	if json.Unmarshal(credential, &c) != nil || len(c.Token) != 43 || c.Mode != "local" || c.Target == "" {
		return nil, errors.New("invalid runner credential")
	}
	u, err := url.Parse(c.Endpoint)
	if err != nil || u.User != nil || u.RawQuery != "" || u.Fragment != "" || u.Path == "" {
		return nil, errors.New("invalid runner endpoint")
	}
	ip, err := netip.ParseAddr(u.Hostname())
	if err != nil || !ip.Is4() || !(ip.IsLoopback() || ip.IsPrivate()) || (u.Scheme != "https" && !(ip.IsLoopback() && u.Scheme == "http")) {
		return nil, errors.New("expected authorized private target")
	}
	g, err := url.Parse(gateway)
	if err != nil || g.Scheme != "https" || g.User != nil || g.Host == "" || g.RawQuery != "" || g.Fragment != "" || g.Path != "" {
		return nil, errors.New("expected gateway HTTPS origin")
	}
	pool := x509.NewCertPool()
	if !pool.AppendCertsFromPEM(ca) {
		return nil, errors.New("gateway CA required")
	}
	client := &http.Client{Timeout: 4 * time.Second, Transport: &http.Transport{TLSClientConfig: &tls.Config{RootCAs: pool, MinVersion: tls.VersionTLS13}}, CheckRedirect: noRedirect}
	return &Runner{credential: c, gateway: gateway, transport: client}, nil
}

func noRedirect(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }

func (r *Runner) post(ctx context.Context, action string, body, out any) error {
	data, err := json.Marshal(body)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, "POST", r.gateway+"/runner/"+action, bytes.NewReader(data))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+r.credential.Token)
	resp, err := r.transport.Do(req)
	if err != nil {
		return errors.New("runner gateway unavailable")
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return fmt.Errorf("gateway rejected %s: HTTP %d", action, resp.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(resp.Body, 8192)).Decode(out)
}

// Poll claims at most one job. Retrying an acknowledgement never reissues the check.
func (r *Runner) Poll(ctx context.Context) error {
	binding := fmt.Sprintf("%x", sha256.Sum256([]byte(r.credential.Mode+"\n"+r.credential.Endpoint)))
	var job assignment
	if err := r.post(ctx, "claim", map[string]string{"binding": binding}, &job); err != nil {
		return err
	}
	if job.ID == "" {
		return nil
	}
	if job.Lease == "" || !slices.Contains(r.credential.Adapters, job.Adapter) || !job.Expires.After(time.Now()) {
		return errors.New("unexpected or expired job")
	}
	work, cancel := context.WithDeadline(ctx, job.Expires)
	defer cancel()
	done := make(chan struct{})
	go func() {
		defer close(done)
		tick := time.NewTicker(time.Second)
		defer tick.Stop()
		for {
			select {
			case <-work.Done():
				return
			case <-tick.C:
				var ack struct{ Active bool }
				if r.post(work, "heartbeat", receipt{ID: job.ID, Lease: job.Lease}, &ack) != nil || !ack.Active {
					cancel()
					return
				}
			}
		}
	}()
	result := r.execute(work, job.Adapter)
	cancel()
	<-done
	result.ID, result.Lease = job.ID, job.Lease
	var ack struct{ State string }
	if err := r.post(ctx, "complete", result, &ack); err != nil {
		return r.post(ctx, "complete", result, &ack)
	}
	return nil
}

func (r *Runner) execute(ctx context.Context, adapter string) receipt {
	if adapter != "http" && adapter != "pytest" && adapter != "playwright" {
		return receipt{Error: "adapter"}
	}
	c := &http.Client{Transport: &http.Transport{DisableKeepAlives: true, DisableCompression: true, MaxResponseHeaderBytes: 32768}, Timeout: 10 * time.Second, CheckRedirect: noRedirect}
	req, err := http.NewRequestWithContext(ctx, "GET", r.credential.Endpoint, nil)
	if err != nil {
		return receipt{Error: "transport"}
	}
	resp, err := c.Do(req)
	if err != nil {
		if errors.Is(err, context.DeadlineExceeded) {
			return receipt{Error: "timeout"}
		}
		return receipt{Error: "transport"}
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(io.LimitReader(resp.Body, (1<<20)+1))
	if err != nil || len(data) > 1<<20 || (resp.StatusCode != 200 && (resp.StatusCode < 400 || resp.StatusCode > 599)) || strings.TrimSpace(resp.Header.Get("Content-Encoding")) != "" {
		return receipt{Error: "unsupported_response"}
	}
	if adapter == "pytest" && r.pytest(ctx, resp.StatusCode) != nil {
		return receipt{Error: "adapter"}
	}
	result := receipt{Actual: resp.StatusCode, Digest: fmt.Sprintf("sha256:%x", sha256.Sum256(data))}
	if adapter == "playwright" {
		result.Screenshot, err = r.render(ctx, data, resp.StatusCode)
		if err != nil {
			return receipt{Error: "adapter"}
		}
	}
	return result
}
