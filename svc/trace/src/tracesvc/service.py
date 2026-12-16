from __future__ import annotations

import asyncio
import time
from collections import defaultdict
from typing import Callable
from typing import Sequence

from qbrixlog import get_logger
from qbrixruntime.task import drain
from qbrixstore.clickhouse.client import ClickHouseClient
from qbrixstore.clickhouse.migrations import create_tables
from qbrixstore.event import Event
from qbrixstore.event import MetricEvent
from qbrixstore.event import MilestoneEvent
from qbrixstore.event import SelectionEvent
from qbrixstore.redis.streams import RedisStreamConsumer
from qbrixstore.redis.streams import stream_ms
from qbrixstore.config import RedisSettings
from qbrixstore.config import ClickHouseSettings
from qbrixstore.stream import topology
from qbrixstore.stream.topology import StreamSpec
from qbrixstore.stream.worker import Handler
from qbrixstore.stream.worker import StreamWorker

from tracesvc.config import TraceSettings

logger = get_logger(__name__)

CONSUMER_GROUP = "trace"

_BACKOFF_INITIAL_SEC = 0.5
_BACKOFF_MAX_SEC = 30.0


class TraceService:
    """service for persisting selection, metric and milestone events to
    clickhouse.

    every stream is consumed identically — accumulate a batch, insert it, ack
    it — so each runs on a StreamWorker and differs only in which insert it
    calls and which counter it bumps.
    """

    def __init__(self, settings: TraceSettings):
        self._settings = settings
        self._clickhouse: ClickHouseClient | None = None
        self._consumers: list[RedisStreamConsumer] = []
        self._workers: list[StreamWorker] = []
        self._stats: dict[str, dict] = defaultdict(
            lambda: {
                "selections": 0,
                "metric": 0,
                "milestones": 0,
                "last_write": 0,
            }
        )
        self._running = False
        self._ready = asyncio.Event()
        self._bootstrap: asyncio.Task | None = None

    def _consumer(
        self, spec: StreamSpec, settings: RedisSettings
    ) -> RedisStreamConsumer:
        return RedisStreamConsumer(
            spec,
            CONSUMER_GROUP,
            settings=settings,
            consumer_name=self._settings.consumer_name,
        )

    async def _start_worker(
        self, spec: StreamSpec, settings: RedisSettings, handler: Handler
    ) -> None:
        consumer = self._consumer(spec, settings)
        await consumer.connect()
        worker = StreamWorker(
            consumer,
            handler,
            batch_size=self._settings.batch_size,
            block_ms=100,
            flush_interval_sec=self._settings.flush_interval_sec,
            stop_timeout_sec=self._settings.shutdown_grace_sec,
        )
        await worker.start()
        self._consumers.append(consumer)
        self._workers.append(worker)
        logger.info("%s consumer started: %s", spec.name, self._settings.consumer_name)

    async def start(self) -> None:
        """begin consuming once clickhouse answers, without waiting for it.

        on a fresh install clickhouse is often the last thing up, so a start()
        that needed it would crash-loop the pod until it was. the streams hold
        every entry meanwhile, and no worker reads one before its table exists.
        """
        self._running = True
        self._ready.clear()
        self._bootstrap = asyncio.create_task(self._open(), name="trace-bootstrap")

    async def wait_ready(self) -> None:
        """until the ledger tables exist and every worker is consuming."""
        await self._ready.wait()

    async def _open(self) -> None:
        await self._open_ledger()
        redis_settings = RedisSettings(
            host=self._settings.redis_host,
            port=self._settings.redis_port,
            password=self._settings.redis_password,
            db=self._settings.redis_db,
        )
        await self._start_worker(
            topology.SELECTION, redis_settings, self._handle_selection
        )
        await self._start_worker(
            topology.EVENT, redis_settings, self._handle_metric_event
        )
        await self._start_worker(
            topology.MILESTONE, redis_settings, self._handle_milestone
        )
        self._ready.set()

    async def _open_ledger(self) -> None:
        """connect and create the tables, retrying with backoff until both work."""
        self._clickhouse = ClickHouseClient(
            ClickHouseSettings(
                host=self._settings.clickhouse_host,
                port=self._settings.clickhouse_port,
                user=self._settings.clickhouse_user,
                password=self._settings.clickhouse_password,
                database=self._settings.clickhouse_database,
            )
        )
        address = f"{self._settings.clickhouse_host}:{self._settings.clickhouse_port}"
        backoff = _BACKOFF_INITIAL_SEC
        waiting_since: float | None = None
        while True:
            try:
                await asyncio.to_thread(self._clickhouse.connect)
                # attention: ttl days need to be configurable, defaults to 90
                await asyncio.to_thread(create_tables, self._clickhouse.client)
                break
            except Exception as e:
                # a half-open client would leak its pool on the next connect()
                self._clickhouse.close()
                if waiting_since is None:
                    waiting_since = time.monotonic()
                    logger.warning(
                        "waiting for clickhouse at %s, retrying with backoff: %s",
                        address,
                        e,
                    )
                else:
                    logger.debug(
                        "clickhouse not ready, retrying in %.1fs: %s", backoff, e
                    )
                await asyncio.sleep(backoff)
                backoff = min(backoff * 2, _BACKOFF_MAX_SEC)

        if waiting_since is None:
            logger.info("connected to clickhouse at %s", address)
        else:
            logger.info(
                "connected to clickhouse at %s after %.0fs",
                address,
                time.monotonic() - waiting_since,
            )
        logger.info("clickhouse tables initialized")

    async def stop(self) -> None:
        self._running = False

        # the bootstrap only suspends while waiting on clickhouse; the workers
        # start without a suspension point, so a cancel never lands among them.
        if self._bootstrap is not None:
            await drain(self._bootstrap)
            self._bootstrap = None

        # each worker drains its buffer through its handler before returning.
        # that drain is the only thing between buffered rows and losing them: they
        # are memory-only, and on a single-group stream the ack has already
        # deleted them from the stream.
        #
        # concurrently, because the drains are independent and a pod's
        # termination grace has to cover them: in sequence they would cost one
        # stop timeout per stream, not one in all.
        await asyncio.gather(*(worker.stop() for worker in self._workers))
        for consumer in self._consumers:
            await consumer.close()
        self._workers = []
        self._consumers = []

        if self._clickhouse:
            self._clickhouse.close()

        logger.info("trace service stopped")

    async def _persist(
        self,
        batch: list[tuple[str, Event]],
        insert: Callable[..., None],
        counter: str,
        label: str,
        stats_key: Callable[[Event], str],
        stamped: bool = False,
    ) -> Sequence[str]:
        """insert the batch, then hand the ids back for the worker to ack.

        the worker calls this on every flush boundary, so an empty batch is
        routine rather than exceptional. a stamped stream's rows carry when
        each entry reached it, the ledger time the sealer reads by.
        """
        if not batch:
            return ()

        events = [event for _, event in batch]
        if stamped:
            insert(events, ledger_ms=[stream_ms(message_id) for message_id, _ in batch])
        else:
            insert(events)

        written_at = int(time.time() * 1000)
        for event in events:
            stats = self._stats[stats_key(event)]
            stats[counter] += 1
            stats["last_write"] = written_at

        logger.info("persisted %d %s events", len(events), label)
        return [message_id for message_id, _ in batch]

    async def _handle_selection(
        self, batch: list[tuple[str, SelectionEvent]]
    ) -> Sequence[str]:
        return await self._persist(
            batch,
            self._clickhouse.insert_selection_events,
            "selections",
            "selection",
            lambda event: f"{event.tenant_id}:{event.experiment_id}",
            stamped=True,
        )

    async def _handle_milestone(
        self, batch: list[tuple[str, MilestoneEvent]]
    ) -> Sequence[str]:
        return await self._persist(
            batch,
            self._clickhouse.insert_milestones,
            "milestones",
            "milestone",
            lambda event: f"{event.tenant_id}:milestone",
        )

    async def _handle_metric_event(
        self, batch: list[tuple[str, MetricEvent]]
    ) -> Sequence[str]:
        return await self._persist(
            batch,
            self._clickhouse.insert_metric_events,
            "metric",
            "metric",
            lambda event: f"{event.tenant_id}:metric",
            stamped=True,
        )

    def get_stats(
        self, tenant_id: str | None = None, experiment_id: str | None = None
    ) -> list[dict]:
        """get stats, optionally filtered by tenant_id and/or experiment_id."""
        if tenant_id and experiment_id:
            stats_key = f"{tenant_id}:{experiment_id}"
            stats = self._stats.get(stats_key)
            if stats:
                return [
                    {"tenant_id": tenant_id, "experiment_id": experiment_id, **stats}
                ]
            return []

        results = []
        for key, stats in self._stats.items():
            parts = key.split(":", 1)
            if len(parts) == 2:
                t_id, e_id = parts
                if tenant_id and t_id != tenant_id:
                    continue
                if experiment_id and e_id != experiment_id:
                    continue
                results.append({"tenant_id": t_id, "experiment_id": e_id, **stats})
        return results

    async def health(self) -> bool:
        if not self._ready.is_set():
            return False
        try:
            return self._clickhouse.health_check()
        except Exception:  # noqa
            return False
