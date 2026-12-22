"""Installed pytest suite for the runner's single bounded HTTP observation."""

import os


def test_http_status():
    assert int(os.environ["TORVETH_OBSERVED_STATUS"]) == 200
