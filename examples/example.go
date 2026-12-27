package examples

import _ "embed"

//go:embed api-qa.json
var APIQA string

//go:embed conditional.json
var Conditional string

//go:embed api-qa-branches.json
var APIBranches string
