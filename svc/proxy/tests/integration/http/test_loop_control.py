"""integration tests for set chances.

invariants verified:
  a launch or a new cycle takes chances naming every option, adding to 100,
  with one of days, until or decisions; chances alone start a cycle. while
  they run a live loop draws each request from them without asking motor, and
  records a decision that seals like any other; a committed loop serves its
  option instead. they end on the clock, on their count of live decisions, or
  with their cycle; the end is recorded once, by qbrix, and doesn't block the
  undo of an earlier change.
"""

from __future__ import annotations

from collections import Counter
from datetime import datetime
from datetime import timedelta
from datetime import timezone

import pytest

from proxysvc.mod.loop.watch import CycleWatch
from qbrixstore.event.selection import SET_CHANCES

from svc.proxy.tests.integration.http.test_loop import _route
from svc.proxy.tests.integration.http.test_select import TENANT
from svc.proxy.tests.integration.http.test_select import _loop
from svc.proxy.tests.integration.http.test_select import _motor_chooses
from svc.proxy.tests.integration.http.test_select import _select
from svc.proxy.tests.integration.http.test_select import _settled
from svc.proxy.tests.integration.http.test_select import api  # noqa: F401

ALL_URGENCY = {"control": 0, "urgency": 100}


async def _cycle(api, loop: dict, chances: dict, **body):
    return await api.post(
        f"/api/v1/loops/{loop['key']}/cycles", json={"chances": chances, **body}
    )


async def _started(api, loop: dict, chances: dict) -> dict:
    resp = await _cycle(api, loop, chances)
    assert resp.status_code == 200, resp.text
    return resp.json()["loop"]


async def _history(api, loop: dict) -> list[str]:
    resp = await api.get("/api/v1/changes", params={"loop": loop["key"]})
    assert resp.status_code == 200, resp.text
    return [
        "".join(_word(piece) for piece in entry["pieces"])
        for entry in resp.json()["changes"]
    ]


def _word(piece: dict) -> str:
    if piece["kind"] == "actor":
        return piece["actor"].get("name") or piece["actor"]["kind"]
    return piece.get("text") or piece["name"]


def _watch(wired_app) -> CycleWatch:
    return CycleWatch(wired_app.svc.redis, wired_app.svc.loops)


def _later(**delta) -> datetime:
    return datetime.now(timezone.utc) + timedelta(**delta)


class TestAsking:

    async def test_chances_alone_start_a_cycle_that_keeps_them(self, wired_app, api):
        loop = await _loop(wired_app, launch=True)

        started = await _started(api, loop, {"options": ALL_URGENCY, "days": 7})

        assert started["cycle"]["number"] == 2
        chances = started["cycle"]["controls"]["chances"]
        assert chances["options"] == ALL_URGENCY
        assert chances["days"] == 7 and chances["ended_at"] is None
        until = datetime.fromisoformat(chances["until"])
        assert _later(days=6) < until < _later(days=8)
        assert "change_id" not in started["cycle"]["controls"]

    async def test_a_launch_takes_them(self, wired_app, api):
        loop = await _loop(wired_app)

        resp = await api.post(
            f"/api/v1/loops/{loop['key']}/launch",
            json={"chances": {"options": ALL_URGENCY, "decisions": 10}},
        )

        assert resp.status_code == 200, resp.text
        assert resp.json()["cycle"]["controls"]["chances"]["decisions"] == 10

    @pytest.mark.parametrize(
        "chances, message",
        [
            ({"options": {"control": 100}, "days": 1}, "urgency"),
            ({"options": {**ALL_URGENCY, "other": 0}, "days": 1}, "other"),
            ({"options": {"control": 50, "urgency": 40}, "days": 1}, "100"),
            ({"options": {"control": 150, "urgency": -50}, "days": 1}, "100"),
            ({"options": ALL_URGENCY, "until": "2001-01-01T00:00:00Z"}, "future"),
        ],
    )
    async def test_chances_that_dont_hold_are_refused(
        self, wired_app, api, chances, message
    ):
        loop = await _loop(wired_app, launch=True)

        resp = await _cycle(api, loop, chances)

        assert resp.status_code == 400, resp.text
        assert message in resp.text

    @pytest.mark.parametrize(
        "length",
        [
            {},
            {"days": 1, "decisions": 5},
            {"days": 0},
            {"decisions": 0},
            {"until": "2099-01-01T00:00:00"},
        ],
    )
    async def test_the_length_is_one_of_the_three(self, wired_app, api, length):
        loop = await _loop(wired_app, launch=True)

        resp = await _cycle(api, loop, {"options": ALL_URGENCY, **length})

        assert resp.status_code in (400, 422), resp.text


