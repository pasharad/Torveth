// Command control operates the local Torveth application database and API.
package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"go.temporal.io/sdk/client"
	"go.temporal.io/sdk/worker"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"regexp"
	"syscall"
	"time"
	pb "torveth/gen/platform/runtime/v1"
	"torveth/internal/control"
	"torveth/internal/fixture"
)

func main() {
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	if err := run(ctx, os.Args[1:]); err != nil {
		slog.Error("control stopped", "error", err)
		os.Exit(1)
	}
}

func run(ctx context.Context, args []string) error {
	usage := errors.New("usage: control migrate | provision NAME | serve | worker | enroll WORKSPACE NAME TARGET MODE ENDPOINT | gateway CERT KEY")
	if len(args) == 0 {
		return usage
	}
	store, err := control.Open(ctx, os.Getenv("TORVETH_DATABASE_URL"))
	if err != nil {
		return err
	}
	defer store.Close()
	switch args[0] {
	case "gateway":
		if len(args) != 3 {
			return usage
		}
		address := os.Getenv("TORVETH_GATEWAY_ADDR")
		if address == "" {
			address = "127.0.0.1:8443"
		}
		s := http.Server{Addr: address, Handler: store.RunnerHandler(), TLSConfig: &tls.Config{MinVersion: tls.VersionTLS13}, ReadTimeout: 10 * time.Second, WriteTimeout: 10 * time.Second, IdleTimeout: time.Minute}
		done := make(chan error, 1)
		go func() { done <- s.ListenAndServeTLS(args[1], args[2]) }()
		select {
		case err := <-done:
			return err
		case <-ctx.Done():
			return s.Close()
		}
	case "enroll":
		if len(args) != 6 {
			return usage
		}
		credential, err := store.Enroll(ctx, args[1], args[2], args[3], args[4], args[5])
		if err != nil {
			return err
		}
		return json.NewEncoder(os.Stdout).Encode(credential)
	case "migrate":
		return store.Migrate(ctx)
	case "provision":
		if len(args) != 2 {
			return usage
		}
		id, token, err := store.Provision(ctx, args[1])
		if err != nil {
			return err
		}
		return json.NewEncoder(os.Stdout).Encode(map[string]string{"id": id, "token": token})
	case "serve", "worker":
	default:
		return usage
	}
	c, err := client.DialContext(ctx, client.Options{HostPort: "127.0.0.1:7233"})
	if err != nil {
		return err
	}
	defer c.Close()
	if args[0] == "worker" {
		d := control.Dispatcher{Store: store, Clients: map[string]pb.RuntimeWorkerClient{}}
		for name, env := range map[string]string{"eino": "TORVETH_EINO_PORT", "langgraph": "TORVETH_LANGGRAPH_PORT"} {
			port := os.Getenv(env)
			if port == "" {
				continue
			}
			conn, err := fixture.DialRuntime(port)
			if err != nil {
				return err
			}
			defer conn.Close()
			d.Clients[name] = pb.NewRuntimeWorkerClient(conn)
		}
		// Only operators select worker destinations. Imports cannot supply ports.
		if routes := os.Getenv("TORVETH_PLUGIN_PORTS"); routes != "" {
			var ports map[string]string
			if json.Unmarshal([]byte(routes), &ports) != nil {
				return errors.New("expected TORVETH_PLUGIN_PORTS JSON digest-to-port string map")
			}
			pattern := regexp.MustCompile(`^sha256:[0-9a-f]{64}$`)
			for digest, port := range ports {
				if !pattern.MatchString(digest) {
					return errors.New("invalid plugin digest")
				}
				conn, err := fixture.DialRuntime(port)
				if err != nil {
					return err
				}
				defer conn.Close()
				d.Clients[digest] = pb.NewRuntimeWorkerClient(conn)
			}
		}
		if len(d.Clients) == 0 {
			return errors.New("configure at least one runtime port")
		}
		w := worker.New(c, fixture.ControlQueue, worker.Options{})
		d.Register(w)
		if err = w.Start(); err != nil {
			return err
		}
		defer w.Stop()
		<-ctx.Done()
		return nil
	}
	api := control.API{Store: store, Temporal: c}
	server := http.Server{Addr: "127.0.0.1:8080", Handler: api.Handler(), ReadTimeout: 10 * time.Second, WriteTimeout: 15 * time.Second, IdleTimeout: time.Minute}
	go api.Monitor(ctx)
	done := make(chan error, 1)
	go func() { done <- server.ListenAndServe() }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		return server.Shutdown(shutdown)
	}
}
