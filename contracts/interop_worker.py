"""Loopback triage worker for the Go interoperability suite."""

import argparse
import asyncio
import hashlib
import json
import os
import sqlite3
import sys
import time
import uuid
from pathlib import Path

import grpc
from google.protobuf import text_format
from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / ("torveth_wire" if __package__ else "gen/python")))
sys.path.insert(0, str(ROOT))
import runtime_pb2 as pb
import runtime_pb2_grpc as rpc

FEATURES = ("structured-output", "cancellation", "event-replay", "langgraph")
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
        self.saved = 0
        self.done = asyncio.Event()
        self.changed = asyncio.Event()
        self.task = None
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
        self.changed.set()
        self.result.last_sequence = sequence

    def finish(self, state, kind):
        self.emit(kind)
        self.result.state = state
        self.result.ended_at.seconds = START + self.result.last_sequence
        self.done.set()


class Journal:
    """Single-owner fixture journal. Commit each state with its new events."""

    def __init__(self, path):
        self.db = sqlite3.connect(path, timeout=0)
        self.db.executescript("""
            PRAGMA locking_mode=EXCLUSIVE;
            PRAGMA synchronous=FULL;
            PRAGMA foreign_keys=ON;
            BEGIN EXCLUSIVE;
            CREATE TABLE IF NOT EXISTS segments (
                workspace TEXT NOT NULL, id TEXT NOT NULL, key TEXT NOT NULL,
                fingerprint BLOB NOT NULL, held INTEGER NOT NULL, result BLOB NOT NULL,
                PRIMARY KEY(workspace, id), UNIQUE(workspace, key)
            );
            CREATE TABLE IF NOT EXISTS events (
                workspace TEXT NOT NULL, id TEXT NOT NULL, seq INTEGER NOT NULL,
                item BLOB NOT NULL, PRIMARY KEY(workspace, id, seq),
                FOREIGN KEY(workspace, id) REFERENCES segments(workspace, id)
            );
            COMMIT;
        """)

    def save(self, segment, *, admission=None):
        result = segment.result
        identity = (result.execution.workspace_id, result.execution.execution_id)
        with self.db:
            if admission is not None:
                key, held = admission
                self.db.execute(
                    "INSERT INTO segments VALUES (?, ?, ?, ?, ?, ?)",
                    (
                        *identity,
                        key,
                        segment.fingerprint,
                        held,
                        result.SerializeToString(),
                    ),
                )
            else:
                self.db.execute(
                    "UPDATE segments SET result=? WHERE workspace=? AND id=?",
                    (result.SerializeToString(), *identity),
                )
            self.db.executemany(
                "INSERT INTO events VALUES (?, ?, ?, ?)",
                [
                    (*identity, item.event.sequence, item.SerializeToString())
                    for item in segment.events[segment.saved :]
                ],
            )
        segment.saved = len(segment.events)

    def restore(self):
        rows = self.db.execute(
            "SELECT workspace, id, key, fingerprint, held, result FROM segments"
        ).fetchall()
        for workspace, identity, key, fingerprint, held, raw in rows:
            ref = pb.ExecutionRef(workspace_id=workspace, execution_id=identity)
            segment = Segment(ref, fingerprint)
            segment.result = pb.Execution.FromString(raw)
            segment.events = []
            for seq, blob in self.db.execute(
                "SELECT seq, item FROM events WHERE workspace=? AND id=? ORDER BY seq",
                (workspace, identity),
            ):
                item = pb.StreamItem.FromString(blob)
                if (
                    seq != len(segment.events) + 1
                    or item.event.sequence != seq
                    or item.event.execution != ref
                ):
                    raise ValueError("invalid event history")
                segment.events.append(item)
            segment.saved = len(segment.events)
            if (
                segment.result.execution != ref
                or not segment.saved
                or segment.result.last_sequence != segment.saved
            ):
                raise ValueError("invalid execution history")
            if segment.result.state not in (
                pb.STATE_RUNNING,
                pb.STATE_CANCEL_REQUESTED,
            ):
                segment.done.set()
            elif not held:
                # There is no evidence that an interrupted effect is safe to repeat.
                segment.result.error.code = "OUTCOME_UNKNOWN"
                segment.finish(pb.STATE_OUTCOME_UNKNOWN, "OUTCOME_UNKNOWN")
                self.save(segment)
            yield (workspace, identity), (workspace, key), segment


