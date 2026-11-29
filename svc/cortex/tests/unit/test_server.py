import asyncio
import os
import signal

import pytest
from unittest.mock import AsyncMock
from unittest.mock import Mock
from unittest.mock import patch

from qbrixproto import common_pb2

from cortexsvc.config import CortexSettings
from cortexsvc.server import CortexGRPCServicer
from cortexsvc.service import CortexService


class TestCortexGRPCServicerInit:
    """test grpc servicer initialization."""

    def test_init_stores_service(self):
        # arrange
        mock_service = Mock()

        # act
        servicer = CortexGRPCServicer(mock_service)

        # assert
        assert servicer._service is mock_service


class TestCortexGRPCServicerHealth:
    """test health check rpc handler."""

    @pytest.mark.asyncio
    async def test_health_returns_serving_when_healthy(self):
        # arrange
        mock_service = AsyncMock()
        mock_service.health = AsyncMock(return_value=True)
        servicer = CortexGRPCServicer(mock_service)

        request = common_pb2.HealthCheckRequest()
        context = Mock()

        # act
        response = await servicer.Health(request, context)

        # assert
        assert response.status == common_pb2.HealthCheckResponse.SERVING

    @pytest.mark.asyncio
    async def test_health_returns_not_serving_when_unhealthy(self):
        # arrange
        mock_service = AsyncMock()
        mock_service.health = AsyncMock(return_value=False)
        servicer = CortexGRPCServicer(mock_service)

        request = common_pb2.HealthCheckRequest()
        context = Mock()

        # act
        response = await servicer.Health(request, context)

        # assert
        assert response.status == common_pb2.HealthCheckResponse.NOT_SERVING


class TestServeFunction:
    """serve() has to reach its teardown when the process is signalled.

    service.stop() is what stops the sealer and closes redis. a serve() that
    never returns from wait_for_termination() makes that unreachable.
    """

    @pytest.mark.asyncio
    async def test_sigterm_runs_teardown(self, serving):
        service, server, task = await serving(CortexSettings())

        os.kill(os.getpid(), signal.SIGTERM)
        await asyncio.wait_for(task, timeout=5)

        service.stop.assert_awaited_once()
        server.stop.assert_awaited_once_with(grace=20)

    @pytest.mark.asyncio
    async def test_sigint_runs_teardown(self, serving):
        service, server, task = await serving(CortexSettings())

        os.kill(os.getpid(), signal.SIGINT)
        await asyncio.wait_for(task, timeout=5)

        service.stop.assert_awaited_once()

    @pytest.mark.asyncio
    async def test_grpc_stops_before_the_service(self, serving):
        """in-flight rpcs must finish before their redis client is closed."""
        order = []
        service, server, task = await serving(CortexSettings())
        server.stop.side_effect = lambda grace: order.append("server")
        service.stop.side_effect = lambda: order.append("service")

        os.kill(os.getpid(), signal.SIGTERM)
        await asyncio.wait_for(task, timeout=5)

        assert order == ["server", "service"]

    @pytest.mark.asyncio
    async def test_binds_the_configured_address(self, serving):
        _, server, task = await serving(
            CortexSettings(grpc_host="0.0.0.0", grpc_port=50099)
        )

        os.kill(os.getpid(), signal.SIGTERM)
        await asyncio.wait_for(task, timeout=5)

        server.add_insecure_port.assert_called_once_with("0.0.0.0:50099")

    @pytest.mark.asyncio
    async def test_defaults_to_the_cortex_port(self, serving):
        _, server, task = await serving(None)

        os.kill(os.getpid(), signal.SIGTERM)
        await asyncio.wait_for(task, timeout=5)

        server.add_insecure_port.assert_called_once_with("0.0.0.0:50052")
