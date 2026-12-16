"""trace starts before clickhouse answers and waits for it, instead of crashing.

on a fresh install clickhouse is often the last service up; a start() that
needed it would crash-loop the pod until it was.
"""

from __future__ import annotations

import asyncio
import logging

import pytest

from qbrixstore.stream import topology

from tracesvc.config import TraceSettings
from tracesvc.service import TraceService

from trace_factories import make_selection
from trace_factories import wait_for

pytestmark = pytest.mark.integration


@pytest.fixture
def tables(redis_server, clickhouse, monkeypatch) -> list[object]:
    """clickhouse faked, backoff shortened; records each create_tables call."""
    created: list[object] = []
    monkeypatch.setattr(
        "tracesvc.service.ClickHouseClient", lambda _settings: clickhouse
    )
    monkeypatch.setattr("tracesvc.service.create_tables", created.append)
    monkeypatch.setattr("tracesvc.service._BACKOFF_INITIAL_SEC", 0.01)
    monkeypatch.setattr("tracesvc.service._BACKOFF_MAX_SEC", 0.02)
    return created


@pytest.fixture
async def trace(tables):
    services: list[TraceService] = []

    def _make() -> TraceService:
        svc = TraceService(TraceSettings(batch_size=3, flush_interval_sec=0.05))
        services.append(svc)
        return svc

    yield _make

    for svc in services:
        await svc.stop()


class TestStartsWithoutClickHouse:
    async def test_start_returns_while_clickhouse_refuses(self, trace, clickhouse):
        clickhouse.refuse_connects = 10**6
        service = trace()

        await asyncio.wait_for(service.start(), timeout=1)
        await wait_for(lambda: clickhouse.connects >= 3)

        assert service._workers == []
        assert await service.health() is False

    async def test_consumes_once_clickhouse_answers(
        self, trace, clickhouse, tables, control
    ):
        clickhouse.refuse_connects = 3
        await control.xadd(topology.SELECTION.name, make_selection().to_dict())
        service = trace()

        await service.start()
        await asyncio.wait_for(service.wait_ready(), timeout=5)

        assert clickhouse.connects == 4
        assert len(tables) == 1
        assert len(service._workers) == 3
        assert await service.health() is True
        await wait_for(lambda: len(clickhouse.selection) == 1)

    async def test_nothing_is_consumed_until_the_tables_exist(
        self, trace, clickhouse, control
    ):
        clickhouse.refuse_connects = 10**6
        await control.xadd(topology.SELECTION.name, make_selection().to_dict())
        service = trace()

        await service.start()
        await wait_for(lambda: clickhouse.connects >= 3)

        groups = await control.xinfo_groups(topology.SELECTION.name)
        assert [group["name"] for group in groups] == []

    async def test_a_failed_create_tables_is_retried(
        self, trace, clickhouse, monkeypatch
    ):
        attempts: list[object] = []

        def _create_tables(client) -> None:
            attempts.append(client)
            if len(attempts) < 3:
                raise ConnectionRefusedError("clickhouse is not up yet")

        monkeypatch.setattr("tracesvc.service.create_tables", _create_tables)
        service = trace()

        await service.start()
        await asyncio.wait_for(service.wait_ready(), timeout=5)

        assert len(attempts) == 3
        assert clickhouse.connects == 3

    async def test_logs_once_that_it_is_waiting(self, trace, clickhouse, caplog):
        clickhouse.refuse_connects = 5
        service = trace()

        with caplog.at_level(logging.INFO, logger="tracesvc.service"):
            await service.start()
            await asyncio.wait_for(service.wait_ready(), timeout=5)

        waiting = [r for r in caplog.records if "waiting for clickhouse" in r.message]
        assert len(waiting) == 1
        assert waiting[0].levelno == logging.WARNING
        assert any("connected to clickhouse" in r.message for r in caplog.records)


class TestStopWhileWaiting:
    async def test_stop_returns_and_starts_no_worker(self, trace, clickhouse):
        clickhouse.refuse_connects = 10**6
        service = trace()
        await service.start()
        await wait_for(lambda: clickhouse.connects >= 2)

        await asyncio.wait_for(service.stop(), timeout=1)
        await asyncio.sleep(0.05)

        assert service._workers == []
        assert clickhouse.closed is True
