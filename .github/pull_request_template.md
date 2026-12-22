<!--
Thanks for contributing to Torveth. Work lands as milestones: this branch
should be milestone/<name> branched from the latest main (or from the
milestone it depends on). Please read CONTRIBUTING.md.
-->

## Scope

<!-- What this pull request changes, and why. Link the issue it addresses. -->

## Verification

<!-- List the checks you ran and their results. Be specific: a skipped live
suite is not a pass. -->

- [ ] `go vet ./...` and `go test ./...`
- [ ] Integration suite, if Go/runtime/API changed: `go test -race -tags 'interop integration' ./...` against a disposable database
- [ ] Python SDK tests, if the SDK/worker changed
- [ ] Frontend `npm test` and `npm run build`, if Studio changed
- [ ] Playwright `npm run test:e2e`, if browser behavior changed (note any live specs you ran vs skipped)
- [ ] OpenAPI contract validated and docs updated, if the API changed

## Compatibility

<!-- Call out anything affecting plan hashes, workflow replay, migrations,
published-version semantics, or the OpenAPI contract. Write "none" if there
is nothing. -->

## Notes for the reviewer

<!-- Anything that needs a closer look, known limitations left behind, or
follow-up work. Merging is left to the maintainer. -->
