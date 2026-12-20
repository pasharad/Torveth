package contracts

import _ "embed"

// DemoExecute pins the local fixture's component, policy, target and limits.
//
//go:embed testdata/execute.textproto
var DemoExecute string
