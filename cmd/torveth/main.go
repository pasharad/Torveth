package main

import (
	"encoding/json"
	"fmt"
	"os"

	"torveth/internal/graph"
)

func main() {
	var err error
	switch {
	case len(os.Args) == 3 && os.Args[1] == "plan":
		err = plan(os.Args[2])
	case len(os.Args) > 2 && os.Args[1] == "fixture":
		err = fixtureCommand(os.Args[2:])
	default:
		fmt.Fprintln(os.Stderr, "usage: torveth plan WORKFLOW.json | fixture {worker|runtime-worker|start|run|runtime-run|status|approval|approve|reject|cancel|result}")
		os.Exit(2)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "torveth:", err)
		os.Exit(1)
	}
}

func plan(path string) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	p, err := graph.Compile(f)
	if err != nil {
		return err
	}
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	return enc.Encode(p)
}
