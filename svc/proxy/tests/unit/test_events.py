"""unit tests for the EventEmitter egress."""

from __future__ import annotations

import pytest

from qbrixstore.config import RedisSettings
from qbrixstore.event import MetricEvent
from qbrixstore.event import SelectionEvent

from proxysvc.core.error import EventPublishError

from proxysvc.core.events import EventEmitter


class _SpyPublisher:
    """records published events; optionally raises to exercise best-effort."""

    def __init__(self, raises: bool = False) -> None:
        self.events: list = []
        self._raises = raises

    async def connect(self) -> None:
        pass

    async def close(self) -> None:
        pass

    async def publish(self, event) -> str:
        if self._raises:
            raise RuntimeError("stream down")
        self.events.append(event)
        return "id-1"

    async def publish_many(self, events) -> list:
        return [await self.publish(event) for event in events]


def _emitter(raises: bool = False) -> EventEmitter:
    em = EventEmitter(RedisSettings())
    em._selection = _SpyPublisher(raises=raises)
    return em


def _selection_event() -> SelectionEvent:
    return SelectionEvent(
        tenant_id="t-1",
        experiment_id="exp-1",
        request_id="req-1",
        event_id="evt-1",
        arm_id="arm-1",
        arm_name="control",
        arm_index=0,
        is_default=False,
        context_id="ctx-1",
        context_vector=[],
        context_metadata={},
        timestamp_ms=1,
        policy="BetaTSPolicy",
    )


class TestSelectionEventSerialization:
    def test_event_id_round_trips(self):
        event = _selection_event()
        restored = SelectionEvent.from_dict(event.to_dict())
        assert restored.event_id == event.event_id == "evt-1"

    def test_missing_event_id_is_minted(self):
        # pre-deploy in-flight events lack the key; from_dict must mint one so
        # dedup still has an identity rather than crashing
        data = _selection_event().to_dict()
        del data["event_id"]
        restored = SelectionEvent.from_dict(data)
        assert restored.event_id


class TestEmitSelection:

    @pytest.mark.asyncio
    async def test_emit_selection_single(self):
        em = _emitter()
        em.emit_selection(_selection_event())
        await em.drain()

        assert len(em._selection.events) == 1

    @pytest.mark.asyncio
    async def test_emit_selection_publishes_multiple(self):
        em = _emitter()
        em.emit_selection(_selection_event(), _selection_event())
        await em.drain()

        assert len(em._selection.events) == 2


class TestBestEffortAndLifecycle:

    @pytest.mark.asyncio
    async def test_publish_error_is_swallowed(self):
        em = _emitter(raises=True)
        # a failing publish must not surface to the caller
        em.emit_selection(_selection_event())
        await em.drain()

        assert em._selection.events == []

    @pytest.mark.asyncio
    async def test_drain_clears_inflight(self):
        em = _emitter()
        em.emit_selection(_selection_event(), _selection_event())
        await em.drain()

        assert em._inflight == set()

    @pytest.mark.asyncio
    async def test_close_drains_then_closes(self):
        em = _emitter()
        em.emit_selection(_selection_event())
        await em.stop()

        assert em._inflight == set()
        assert len(em._selection.events) == 1


def _metric_event(event_id: str = "evt-1") -> MetricEvent:
    return MetricEvent(
        tenant_id="t-1",
        metric_id="m-1",
        metric_version="1.0",
        value=1.0,
        decisions=[],
        unit="user-1",
        event_id=event_id,
        at_ms=1,
        received_ms=1,
        source="track",
    )


class TestPublishMetric:

    @pytest.mark.asyncio
    async def test_returns_once_every_event_is_queued(self):
        em = EventEmitter(RedisSettings())
        em._metric = _SpyPublisher()

        await em.publish_metric(_metric_event("a"), _metric_event("b"))

        assert [e.event_id for e in em._metric.events] == ["a", "b"]
        assert em._inflight == set()

    @pytest.mark.asyncio
    async def test_a_refused_write_raises_for_the_caller(self):
        em = EventEmitter(RedisSettings())
        em._metric = _SpyPublisher(raises=True)

        with pytest.raises(EventPublishError):
            await em.publish_metric(_metric_event())
