#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export GOBIN="$PWD/bin"
export PATH="$GOBIN:$PATH"
go install google.golang.org/protobuf/cmd/protoc-gen-go@v1.36.6
go install google.golang.org/grpc/cmd/protoc-gen-go-grpc@v1.5.1
proto=contracts/platform/runtime/v1/runtime.proto
python3 -m grpc_tools.protoc -Icontracts --go_out=. --go_opt=module=torveth \
    --go-grpc_out=. --go-grpc_opt=module=torveth "$proto"
# Generate flat Python modules to avoid shadowing Python's platform module.
mkdir -p gen/python
python3 -m grpc_tools.protoc -I"$(dirname "$proto")" \
    --python_out=gen/python --grpc_python_out=gen/python "$proto"
