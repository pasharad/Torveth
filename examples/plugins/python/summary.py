"""Install the SDK, then run directly to export a metadata package."""

import argparse
from pathlib import Path

import torveth_sdk as sdk


class Summary:
    async def run(self, invocation: sdk.Invocation, check: dict) -> dict:
        invocation.progress(50)
        prefix = invocation.config["prefix"]
        return {"summary": f"{prefix}: {check['verdict']} (HTTP {check['actual']})"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--database")
    args = parser.parse_args()
    manifest = sdk.describe(
        "qa.python-summary",
        "Python summary",
        "1.0.0",
        "agent",
        Path(__file__).read_bytes(),
        {"prefix": {"type": "string", "maxLength": 64}},
        ["prefix"],
    )
    if args.database:
        sdk.serve(manifest, Summary(), args.database, args.port)
    else:
        print(sdk.package(manifest).decode())
