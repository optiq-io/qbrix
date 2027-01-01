from __future__ import annotations

import asyncio
from datetime import datetime
from datetime import timezone
from uuid import uuid4

from qbrixlog import get_logger
from qbrixstore.postgres.session import get_session
from qbrixstore.redis.client import RedisClient
from qbrixruntime.task import drain

from proxysvc.mod.loop.control import due
from proxysvc.mod.loop.repository import open_controls
from proxysvc.mod.loop.service import LoopService

logger = get_logger(__name__)

LEASE = "cycle"
LEASE_MS = 60_000
INTERVAL_SEC = 5.0


class CycleWatch:
    """ends what cycles were started to end: set chances whose time has come or
    whose decisions are counted.

    every replica runs one, and the replica holding the lease passes. select
    stops drawing on a time by its own clock; the watch records the end, and is
    what ends a count.
    """

    def __init__(
        self,
        redis: RedisClient,
        loops: LoopService,
        *,
        interval_sec: float = INTERVAL_SEC,
    ):
        self._redis = redis
        self._loops = loops
        self._interval_sec = interval_sec
        self._holder = uuid4().hex
        self._task: asyncio.Task | None = None

    async def start(self) -> None:
        self._task = asyncio.create_task(self._run(), name="cycle-watch")

    async def stop(self) -> None:
        if self._task:
            await drain(self._task)
            self._task = None
            await self._redis.release_lease(LEASE, self._holder)

    async def _run(self) -> None:
        while True:
            try:
                await self.run_once()
            except Exception as e:
                logger.error("cycle pass failed: %s", e)
            await asyncio.sleep(self._interval_sec)

    async def run_once(self, now: datetime | None = None) -> None:
        if not await self._redis.acquire_lease(LEASE, self._holder, LEASE_MS):
            return
        now = now or datetime.now(timezone.utc)
        async with get_session() as session:
            cycles = await open_controls(session)
        for tenant_id, loop_id, cycle_id, controls in cycles:
            try:
                await self._pass(tenant_id, loop_id, cycle_id, controls, now)
            except Exception as e:
                logger.error("ending the controls of cycle %s failed: %s", cycle_id, e)

    async def _pass(
        self,
        tenant_id: str,
        loop_id: str,
        cycle_id: str,
        controls: dict,
        now: datetime,
    ) -> None:
        chances = controls.get("chances")
        if chances is None or chances["ended_at"] is not None:
            return
        decisions = (
            await self._redis.cycle_decisions(tenant_id, cycle_id)
            if chances["decisions"] is not None
            else 0
        )
        ended_by = due(chances, now, decisions)
        if ended_by is None:
            return
        await self._loops.end_chances(tenant_id, loop_id, cycle_id, ended_by, now=now)
        logger.info("set chances ended by %s on loop %s", ended_by, loop_id)