class Triage(rpc.RuntimeWorkerServicer):
    plugin = None
    features = FEATURES

    def __init__(self, example, journal, crash_at):
        self.example = example
        descriptor = (ROOT / "manifests/langgraph.json").read_bytes()
        metadata = parse(descriptor)
        schema = (ROOT / "triage-v1.json").read_bytes()
        self.schemas = {
            key: Draft202012Validator(value)
            for key, value in parse(schema)["$defs"].items()
        }
        if metadata["schema_digest"] != "sha256:" + hashlib.sha256(schema).hexdigest():
            raise ValueError("schema digest mismatch")
        if (
            metadata["schema"] != "torveth.agent/v1"
            or metadata["framework"] != "langgraph"
            or metadata["language"] != "python"
            or metadata["id"] != example.component_ref.id
            or metadata["version"] != example.component_ref.version
            or metadata["required_features"] != ["structured-output", "langgraph"]
        ):
            raise ValueError("invalid LangGraph fixture manifest")
        self.manifest = pb.Manifest(
            component=example.component_ref, descriptor_json=descriptor
        )
        self.manifest.component.digest = (
            "sha256:" + hashlib.sha256(descriptor).hexdigest()
        )
        self.journal = journal
        self.crash_at = crash_at
        self.by_id = {}
        self.by_key = {}
        for identity, key, segment in journal.restore():
            self.by_id[identity] = self.by_key[key] = segment

    def commit(self, segment, phase, admission=None):
        try:
            self.journal.save(segment, admission=admission)
        except sqlite3.Error:
            # Never serve an in-memory transition that failed to commit.
            os._exit(1)
        if self.crash_at == phase:
            os._exit(75)  # Test-only lost acknowledgement, before the RPC returns.

    async def GetManifest(self, request, context):
        if request != self.manifest.component:
            await context.abort(grpc.StatusCode.NOT_FOUND, "unknown component")
        return self.manifest

    async def ValidateConfig(self, request, context):
        await self.GetManifest(request.component, context)
        try:
            if self.valid_config(parse(request.config.json)):
                return pb.ConfigValidation()
        except (ValueError, RecursionError):
            pass
        return pb.ConfigValidation(
            errors=[
                pb.FieldError(path="config", message="invalid triage configuration")
            ]
        )

    async def Health(self, request, context):
        return pb.HealthResponse(ready=True)  # Serving starts after journal recovery.

    async def Capabilities(self, request, context):
        return pb.CapabilitiesResponse(
            versions=[self.example.protocol_version],
            languages=["python"],
            features=self.features,
        )

    def valid_config(self, config):
        return self.schemas["config"].is_valid(config)

    def validate(self, request):
        # All authority, component and budget fields stay pinned to the demo.
        expected = pb.ExecuteRequest()
        expected.CopyFrom(self.example)
        if request.component_ref == self.manifest.component:
            expected.component_ref.CopyFrom(self.manifest.component)
            if request.execution.workspace_id != self.example.execution.workspace_id:
                expected.execution.workspace_id = str(
                    uuid.UUID(request.execution.workspace_id)
                )
                expected.project_id = str(uuid.UUID(request.project_id))
        expected.execution.execution_id = request.execution.execution_id
        expected.run_id = request.run_id
        expected.node_run_id = request.node_run_id
        expected.attempt_id = request.attempt_id
        expected.traceparent = request.traceparent
        expected.idempotency_key = request.idempotency_key
        expected.required_features.extend(request.required_features)
        expected.input.CopyFrom(request.input)
        expected.config.CopyFrom(request.config)
        if expected != request or not all(
            (
                request.execution.execution_id,
                request.run_id,
                request.node_run_id,
                request.attempt_id,
                request.idempotency_key,
            )
        ):
            raise ValueError
        data = parse(request.input.json)
        config = parse(request.config.json)
        if (
            not self.schemas["input"].is_valid(data)
            or not self.valid_config(config)
            or request.limits.deadline.ToNanoseconds() <= time.time_ns()
        ):
            raise ValueError
        if (
            self.plugin is None
            and config != {}
            and not (
                isinstance(config, dict)
                and len(config) == 1
                and config.get("hold") is True
            )
        ):
            raise ValueError
        if not isinstance(data, dict) or set(data) != {"expected", "actual", "verdict"}:
            raise ValueError
        if (
            type(data["expected"]) is not int
            or data["expected"] != 200
            or type(data["actual"]) is not int
            or not (data["actual"] == 200 or 400 <= data["actual"] <= 599)
            or data["verdict"] != ("PASS" if data["actual"] == 200 else "FAIL")
        ):
            raise ValueError
        return data, config

    async def Execute(self, request, context):
        if request.protocol_version != self.example.protocol_version or not set(
            request.required_features
        ).issubset(self.features):
            await context.abort(
                grpc.StatusCode.FAILED_PRECONDITION, "unsupported protocol or feature"
            )
        try:
            data, config = self.validate(request)
        except (ValueError, RecursionError):
            await context.abort(
                grpc.StatusCode.INVALID_ARGUMENT, "invalid demo request"
            )

        # One event loop owns admission. No await between lookup and insertion.
        ref = request.execution
        held = bool(config)
        key = (ref.workspace_id, request.idempotency_key)
        identity = (ref.workspace_id, ref.execution_id)
        semantic = pb.ExecuteRequest()
        semantic.CopyFrom(request)
        semantic.ClearField("attempt_id")
        semantic.ClearField("traceparent")
        semantic.ClearField("required_features")  # Already negotiated.
        semantic.input.json = json.dumps(data, sort_keys=True).encode()
        semantic.config.json = json.dumps(config, sort_keys=True).encode()
        fingerprint = hashlib.sha256(
            semantic.SerializeToString(deterministic=True)
        ).digest()
        prior = self.by_key.get(key)
        if prior and prior.fingerprint == fingerprint:
            return prior.result
        if prior or identity in self.by_id:
            await context.abort(grpc.StatusCode.ALREADY_EXISTS, "execution conflict")
        segment = Segment(ref, fingerprint)
        self.commit(segment, "admission", (request.idempotency_key, held))
        self.by_key[key] = self.by_id[identity] = segment
        if self.plugin is not None:
            segment.task = asyncio.create_task(
                self.execute_plugin(segment, request, config, data)
            )

            # Cancellation may arrive before the first coroutine instruction.
            def settled(task):
                if task.cancelled() and not segment.done.is_set():
                    segment.finish(pb.STATE_CANCELLED, "CANCELLED")
                    self.commit(segment, "cancellation")

            segment.task.add_done_callback(settled)
            await asyncio.shield(segment.task)
            return segment.result
        if not held:
            try:
                import langgraph_triage

                output = langgraph_triage.invoke(data)
                encoded = json.dumps(output, separators=(",", ":")).encode()
                if (
                    not self.schemas["output"].is_valid(output)
                    or len(encoded) > request.limits.max_output_bytes
                ):
                    raise ValueError("output exceeds fixture budget")
            except Exception:  # noqa: BLE001 - isolate all adapter failures at the RPC boundary
                # Keep framework exceptions and raw inputs out of RPC responses.
                segment.result.error.code = "INTERNAL"
                segment.finish(pb.STATE_FAILED, "FAILED")
            else:
                segment.result.output.json = encoded
                segment.result.usage["model_calls"] = 1
                segment.finish(pb.STATE_SUCCEEDED, "COMPLETED")
            self.commit(segment, "completion")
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
            if segment.result.state == pb.STATE_CANCEL_REQUESTED:
                return segment.result
            segment.emit("CANCEL_REQUESTED")
            if segment.task is not None:
                segment.result.state = pb.STATE_CANCEL_REQUESTED
                self.commit(segment, "cancellation")
                segment.task.cancel()
                return segment.result
            segment.finish(pb.STATE_CANCELLED, "CANCELLED")
            self.commit(segment, "cancellation")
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
            segment.changed.clear()
            await segment.changed.wait()


