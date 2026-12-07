"""loop_get's wiring is code that runs, by where select runs: on a server it
carries the decision's token to where the result happens and tracks the
metric with it; in a browser the decision is remembered. Both SDKs are pinned
to an exact version."""

from __future__ import annotations

import ast
import re

import pytest

from proxysvc.transport.mcp.sdk import JAVASCRIPT_INSTALL
from proxysvc.transport.mcp.sdk import JAVASCRIPT_VERSION
from proxysvc.transport.mcp.sdk import PYTHON_INSTALL
from proxysvc.transport.mcp.sdk import PYTHON_VERSION
from proxysvc.transport.mcp.wire import browser_javascript
from proxysvc.transport.mcp.wire import server_javascript
from proxysvc.transport.mcp.wire import server_python
from proxysvc.transport.mcp.wire import wiring

pytestmark = pytest.mark.unit

LOOP = {
    "key": "checkout-headline",
    "fallback": "control",
    "metric": {"name": "checkout_completed", "type": "conversion"},
    "options": [
        {"key": "control", "config": {"headline": "Buy now", "bold": True}},
        {"key": "urgency", "config": {"headline": "Only 3 left"}},
    ],
}
BASE_URL = "https://qbrix.example.com"


def test_the_server_python_snippet_parses_and_tracks_with_the_token():
    code = server_python(LOOP, BASE_URL)

    ast.parse(code)
    assert code.startswith(f"# {PYTHON_INSTALL}")
    assert f'base_url="{BASE_URL}"' in code
    assert "{'key': 'control', 'config': {'headline': 'Buy now', 'bold': True}}" in code
    assert "decisions = decision.request_id" in code
    assert 'client.track("checkout_completed", 1, decisions=decisions' in code
    assert "# client.outcome(decision.request_id, 1)" in code


def test_the_server_javascript_snippet_tracks_with_the_token():
    code = server_javascript(LOOP, BASE_URL)

    assert code.startswith(f"// {JAVASCRIPT_INSTALL}")
    assert '{"key": "control", "config": {"headline": "Buy now", "bold": true}}' in code
    assert 'select(\n  "checkout-headline"' in code
    assert "const decisions = decision.requestId;" in code
    assert 'qbrix.track("checkout_completed", 1, { decisions, id:' in code
    assert "// await qbrix.outcome(decision.requestId, 1);" in code


def test_the_browser_snippet_tracks_from_remembered_decisions():
    code = browser_javascript(LOOP, BASE_URL)

    assert code.startswith(f"// {JAVASCRIPT_INSTALL}")
    assert 'qbrix.track("checkout_completed", 1);' in code
    assert 'qbrix.decisions("checkout_completed")' in code
    assert "process.env" not in code


def test_a_value_metric_tracks_its_value():
    loop = {**LOOP, "metric": {"name": "order_value", "type": "value"}}

    code = server_python(loop, BASE_URL)

    ast.parse(code)
    assert 'client.track("order_value", value, decisions=decisions' in code


def test_wiring_is_grouped_by_where_select_runs():
    wire = wiring(LOOP, BASE_URL)

    assert set(wire) == {"server", "browser"}
    assert set(wire["server"]) == {"python", "javascript"}
    assert set(wire["browser"]) == {"javascript"}


def test_both_sdks_are_pinned_exactly():
    assert re.fullmatch(r"\d+\.\d+\.\d+(a\d+)?", PYTHON_VERSION)
    assert re.fullmatch(r"\d+\.\d+\.\d+(-next\.\d+)?", JAVASCRIPT_VERSION)
    assert PYTHON_INSTALL.endswith(f'=={PYTHON_VERSION}"')
    assert JAVASCRIPT_INSTALL.endswith(f"@{JAVASCRIPT_VERSION}")


def test_a_fallback_without_config_sends_an_empty_one():
    loop = {**LOOP, "options": [{"key": "control", "config": None}]}

    assert "'config': {}" in server_python(loop, "http://localhost:8080")
