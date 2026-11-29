import pytest
from unittest.mock import Mock
from unittest.mock import patch

from cortexsvc.config import CortexSettings
from cortexsvc.service import CortexService


@pytest.fixture(autouse=True)
def ledger_down():
    """clickhouse unreachable: the sealer retries in the background, and
    nothing else in cortex may notice."""
    clickhouse = Mock()
    clickhouse.connect.side_effect = ConnectionError("clickhouse is down")
    with patch("cortexsvc.service.ClickHouseClient", return_value=clickhouse):
        yield clickhouse


@pytest.fixture
def redis(mock_redis_client):
    with patch("cortexsvc.service.RedisClient", return_value=mock_redis_client):
        yield mock_redis_client


class TestLedgerDown:
    @pytest.mark.asyncio
    async def test_cortex_starts_and_stops_while_the_ledger_is_down(self, redis):
        service = CortexService(CortexSettings())

        await service.start()

        assert service._running is True
        assert await service.health() is True

        await service.stop()


class TestCortexServiceInit:
    def test_init_stores_settings(self):
        settings = CortexSettings(redis_host="test-redis", redis_port=6380)

        service = CortexService(settings)

        assert service._settings is settings
        assert service._redis is None
        assert service._sealer is None
        assert service._running is False


class TestCortexServiceLifecycle:
    @pytest.mark.asyncio
    async def test_start_connects_to_redis_and_starts_the_sealer(self, redis):
        service = CortexService(CortexSettings())

        await service.start()

        redis.connect.assert_called_once()
        assert service._redis is redis
        assert service._sealer is not None
        assert service._running is True

        await service.stop()

    @pytest.mark.asyncio
    async def test_stop_closes_redis(self, redis):
        service = CortexService(CortexSettings())
        await service.start()

        await service.stop()

        assert service._running is False
        redis.close.assert_called_once()


class TestCortexServiceHealth:
    @pytest.mark.asyncio
    async def test_health_returns_true_when_redis_is_reachable(self, redis):
        service = CortexService(CortexSettings())
        await service.start()
        redis.client.ping.return_value = True

        assert await service.health() is True

        await service.stop()

    @pytest.mark.asyncio
    async def test_health_returns_false_when_redis_is_unreachable(self, redis):
        service = CortexService(CortexSettings())
        await service.start()
        redis.client.ping.side_effect = Exception("connection error")

        assert await service.health() is False

        await service.stop()
