// Command runner connects outbound to an operator-configured execution gateway.
package main

import (
	"context"
	"flag"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"
	"torveth/internal/runner"
)

func main() {
	credential := flag.String("credential", "", "private enrollment JSON file")
	ca := flag.String("ca", "", "gateway CA certificate PEM file")
	gateway := flag.String("gateway", "https://127.0.0.1:8443", "gateway HTTPS origin")
	python := flag.String("python", "bin/interop/bin/python", "trusted Python interpreter for installed checks")
	flag.Parse()
	stat, err := os.Stat(*credential)
	if err != nil || !stat.Mode().IsRegular() || stat.Mode().Perm()&0077 != 0 || stat.Size() > 16384 {
		log.Fatal("expected private credential file (chmod 600)")
	}
	raw, err := os.ReadFile(*credential)
	if err != nil {
		log.Fatal("cannot read credential")
	}
	cert, err := os.ReadFile(*ca)
	if err != nil {
		log.Fatal("cannot read CA")
	}
	client, err := runner.New(raw, *gateway, cert)
	if err != nil {
		log.Fatal(err)
	}
	client.Python = *python
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	for ctx.Err() == nil {
		delay := 500 * time.Millisecond
		if err := client.Poll(ctx); err != nil && ctx.Err() == nil {
			log.Print(err)
			delay = 3 * time.Second
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(delay):
		}
	}
}
