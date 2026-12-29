from __future__ import annotations

import asyncio
import contextlib
import logging
import math
import time
from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass
from enum import Enum
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from qbrixstore.redis.client import RedisClient

logger = logging.getLogger(__name__)

LATENCY_TTL_SEC = 2 * 60 * 60
LATENCY_MAX_WINDOW_MINUTES = 60

FLUSH_INTERVAL_SEC = 5.0
FLUSH_TIMEOUT_SEC = 2.0

BUCKETS_PER_DOUBLING = 8


class LatencySeries(str, Enum):
    """what was timed: the proxy's whole answer to a live loop's select, or
    motor's decision inside it, apart for engines that learn from context
    because their cost grows with the context's width."""

    ANSWER = "answer"
    DECIDE = "decide"
    DECIDE_CONTEXT = "decide_context"


# tenant, series, minute since the epoch, bucket
LatencySlot = tuple[str, LatencySeries, int, int]


def bucket_of(seconds: float) -> int:
    """buckets are geometric, each about 9% wider than the last, over
    microseconds."""
    micros = max(seconds * 1_000_000, 1.0)
    return math.ceil(math.log2(micros) * BUCKETS_PER_DOUBLING)


def bucket_ceiling_ms(bucket: int) -> float:
    return 2 ** (bucket / BUCKETS_PER_DOUBLING) / 1000


@dataclass(frozen=True)
class Latency:
    """how long calls took, as counts per bucket. a percentile is its bucket's
    upper edge, so it is never lower than what was measured."""

    buckets: Mapping[int, int]

    @property
    def count(self) -> int:
        return sum(self.buckets.values())

    def percentile_ms(self, q: float) -> float | None:
        if not self.count:
            return None
        rank = math.ceil(q * self.count)
        seen = 0
        for bucket in sorted(self.buckets):
            seen += self.buckets[bucket]
            if seen >= rank:
                return bucket_ceiling_ms(bucket)
        return None


class LatencyRecorder:
    """counts durations in memory and adds them to redis every few seconds, so
    timing a request costs it no round trip. counts redis refuses, or is too slow
    to take, are dropped: a retry could add part of them twice."""

    def __init__(self, redis: RedisClient, interval_sec: float = FLUSH_INTERVAL_SEC):
        self._redis = redis
        self._interval_sec = interval_sec
        self._counts: Counter[LatencySlot] = Counter()
        self._task: asyncio.Task | None = None

    def record(self, tenant_id: str, series: LatencySeries, seconds: float) -> None:
        minute = int(time.time()) // 60
        self._counts[(tenant_id, series, minute, bucket_of(seconds))] += 1

    async def start(self) -> None:
        self._task = asyncio.create_task(self._run())

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task
            self._task = None
        await self.flush()

    async def flush(self) -> None:
        if not self._counts:
            return
        counts, self._counts = self._counts, Counter()
        try:
            await asyncio.wait_for(self._redis.add_latency(counts), FLUSH_TIMEOUT_SEC)
        except Exception as e:
            logger.warning("dropped %d latency samples: %r", counts.total(), e)

    async def _run(self) -> None:
        while True:
            await asyncio.sleep(self._interval_sec)
            await self.flush()
