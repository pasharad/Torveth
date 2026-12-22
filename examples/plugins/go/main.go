// A standalone Go component. Build with go build ./examples/plugins/go.
package main

import (
	"context"
	_ "embed"
	"flag"
	"fmt"
	"log"
	"net"
	"os"
	"torveth/sdk/go"
)

//go:embed main.go
var source []byte

func summarize(ctx context.Context, in sdk.Invocation, c sdk.Check) (sdk.Result, error) {
	if err := in.Progress(50); err != nil {
		return sdk.Result{}, err
	}
	return sdk.Result{Summary: fmt.Sprintf("%s: %s (HTTP %d)", in.Config["prefix"], c.Verdict, c.Actual)}, ctx.Err()
}

func main() {
	port := flag.Uint("port", 0, "loopback port; 0 chooses an available port")
	journal := flag.String("database", "", "journal path; omit to export JSON")
	flag.Parse()
	max := 64
	m := sdk.Describe("qa.go-summary", "Go summary", "1.0.0", "agent", source, map[string]sdk.Property{"prefix": {Type: "string", MaxLength: &max}}, "prefix")
	if *journal == "" {
		raw, err := sdk.Package(m)
		if err != nil {
			log.Fatal(err)
		}
		fmt.Println(string(raw))
		return
	}
	l, err := net.Listen("tcp4", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		log.Fatal(err)
	}
	fmt.Fprintln(os.Stdout, l.Addr().(*net.TCPAddr).Port)
	if err = sdk.Serve(context.Background(), l, *journal, m, sdk.AgentFunc(summarize)); err != nil {
		log.Fatal(err)
	}
}
