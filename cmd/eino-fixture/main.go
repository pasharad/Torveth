// Command eino-fixture serves the offline triage adapter on an ephemeral loopback port.
package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"net"

	"torveth/internal/runtime"
)

func main() {
	path := flag.String("database", "", "exclusive bbolt journal")
	port := flag.Uint("port", 0, "loopback port")
	flag.Parse()
	w := runtime.New()
	if *path != "" {
		var err error
		w, err = runtime.OpenWorker(*path)
		if err != nil {
			log.Fatal(err)
		}
		defer w.Close()
	}
	server, err := runtime.NewWorkerServer(context.Background(), w)
	if err != nil {
		log.Fatal(err)
	}
	listener, err := net.Listen("tcp4", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(listener.Addr())
	if err := server.Serve(listener); err != nil {
		log.Fatal(err)
	}
}