class TestServing:

    async def test_select_draws_from_them_without_motor(self, wired_app, api):
        loop = await _loop(wired_app, launch=True)
        started = await _started(api, loop, {"options": ALL_URGENCY, "days": 1})
        _motor_chooses(wired_app, 0)

        answers = [
            (await _select(api, loop["key"], {"unit": f"user-{i}"})).json()
            for i in range(20)
        ]
        await _settled(wired_app)

        assert {a["option"]["key"] for a in answers} == {"urgency"}
        assert {a["reason"] for a in answers} == {"live"}
        assert all(a["request_id"] for a in answers)
        wired_app.motor_mock.select.assert_not_called()
        recorded = wired_app.selection_spy.events
        assert {event.policy for event in recorded} == {SET_CHANCES}
        assert {event.experiment_id for event in recorded} == {started["cycle"]["id"]}

    async def test_each_request_is_drawn_at_the_chances(self, wired_app, api):
        loop = await _loop(wired_app, launch=True)
        await _started(
            api, loop, {"options": {"control": 80, "urgency": 20}, "days": 1}
        )

        drawn = Counter(
            [
                (await _select(api, loop["key"])).json()["option"]["key"]
                for _ in range(400)
            ]
        )

        assert 260 < drawn["control"] < 380

    async def test_a_committed_loop_serves_its_option(self, wired_app, api):
        loop = await _loop(wired_app, launch=True)
        await _started(api, loop, {"options": ALL_URGENCY, "days": 1})
        resp = await api.post(
            f"/api/v1/loops/{loop['key']}/commit", json={"option": "control"}
        )
        assert resp.status_code == 200, resp.text

        answer = (await _select(api, loop["key"])).json()

        assert answer["option"]["key"] == "control"
        assert answer["reason"] == "committed"

        await api.post(f"/api/v1/loops/{loop['key']}/reopen", json={})
        assert (await _select(api, loop["key"])).json()["option"]["key"] == "urgency"

    async def test_the_engine_takes_over_once_their_time_passes(
        self, wired_app, api, monkeypatch
    ):
        loop = await _loop(wired_app, launch=True)
        await _started(api, loop, {"options": ALL_URGENCY, "days": 1})
        _motor_chooses(wired_app, 0)
        later = _later(days=2).timestamp()
        monkeypatch.setattr("proxysvc.mod.loop.select.time.time", lambda: later)

        answer = (await _select(api, loop["key"])).json()

        assert answer["option"]["key"] == "control"
        wired_app.motor_mock.select.assert_called_once()


