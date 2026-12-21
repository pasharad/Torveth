import asyncio
import unittest

import torveth_sdk as sdk


class Upper:
    async def call(self, invocation, check):
        invocation.progress(100)
        return {"summary": check["verdict"].upper()}


class Local(unittest.TestCase):
    def test_tool(self):
        m = sdk.describe("qa.upper", "Upper", "1.0.0", "tool", b"Upper")
        events = []
        result = asyncio.run(
            sdk.invoke(
                m,
                Upper(),
                sdk.Invocation({}, events.append),
                {"actual": 503, "expected": 200, "verdict": "FAIL"},
            )
        )
        self.assertEqual(result, {"summary": "FAIL"})
        self.assertEqual(events, [100])
        with self.assertRaises(ValueError):
            sdk.validate_config(m, {"extra": True})
        m["permissions"] = ["network"]
        with self.assertRaises(ValueError):
            sdk.package(m)
