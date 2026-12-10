from __future__ import annotations

import pytest

from qbrixstore.event import MetricEvent
from qbrixstore.redis.streams import RedisStreamPublisher
from qbrixstore.stream import topology


def make_metric(event_id: str) -> MetricEvent:
    return MetricEvent(
        tenant_id="t1",
        metric_id="m",
        metric_version="1.0",
        value=1.0,
        decisions=[],
        unit="user-1",
        event_id=event_id,
        at_ms=1,
        received_ms=1,
        source="track",
    )


@pytest.fixture
async def publisher(redis_server) -> RedisStreamPublisher:
    publisher = RedisStreamPublisher(topology.EVENT)
    await publisher.connect()
    yield publisher
    await publisher.close()


class TestPublishMany:
    async def test_writes_every_event_in_order(self, publisher, control):
        ids = await publisher.publish_many([make_metric("a"), make_metric("b")])

        entries = await control.xrange(topology.EVENT.name)
        assert [entry_id for entry_id, _ in entries] == ids
        assert [MetricEvent.from_dict(fields).event_id for _, fields in entries] == [
            "a",
            "b",
        ]

    async def test_refuses_an_event_the_stream_does_not_carry(self, publisher, control):
        with pytest.raises(TypeError):
            await publisher.publish_many([make_metric("a"), object()])

        assert await control.xlen(topology.EVENT.name) == 0
