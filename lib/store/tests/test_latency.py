"""select latency: counted in memory, summed in redis across replicas."""

from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock

import pytest

from qbrixstore.redis import latency as latency_module
from qbrixstore.redis.client import RedisClient
from qbrixstore.redis.latency import LATENCY_TTL_SEC
from qbrixstore.redis.latency import Latency
from qbrixstore.redis.latency import LatencyRecorder
from qbrixstore.redis.latency import LatencySeries
from qbrixstore.redis.latency import bucket_ceiling_ms
from qbrixstore.redis.latency import bucket_of

TENANT = "t1"
NOW = 29_000_000


@pytest.fixture
async def store(redis_server) -> RedisClient:
    client = RedisClient()
    await client.connect()
    yield client
    await client.close()


@pytest.mark.unit
@pytest.mark.parametrize("ms", [0.0005, 0.04, 1, 4.1, 250, 3000])
def test_a_bucket_never_understates_and_is_within_a_tenth(ms):
    ceiling = bucket_ceiling_ms(bucket_of(ms / 1000))

    assert ceiling >= max(ms, 0.001) * (1 - 1e-9)
    assert ceiling <= max(ms, 0.001) * 1.1


@pytest.mark.unit
def test_percentiles_come_from_the_ranked_call():
    counts: dict[int, int] = {}
    for ms in [1] * 98 + [50, 900]:
        bucket = bucket_of(ms / 1000)
        counts[bucket] = counts.get(bucket, 0) + 1
    latency = Latency(counts)

    assert latency.count == 100
    assert latency.percentile_ms(0.50) == pytest.approx(1, rel=0.1)
    assert latency.percentile_ms(0.99) == pytest.approx(50, rel=0.1)
    assert latency.percentile_ms(1) == pytest.approx(900, rel=0.1)


@pytest.mark.unit
def test_no_calls_have_no_percentile():
    assert Latency({}).percentile_ms(0.5) is None


@pytest.mark.integration
async def test_replicas_add_up_and_tenants_stay_apart(store):
    replicas = [LatencyRecorder(store), LatencyRecorder(store)]
    for replica in replicas:
        replica.record(TENANT, LatencySeries.ANSWER, 0.004)
        replica.record("other", LatencySeries.ANSWER, 0.9)
        await replica.flush()

    found = await store.latencies(TENANT, window_minutes=2)

    assert found[LatencySeries.ANSWER].count == 2
    assert found[LatencySeries.ANSWER].percentile_ms(1) < 5
    assert found[LatencySeries.DECIDE].count == 0


@pytest.mark.integration
async def test_only_the_window_is_read_and_minutes_expire(store):
    for minute in (NOW - 5, NOW - 1, NOW):
        await store.add_latency({(TENANT, LatencySeries.DECIDE, minute, 80): 3})

    found = await store.latencies(TENANT, window_minutes=1, now_minute=NOW)

    assert found[LatencySeries.DECIDE].count == 6
    ttl = await store.client.ttl(f"qbrix:tenant:{TENANT}:latency:decide:{NOW}")
    assert 0 < ttl <= LATENCY_TTL_SEC


@pytest.mark.integration
async def test_the_loop_flushes_and_stop_writes_what_is_left(store):
    recorder = LatencyRecorder(store, interval_sec=0.01)
    await recorder.start()
    recorder.record(TENANT, LatencySeries.ANSWER, 0.004)
    await asyncio.sleep(0.1)
    assert (await store.latencies(TENANT, 2))[LatencySeries.ANSWER].count == 1

    recorder.record(TENANT, LatencySeries.ANSWER, 0.004)
    await recorder.stop()
    assert (await store.latencies(TENANT, 2))[LatencySeries.ANSWER].count == 2


@pytest.mark.unit
async def test_a_redis_that_refuses_the_write_stops_nothing():
    recorder = LatencyRecorder(RedisClient(), interval_sec=0.01)
    recorder.record(TENANT, LatencySeries.ANSWER, 0.004)

    await recorder.start()
    await asyncio.sleep(0.05)
    assert not recorder._task.done()
    await recorder.stop()


async def _never(*_, **__):
    await asyncio.Event().wait()


@pytest.mark.unit
async def test_a_write_redis_never_answers_is_given_up(monkeypatch):
    monkeypatch.setattr(latency_module, "FLUSH_TIMEOUT_SEC", 0.01)
    store = AsyncMock()
    store.add_latency.side_effect = _never
    recorder = LatencyRecorder(store)
    recorder.record(TENANT, LatencySeries.ANSWER, 0.004)

    await asyncio.wait_for(recorder.flush(), 1)

    store.add_latency.assert_called_once()


@pytest.mark.unit
async def test_a_late_flush_keeps_the_minute_a_call_was_made_in(monkeypatch):
    store = AsyncMock()
    recorder = LatencyRecorder(store)
    monkeypatch.setattr(latency_module.time, "time", lambda: NOW * 60)
    recorder.record(TENANT, LatencySeries.ANSWER, 0.004)
    monkeypatch.setattr(latency_module.time, "time", lambda: (NOW + 9) * 60)

    await recorder.flush()

    ((_, _, minute, _),) = store.add_latency.call_args.args[0]
    assert minute == NOW
