"""integration tests for the workspace's select latency.

invariants verified:
  a live loop's answer is timed, and so is a select qbrix failed. a fallback
  answer and the caller's own error aren't, because they never ask the engine.
  what one workspace reads holds nothing of another's.
"""

from __future__ import annotations

import asyncio
import json
from unittest.mock import AsyncMock

import pytest

from qbrixstore.redis import LatencySeries

from proxysvc.core.actor import Actor

TENANT = "dev-tenant"
ACTOR = Actor.member("user-ada")
EMPTY = {"count": 0, "p50_ms": None, "p95_ms": None, "p99_ms": None}


@pytest.fixture
async def draft(wired_app) -> str:
    await wired_app.svc.create_metric(
        TENANT,
        name="purchase",
        semantic="a completed checkout",
        metric_type="conversion",
        actor=ACTOR,
    )
    created = await wired_app.svc.create_loop(
        TENANT,
        name="Checkout headline",
        metric="purchase",
        options=[{"name": "Control"}, {"name": "Urgency"}],
        actor=ACTOR,
    )
    return created.value["key"]


@pytest.fixture
async def live(wired_app, draft) -> str:
    await wired_app.svc.launch_loop(TENANT, draft, actor=ACTOR)
    wired_app.motor_mock.select = AsyncMock(
        return_value={"arm": {"index": 1}, "policy": "BetaTSPolicy"}
    )
    return draft


async def _select(client, loop: str, unit: str = "unit-1") -> int:
    body = {"loop": loop, "context": {"unit": unit}}
    return (await client.post("/api/v1/select", json=body)).status_code


async def _latency(wired_app, client, query: str = "") -> dict:
    await wired_app.svc._latency.flush()
    resp = await client.get(f"/api/v1/runtime/latency{query}")
    assert resp.status_code == 200
    return resp.json()


async def test_a_live_answer_is_timed(wired_app, client, live):
    assert await _select(client, live) == 200

    body = await _latency(wired_app, client)

    assert body["minutes"] == 5
    assert body["answering"]["count"] == 1
    assert 0 < body["answering"]["p50_ms"] == body["answering"]["p99_ms"]
    assert body["deciding"] == {"without_context": EMPTY, "with_context": EMPTY}


async def test_a_failed_select_is_timed(wired_app, client, live):
    wired_app.motor_mock.select = AsyncMock(side_effect=RuntimeError("motor"))
    assert await _select(client, live) >= 500

    assert (await _latency(wired_app, client))["answering"]["count"] == 1


async def test_waiting_for_the_callers_body_is_not_timed(wired_app, client, live):
    async def slow_body():
        await asyncio.sleep(0.3)
        yield json.dumps({"loop": live, "context": {"unit": "unit-1"}}).encode()

    resp = await client.post(
        "/api/v1/select",
        content=slow_body(),
        headers={"content-type": "application/json"},
    )
    assert resp.status_code == 200

    assert (await _latency(wired_app, client))["answering"]["p99_ms"] < 250


async def test_a_fallback_and_a_callers_error_are_not(wired_app, client, draft):
    assert await _select(client, draft) == 200
    assert await _select(client, "no-such-loop") == 404
    assert await _select(client, draft, unit="") == 400

    assert (await _latency(wired_app, client))["answering"] == EMPTY


async def test_decisions_are_split_by_context_and_kept_per_workspace(wired_app, client):
    recorder = wired_app.svc._latency
    recorder.record(TENANT, LatencySeries.DECIDE, 0.0001)
    recorder.record(TENANT, LatencySeries.DECIDE_CONTEXT, 0.002)
    recorder.record("another-tenant", LatencySeries.DECIDE, 1)

    deciding = (await _latency(wired_app, client))["deciding"]

    assert deciding["without_context"]["count"] == 1
    assert deciding["without_context"]["p99_ms"] < 0.2
    assert deciding["with_context"]["p99_ms"] == pytest.approx(2, rel=0.1)


@pytest.mark.parametrize("minutes", [0, 61])
async def test_the_window_is_bounded(wired_app, client, minutes):
    resp = await client.get(f"/api/v1/runtime/latency?minutes={minutes}")

    assert resp.status_code == 422
