from __future__ import annotations

import asyncio

from qbrixlog import get_logger
from qbrixstore.config import RedisSettings
from qbrixstore.redis.streams import RedisStreamPublisher
from qbrixstore.stream import topology
from qbrixstore.event import MetricEvent
from qbrixstore.event import MilestoneEvent
from qbrixstore.event import SelectionEvent

from proxysvc.core.error import EventPublishError

logger = get_logger(__name__)


class EventEmitter:
    """proxy's outbound event egress.

    owns the redis event streams — selection, metric, milestone — their
    lifecycle, best-effort publish, and uniform fire-and-forget
    dispatch with drain-on-stop.

    selections are dispatched fire-and-forget so select never waits on redis;
    metric events and milestones are awaited, so an accepted outcome is one
    redis holds. in-flight tasks are tracked and drained on stop().
    """

    def __init__(self, redis: RedisSettings):
        self._selection = RedisStreamPublisher(topology.SELECTION, redis)
        self._metric = RedisStreamPublisher(topology.EVENT, redis)
        self._milestone = RedisStreamPublisher(topology.MILESTONE, redis)
        self._inflight: set[asyncio.Task] = set()

    # lifecycle

    async def start(self) -> None:
        await self._selection.connect()
        await self._metric.connect()
        await self._milestone.connect()

    async def stop(self) -> None:
        await self.drain()
        await self._selection.close()
        await self._metric.close()
        await self._milestone.close()

    async def drain(self) -> None:
        """await all in-flight dispatch tasks (used by stop() and by tests)."""
        if self._inflight:
            await asyncio.gather(*tuple(self._inflight), return_exceptions=True)

    # dispatch primitive

    def dispatch(self, awaitable) -> None:
        """schedule an awaitable as a tracked fire-and-forget task."""
        task = asyncio.ensure_future(awaitable)
        self._inflight.add(task)
        task.add_done_callback(self._on_done)

    def _on_done(self, task: asyncio.Task) -> None:
        self._inflight.discard(task)
        if task.cancelled():
            return
        exc = task.exception()
        if exc:
            logger.error("background event publish failed: %s", exc)

    # typed emits
    #
    # the emitter constructs nothing — every method takes pre-built event(s) and
    # only routes them. event construction (incl. timestamps) belongs to the
    # caller.

    def emit_selection(self, *events: SelectionEvent) -> None:
        self.dispatch(
            asyncio.gather(*(self._publish(self._selection, e) for e in events))
        )

    async def publish_metric(self, *events: MetricEvent) -> None:
        """publish and raise EventPublishError on failure, so the caller answers
        with an error its client retries; a retry keeps its event id, and the
        sealer counts an id once."""
        try:
            await self._metric.publish_many(events)
        except Exception as e:  # noqa
            logger.error("failed to publish %d metric events: %s", len(events), e)
            raise EventPublishError("the event could not be queued; try again")

    async def publish_milestone(self, event: MilestoneEvent) -> None:
        """publish and raise on failure: a milestone happens once, so its caller
        must know to try again."""
        await self._milestone.publish(event)

    @staticmethod
    async def _publish(publisher: RedisStreamPublisher, event) -> None:
        try:
            await publisher.publish(event)
        except Exception as e:  # noqa
            logger.error("failed to publish %s: %s", type(event).__name__, e)
