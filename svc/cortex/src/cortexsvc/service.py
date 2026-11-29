from __future__ import annotations

from qbrixlog import get_logger
from qbrixstore.redis.client import RedisClient
from qbrixstore.clickhouse.client import ClickHouseClient
from qbrixstore.config import ClickHouseSettings
from qbrixstore.config import RedisSettings

from cortexsvc.config import CortexSettings
from cortexsvc.sealer import Sealer

logger = get_logger(__name__)


class CortexService:

    def __init__(self, settings: CortexSettings):
        self._settings = settings
        self._redis: RedisClient | None = None
        self._sealer: Sealer | None = None
        self._running = False

    async def start(self) -> None:
        redis_settings = RedisSettings(
            host=self._settings.redis_host,
            port=self._settings.redis_port,
            password=self._settings.redis_password,
            db=self._settings.redis_db,
        )
        self._redis = RedisClient(redis_settings)
        await self._redis.connect()
        logger.info(
            "connected to redis at %s:%s",
            self._settings.redis_host,
            self._settings.redis_port,
        )

        self._sealer = Sealer(
            self._redis,
            ClickHouseClient(
                ClickHouseSettings(
                    host=self._settings.clickhouse_host,
                    port=self._settings.clickhouse_port,
                    user=self._settings.clickhouse_user,
                    password=self._settings.clickhouse_password,
                    database=self._settings.clickhouse_database,
                )
            ),
            interval_sec=self._settings.seal_interval_sec,
            stall_sec=self._settings.ledger_stall_sec,
        )
        await self._sealer.start()

        self._running = True

    async def stop(self) -> None:
        self._running = False

        if self._sealer:
            await self._sealer.stop()

        if self._redis:
            await self._redis.close()
        logger.info("cortex service stopped")

    async def health(self) -> bool:
        try:
            await self._redis.client.ping()
            return True
        except Exception:  # noqa
            return False
