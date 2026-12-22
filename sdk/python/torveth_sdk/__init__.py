"""Torveth v1 offline authoring API. No Temporal dependency."""

import asyncio
import hashlib
import json
import re
from collections.abc import Callable
from dataclasses import dataclass
from typing import Protocol

from jsonschema import Draft202012Validator


@dataclass(frozen=True)
class ArtifactRef:
    id: str
    digest: str
    media_type: str
    size: int


@dataclass(frozen=True)
class Invocation:
    config: dict
    progress: Callable[[int], None]
    workspace_id: str = ""
    project_id: str = ""
    run_id: str = ""
    node_id: str = ""
    execution_id: str = ""
    attempt_id: str = ""
    model_profile: str = ""


class Agent(Protocol):
    async def run(self, invocation: Invocation, check: dict) -> dict: ...


class Tool(Protocol):
    async def call(self, invocation: Invocation, check: dict) -> dict: ...


def describe(
    plugin_id, name, version, kind, build: bytes, properties=None, required=()
):
    config = {
        "type": "object",
        "properties": properties or {},
        "additionalProperties": False,
    }
    if required:
        config["required"] = list(required)
    manifest = {
        "schema": "torveth.plugin/v1",
        "id": plugin_id,
        "name": name,
        "version": version,
        "language": "python",
        "kind": kind,
        "entrypoint": "triage",
        "sdk_compatibility": "1",
        "input_schema": "triage-v1.json#/$defs/input",
        "output_schema": "triage-v1.json#/$defs/output",
        "permissions": [],
        "required_features": ["structured-output"],
        "config_schema": config,
        "build_digest": "sha256:" + hashlib.sha256(build).hexdigest(),
    }
    _validate(manifest)
    return manifest


def _validate(m):
    pattern = r"[a-z][a-z0-9_.-]{0,63}"
    if (
        set(m)
        != {
            "schema",
            "id",
            "name",
            "version",
            "kind",
            "language",
            "entrypoint",
            "sdk_compatibility",
            "permissions",
            "required_features",
            "input_schema",
            "output_schema",
            "config_schema",
            "build_digest",
        }
        or m["schema"] != "torveth.plugin/v1"
        or m["entrypoint"] != "triage"
        or not re.fullmatch(r"sha256:[0-9a-f]{64}", m["build_digest"])
        or m["required_features"] != ["structured-output"]
        or m["input_schema"] != "triage-v1.json#/$defs/input"
        or m["output_schema"] != "triage-v1.json#/$defs/output"
        or m["kind"] not in ("agent", "tool")
        or not re.fullmatch(pattern, m["id"])
        or not re.fullmatch(
            r"(?:0|[1-9][0-9]{0,5})(?:\.(?:0|[1-9][0-9]{0,5})){2}", m["version"]
        )
        or m["permissions"] != []
        or m["language"] != "python"
        or m["sdk_compatibility"] != "1"
        or not m["name"].strip()
        or len(m["name"].encode()) > 128
        or re.search("[<>&\u2028\u2029]", m["name"])
    ):
        raise ValueError("unsupported plugin")
    schema = m["config_schema"]
    fields = schema["properties"]
    if (
        schema["type"] != "object"
        or schema["additionalProperties"] is not False
        or len(fields) > 16
        or set(schema) - {"type", "properties", "required", "additionalProperties"}
        or set(schema.get("required", [])) - fields.keys()
    ):
        raise ValueError("unsupported config schema")
    for key, field in fields.items():
        allowed = {
            "string": {"type", "maxLength"},
            "integer": {"type", "minimum", "maximum"},
            "boolean": {"type"},
        }
        if (
            not re.fullmatch(pattern, key)
            or key in {"suspend", "hold", "constructor", "prototype"}
            or field.get("type") not in allowed
            or set(field) - allowed[field["type"]]
            or any(
                type(value) is not int or not -(2**31) <= value < 2**31
                for prop, value in field.items()
                if prop != "type"
            )
            or not 1 <= field.get("maxLength", 256) <= 256
            or field.get("minimum", -(2**31)) > field.get("maximum", 2**31 - 1)
        ):
            raise ValueError("unsupported property")
    Draft202012Validator.check_schema(schema)


def descriptor(manifest):
    _validate(manifest)
    return json.dumps(
        manifest,
        sort_keys=True,
        ensure_ascii=False,
        separators=(",", ":"),
        allow_nan=False,
    ).encode()


def package(manifest):
    return b'{"manifest":' + descriptor(manifest) + b"}"


def validate_config(manifest, config):
    if (
        len(json.dumps(config, ensure_ascii=False, separators=(",", ":")).encode())
        > 4096
    ):
        raise ValueError("config too large")
    if not Draft202012Validator(manifest["config_schema"]).is_valid(config):
        raise ValueError("invalid config")
    for value in config.values():
        if (
            (isinstance(value, str) and len(value) > 256)
            or isinstance(value, float)
            or (type(value) is int and not -(2**31) <= value < 2**31)
        ):
            raise ValueError("config value out of range")


async def invoke(manifest, component, invocation: Invocation, check):
    _validate(manifest)
    validate_config(manifest, invocation.config)
    actual = check.get("actual")
    if (
        set(check) != {"expected", "actual", "verdict"}
        or type(check["expected"]) is not int
        or check["expected"] != 200
        or type(actual) is not int
        or not (actual == 200 or 400 <= actual <= 599)
        or check["verdict"] != ("PASS" if actual == 200 else "FAIL")
    ):
        raise ValueError("invalid HTTP evidence")
    handler = component.run if manifest["kind"] == "agent" else component.call
    result = await handler(invocation, check)
    if (
        not isinstance(result, dict)
        or set(result) != {"summary"}
        or not isinstance(result["summary"], str)
        or not 1 <= len(result["summary"]) <= 512
    ):
        raise ValueError("invalid summary")
    return result


def serve(manifest, component, journal, port=0):
    from torveth_worker.interop_worker import serve_plugin

    if not journal or journal == ":memory:":
        raise ValueError("a persistent journal is required")
    asyncio.run(serve_plugin(manifest, component, str(journal), port))