class PluginWorker(Triage):
    features = ("structured-output", "cancellation", "event-replay", "sdk-python")

    def __init__(self, example, journal, manifest, component):
        import torveth_sdk as sdk

        super().__init__(example, journal, None)
        raw = sdk.descriptor(manifest)
        self.plugin = manifest
        self.component = component
        ref = pb.ComponentRef(
            id=manifest["id"],
            version=manifest["version"],
            digest="sha256:" + hashlib.sha256(raw).hexdigest(),
        )
        self.manifest = pb.Manifest(component=ref, descriptor_json=raw)
        self.example.component_ref.CopyFrom(ref)

    def valid_config(self, config):
        import torveth_sdk as sdk

        sdk.validate_config(self.plugin, config)
        return True

    async def execute_plugin(self, segment, request, config, data):
        import torveth_sdk as sdk

        def progress(percent):
            if (
                type(percent) is not int
                or not 0 <= percent <= 100
                or len(segment.events) >= 101
                or segment.result.state != pb.STATE_RUNNING
            ):
                raise ValueError("invalid progress")
            segment.emit("PROGRESS")
            segment.events[-1].event.payload.json = json.dumps(
                {"percent": percent}
            ).encode()
            self.commit(segment, "progress")

        invocation = sdk.Invocation(
            config,
            progress,
            request.execution.workspace_id,
            request.project_id,
            request.run_id,
            request.node_run_id,
            request.execution.execution_id,
            request.attempt_id,
            request.model_profile_ref,
        )
        try:
            async with asyncio.timeout(
                min(30, request.limits.deadline.seconds - time.time())
            ):
                output = await sdk.invoke(self.plugin, self.component, invocation, data)
            encoded = json.dumps(
                output, ensure_ascii=False, separators=(",", ":")
            ).encode()
            if len(encoded) > request.limits.max_output_bytes:
                raise ValueError("output exceeds budget")
        except asyncio.CancelledError:
            segment.finish(pb.STATE_CANCELLED, "CANCELLED")
        except Exception:  # noqa: BLE001 - redact third-party errors at the boundary
            segment.result.error.code = "INTERNAL"
            segment.finish(pb.STATE_FAILED, "FAILED")
        else:
            segment.result.output.json = encoded
            segment.finish(pb.STATE_SUCCEEDED, "COMPLETED")
        self.commit(segment, "completion")


