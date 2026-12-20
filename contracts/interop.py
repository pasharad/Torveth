"""Python client for the Go interop test's short-lived loopback server."""

import json
import sys
from pathlib import Path

import grpc
from google.protobuf import text_format

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "gen/python"))
import runtime_pb2 as pb
from runtime_pb2_grpc import RuntimeWorkerStub


def fixture(name, message):
    return text_format.Parse((ROOT / "testdata" / name).read_text(), message)


def expect_error(method, request, code):
    try:
        method(request, timeout=5)
    except grpc.RpcError as error:
        assert error.code() == code, error
    else:
        raise AssertionError(f"expected {code}")


def events(client, ref, after=0):
    request = pb.StreamRequest(execution=ref, after_sequence=after)
    return client.StreamEvents(request, timeout=5)


def check(client):
    request = fixture("execute.textproto", pb.ExecuteRequest())
    expected = fixture("result.textproto", pb.Execution())
    caps = client.Capabilities(pb.CapabilitiesRequest(), timeout=5)
    assert request.protocol_version in caps.versions
    assert {"cancellation", "event-replay", "structured-output"} <= set(caps.features)
    request.required_features.append("unsupported")
    expect_error(client.Execute, request, grpc.StatusCode.FAILED_PRECONDITION)
    request.ClearField("required_features")
    request.protocol_version.major = 2
    expect_error(client.Execute, request, grpc.StatusCode.FAILED_PRECONDITION)
    request.protocol_version.major = 1
    expect_error(client.GetExecution, request.execution, grpc.StatusCode.NOT_FOUND)
    assert client.Execute(request, timeout=5) == expected
    request.attempt_id = "retry"
    request.input.json = json.dumps(json.loads(request.input.json), sort_keys=True).encode()
    assert client.Execute(request, timeout=5) == expected
    request.input.json = request.input.json.replace(b"503", b"502")
    expect_error(client.Execute, request, grpc.StatusCode.ALREADY_EXISTS)
    assert client.GetExecution(request.execution, timeout=5) == expected
    history = [item.event for item in events(client, request.execution)]
    assert [(e.sequence, e.type) for e in history] == [(1, "STARTED"), (2, "COMPLETED")]
    assert all(e.execution == request.execution for e in history)
    assert [item.event for item in events(client, request.execution, 1)] == history[1:]

    request.idempotency_key += "/held"
    request.required_features.append("cancellation")
    request.config.json = b'{"hold":true}'
    expect_error(client.Execute, request, grpc.StatusCode.ALREADY_EXISTS)
    request.execution.execution_id = "held"
    ref = request.execution
    running = client.Execute(request, timeout=5)
    assert running.state == pb.STATE_RUNNING
    stream = events(client, ref)
    assert next(stream).event.type == "STARTED"
    stream.cancel()
    assert client.GetExecution(ref, timeout=5) == running
    foreign = pb.ExecutionRef(workspace_id="other", execution_id=ref.execution_id)
    expect_error(client.Cancel, foreign, grpc.StatusCode.NOT_FOUND)
    stream = events(client, ref)
    assert next(stream).event.sequence == 1
    cancelled = client.Cancel(ref, timeout=5)
    assert cancelled.state == pb.STATE_CANCELLED and cancelled.last_sequence == 3
    assert client.Cancel(ref, timeout=5) == cancelled
    assert client.Execute(request, timeout=5) == cancelled
    tail = [item.event for item in stream]
    assert [(e.sequence, e.type) for e in tail] == [(2, "CANCEL_REQUESTED"), (3, "CANCELLED")]
    assert [item.event for item in events(client, ref, 1)] == tail


if __name__ == "__main__":
    with grpc.insecure_channel(sys.argv[1]) as channel:
        check(RuntimeWorkerStub(channel))
