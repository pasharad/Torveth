// Command eino-fixture serves the offline triage adapter on an ephemeral loopback port.
package main

import (
	"context"
	"fmt"
	"log"
	"net"

	"torveth/internal/runtime"
)

func main() {
	server, err := runtime.NewTriageServer(context.Background())
	if err != nil {
		log.Fatal(err)
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(listener.Addr())
	if err := server.Serve(listener); err != nil {
		log.Fatal(err)
	}
}
