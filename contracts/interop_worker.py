"""Loopback triage worker for the Go interoperability suite."""

import asyncio
import json
import sys
from pathlib import Path

import grpc
from google.protobuf import text_format

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "gen/python"))
import runtime_pb2 as pb
import runtime_pb2_grpc as rpc

FEATURES = ("structured-output", "cancellation", "event-replay")
START = 1893455900  # Synthetic clock shared with result.textproto.


def unique_object(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("duplicate field")
    return obj


def parse(raw):
    return json.loads(raw.decode("utf-8"), object_pairs_hook=unique_object)


class Segment:
    def __init__(self, ref, fingerprint):
        self.fingerprint = fingerprint
        self.result = pb.Execution(execution=ref, state=pb.STATE_RUNNING)
        self.result.started_at.seconds = START
        self.events = []
        self.done = asyncio.Event()
        self.emit("STARTED")

    def emit(self, kind):
        sequence = len(self.events) + 1
        event = pb.Event(
            execution=self.result.execution,
            event_id=f"{self.result.execution.execution_id}:{sequence}",
            sequence=sequence,
            type=kind,
            payload_schema_version="1",
        )
        event.occurred_at.seconds = START + sequence
        self.events.append(pb.StreamItem(event=event))
        self.result.last_sequence = sequence

    def finish(self, state, kind):
        self.emit(kind)
        self.result.state = state
        self.result.ended_at.seconds = START + self.result.last_sequence
        self.done.set()


class Triage(rpc.RuntimeWorkerServicer):
    def __init__(self, example):
        self.example = example
        self.by_id = {}
        self.by_key = {}

    async def Capabilities(self, request, context):
        return pb.CapabilitiesResponse(
            versions=[self.example.protocol_version],
            languages=["python"],
            features=FEATURES,
        )

    def validate(self, request):
        # All authority, component and budget fields stay pinned to the demo.
        expected = pb.ExecuteRequest()
        expected.CopyFrom(self.example)
        expected.execution.execution_id = request.execution.execution_id
        expected.attempt_id = request.attempt_id
        expected.traceparent = request.traceparent
        expected.idempotency_key = request.idempotency_key
        expected.required_features.extend(request.required_features)
        expected.input.CopyFrom(request.input)
        expected.config.CopyFrom(request.config)
        if expected != request or not all(
            (
                request.execution.execution_id,
                request.attempt_id,
                request.idempotency_key,
            )
        ):
            raise ValueError
        data = parse(request.input.json)
        config = parse(request.config.json)
        if config != {} and not (
            isinstance(config, dict) and len(config) == 1 and config.get("hold") is True
        ):
            raise ValueError
        if not isinstance(data, dict) or set(data) != {"expected", "actual", "verdict"}:
            raise ValueError
        if (
            type(data["expected"]) is not int
            or data["expected"] != 200
            or type(data["actual"]) is not int
            or not 400 <= data["actual"] <= 599
            or data["verdict"] != "FAIL"
        ):
            raise ValueError
        return data["actual"], bool(config)

    async def Execute(self, request, context):
        if request.protocol_version != self.example.protocol_version or not set(
            request.required_features
        ).issubset(FEATURES):
            await context.abort(
                grpc.StatusCode.FAILED_PRECONDITION, "unsupported protocol or feature"
            )
        try:
            actual, held = self.validate(request)
        except (ValueError, RecursionError):
            await context.abort(
                grpc.StatusCode.INVALID_ARGUMENT, "invalid demo request"
            )

        # One event loop owns admission. No await between lookup and insertion.
        ref = request.execution
        key = (ref.workspace_id, request.idempotency_key)
        identity = (ref.workspace_id, ref.execution_id)
        fingerprint = (ref.execution_id, actual, held)
        prior = self.by_key.get(key)
        if prior and prior.fingerprint == fingerprint:
            return prior.result
        if prior or identity in self.by_id:
            await context.abort(grpc.StatusCode.ALREADY_EXISTS, "execution conflict")
        segment = Segment(ref, fingerprint)
        self.by_key[key] = self.by_id[identity] = segment
        if not held:
            summary = f"Expected HTTP 200, received {actual}."
            segment.result.output.json = json.dumps(
                {"summary": summary}, separators=(",", ":")
            ).encode()
            segment.result.usage["model_calls"] = 1
            segment.finish(pb.STATE_SUCCEEDED, "COMPLETED")
        return segment.result

    async def lookup(self, ref, context):
        segment = self.by_id.get((ref.workspace_id, ref.execution_id))
        if segment is None:
            await context.abort(grpc.StatusCode.NOT_FOUND, "execution not found")
        return segment

    async def GetExecution(self, request, context):
        return (await self.lookup(request, context)).result

    async def Cancel(self, request, context):
        segment = await self.lookup(request, context)
        if not segment.done.is_set():
            segment.emit("CANCEL_REQUESTED")
            segment.finish(pb.STATE_CANCELLED, "CANCELLED")
        return segment.result

    async def StreamEvents(self, request, context):
        segment = await self.lookup(request.execution, context)
        cursor = request.after_sequence
        while True:
            while cursor < len(segment.events):
                yield segment.events[cursor]
                cursor += 1
            if segment.done.is_set():
                return
            await segment.done.wait()


async def main():
    raw = (ROOT / "testdata/execute.textproto").read_text()
    example = text_format.Parse(raw, pb.ExecuteRequest())
    server = grpc.aio.server(
        options=[("grpc.max_receive_message_length", example.limits.max_output_bytes)]
    )
    rpc.add_RuntimeWorkerServicer_to_server(Triage(example), server)
    port = server.add_insecure_port("127.0.0.1:0")
    await server.start()
    print(port, flush=True)
    await server.wait_for_termination()


if __name__ == "__main__":
    asyncio.run(main())