class TestEnding:

    async def test_time_ends_them_once_and_says_so(self, wired_app, api):
        loop = await _loop(wired_app, launch=True)
        started = await _started(api, loop, {"options": ALL_URGENCY, "days": 1})
        watch = _watch(wired_app)

        await watch.run_once(_later(hours=1))
        assert len(await _history(api, loop)) == 3

        await watch.run_once(_later(days=2))
        await watch.run_once(_later(days=3))

        newest, asked, *_ = await _history(api, loop)
        assert newest.startswith("qbrix ended the set chances of")
        assert "with chances 0/100 until" in asked
        found = (await api.get(f"/api/v1/loops/{loop['key']}")).json()
        chances = found["cycle"]["controls"]["chances"]
        assert chances["ended_by"] == "time" and chances["ended_at"]
        assert found["cycle"]["id"] == started["cycle"]["id"]
        route = await _route(wired_app, loop["key"])
        assert route.chances is None

    async def test_a_count_ends_them_once_it_is_reached(self, wired_app, api):
        loop = await _loop(wired_app, launch=True)
        started = await _started(api, loop, {"options": ALL_URGENCY, "decisions": 3})
        watch = _watch(wired_app)
        counted = started["cycle"]["id"]

        for i in range(2):
            await _select(api, loop["key"], {"unit": f"user-{i}"})
        await _settled(wired_app)
        await watch.run_once()
        assert await wired_app.svc.redis.cycle_decisions(TENANT, counted) == 2

        await _select(api, loop["key"])
        await _settled(wired_app)
        await watch.run_once()

        found = (await api.get(f"/api/v1/loops/{loop['key']}")).json()
        assert found["cycle"]["controls"]["chances"]["ended_by"] == "decisions"
        assert await wired_app.svc.redis.cycle_decisions(TENANT, counted) == 0

    async def test_a_new_cycle_ends_them(self, wired_app, api):
        loop = await _loop(wired_app, launch=True)
        await _started(api, loop, {"options": ALL_URGENCY, "days": 1})

        resp = await api.post(f"/api/v1/loops/{loop['key']}/cycles/reset", json={})
        assert resp.status_code == 200, resp.text
        await _watch(wired_app).run_once(_later(days=2))

        cycles = (await api.get(f"/api/v1/loops/{loop['key']}/cycles")).json()
        newest, earlier, _ = cycles["cycles"]
        assert newest["controls"] is None
        assert earlier["controls"]["chances"]["ended_by"] == "cycle"
        assert not any("ended the set" in line for line in await _history(api, loop))

    async def test_their_end_doesnt_block_an_earlier_undo(self, wired_app, api):
        loop = await _loop(wired_app, launch=True)
        await _started(api, loop, {"options": ALL_URGENCY, "days": 1})
        paused = await api.post(f"/api/v1/loops/{loop['key']}/pause", json={})
        assert paused.status_code == 200, paused.text
        changes = (
            await api.get("/api/v1/changes", params={"loop": loop["key"]})
        ).json()["changes"]
        pause = changes[0]

        await _watch(wired_app).run_once(_later(days=2))
        resp = await api.post(f"/api/v1/changes/{pause['id']}/undo", json={})

        assert resp.status_code == 200, resp.text

    async def test_a_failed_publish_ends_them_on_the_next_pass(
        self, wired_app, api, monkeypatch
    ):
        loop = await _loop(wired_app, launch=True)
        await _started(api, loop, {"options": ALL_URGENCY, "decisions": 1})
        await _select(api, loop["key"])
        await _settled(wired_app)
        routes = wired_app.svc.loops._routes
        watch = _watch(wired_app)

        async def down(*args, **kwargs):
            raise ConnectionError("redis is away")

        with monkeypatch.context() as patched:
            patched.setattr(routes, "put", down)
            await watch.run_once()
        assert len(await _history(api, loop)) == 3

        await watch.run_once()

        assert (await _route(wired_app, loop["key"])).chances is None
        assert len(await _history(api, loop)) == 4

    async def test_an_unrelated_change_shows_no_change_of_chances(self, wired_app, api):
        loop = await _loop(wired_app, launch=True)
        await _started(api, loop, {"options": ALL_URGENCY, "days": 1})
        resp = await api.post(f"/api/v1/loops/{loop['key']}/pause", json={})
        assert resp.status_code == 200, resp.text

        changes = (
            await api.get("/api/v1/changes", params={"loop": loop["key"]})
        ).json()["changes"]

        assert "chances" not in [d["field"] for d in changes[0]["diff"]]

    async def test_a_new_cycle_drops_the_count_it_replaced(
        self, wired_app, api, monkeypatch
    ):
        loop = await _loop(wired_app, launch=True)
        await _started(api, loop, {"options": ALL_URGENCY, "decisions": 100})
        forgotten = []

        async def forget(tenant_id, cycle_id):
            forgotten.append(cycle_id)

        monkeypatch.setattr(
            wired_app.svc.loops._redis, "forget_cycle_decisions", forget
        )
        replaced = (await _route(wired_app, loop["key"])).cycle.id

        await _started(api, loop, {"options": ALL_URGENCY, "days": 1})

        assert forgotten == [replaced]