async def serve_plugin(manifest, component, journal, port):
    example = text_format.Parse(
        (ROOT / "testdata/execute.textproto").read_text(), pb.ExecuteRequest()
    )
    server = grpc.aio.server(
        options=[("grpc.so_reuseport", 0), ("grpc.max_receive_message_length", 8192)]
    )
    worker = PluginWorker(example, Journal(journal), manifest, component)
    rpc.add_RuntimeWorkerServicer_to_server(worker, server)
    bound = server.add_insecure_port(f"127.0.0.1:{port}")
    await server.start()
    print(bound, flush=True)
    await server.wait_for_termination()


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--database", default=":memory:")
    parser.add_argument(
        "--crash-at", choices=("admission", "completion", "cancellation")
    )
    args = parser.parse_args()
    raw = (ROOT / "testdata/execute.textproto").read_text()
    example = text_format.Parse(raw, pb.ExecuteRequest())
    server = grpc.aio.server(
        options=[
            ("grpc.so_reuseport", 0),
            ("grpc.max_receive_message_length", example.limits.max_output_bytes),
        ]
    )
    worker = Triage(example, Journal(args.database), args.crash_at)
    rpc.add_RuntimeWorkerServicer_to_server(worker, server)
    port = server.add_insecure_port(f"127.0.0.1:{args.port}")
    await server.start()
    print(port, flush=True)
    await server.wait_for_termination()


if __name__ == "__main__":
    asyncio.run(main())
