"""the served grpc server maps domain errors to status codes, and serves only
the request path.

the interceptor's mapping is pinned in isolation elsewhere; these drive the
server `proxysvc.cli` actually builds, over a real channel.
"""

from __future__ import annotations

import asyncio
import socket
from types import SimpleNamespace
from unittest.mock import AsyncMock
from unittest.mock import MagicMock

import grpc
import pytest

from qbrixproto import loop_pb2
from qbrixproto import loop_pb2_grpc

from proxysvc.cli import build_grpc_server
from proxysvc.core.error import CycleNotFoundError
from proxysvc.core.error import LoopNotFoundError


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture
async def served(proxy_settings):
    proxy_service = MagicMock()
    proxy_service.select_loop = AsyncMock()
    runtime = SimpleNamespace(proxy_service=proxy_service, auth_service=MagicMock())
    settings = proxy_settings.model_copy(
        update={"runenv": "dev", "grpc_host": "127.0.0.1", "grpc_port": _free_port()}
    )
    server = build_grpc_server(settings, runtime)
    await server.start()
    channel = grpc.aio.insecure_channel(f"127.0.0.1:{settings.grpc_port}")
    yield SimpleNamespace(proxy_service=proxy_service, channel=channel)
    await channel.close()
    await server.stop(grace=None)


async def test_domain_error_reaches_the_client_as_its_status(served):
    served.proxy_service.select_loop.side_effect = LoopNotFoundError("checkout")
    stub = loop_pb2_grpc.LoopServiceStub(served.channel)

    with pytest.raises(grpc.aio.AioRpcError) as caught:
        await stub.Select(loop_pb2.SelectRequest(loop="checkout"))

    assert caught.value.code() == grpc.StatusCode.NOT_FOUND


async def test_no_auth_service_is_served(served):
    call = served.channel.unary_unary("/qbrix.auth.AuthService/RegisterUser")

    with pytest.raises(grpc.aio.AioRpcError) as caught:
        await call(b"")

    assert caught.value.code() == grpc.StatusCode.UNIMPLEMENTED


async def test_a_live_select_is_timed_for_its_workspace(served):
    served.proxy_service.select_loop.return_value = {
        "option": {"key": "a", "name": "A", "config": {}},
        "request_id": "r1",
        "reason": "live",
        "metric": "purchase",
        "window_seconds": 60,
    }
    stub = loop_pb2_grpc.LoopServiceStub(served.channel)

    await stub.Select(loop_pb2.SelectRequest(loop="checkout"))

    (tenant_id, seconds), _ = served.proxy_service.record_answer.call_args
    assert tenant_id == "dev-tenant"
    assert seconds > 0


@pytest.mark.parametrize(
    "error,counted",
    [
        (LoopNotFoundError("checkout"), False),
        (CycleNotFoundError("cycle-1"), True),
        (RuntimeError("motor"), True),
    ],
)
async def test_a_failed_select_is_timed_when_the_failure_is_qbrixs(
    served, error, counted
):
    served.proxy_service.select_loop.side_effect = error
    stub = loop_pb2_grpc.LoopServiceStub(served.channel)

    with pytest.raises(grpc.aio.AioRpcError):
        await stub.Select(loop_pb2.SelectRequest(loop="checkout"))

    assert served.proxy_service.record_answer.called is counted


async def _never(*_, **__):
    await asyncio.Event().wait()


async def test_a_select_past_the_clients_deadline_is_timed(served):
    recorded = asyncio.Event()
    served.proxy_service.record_answer.side_effect = lambda *_: recorded.set()
    served.proxy_service.select_loop.side_effect = _never
    stub = loop_pb2_grpc.LoopServiceStub(served.channel)

    with pytest.raises(grpc.aio.AioRpcError):
        await stub.Select(loop_pb2.SelectRequest(loop="checkout"), timeout=0.1)

    await asyncio.wait_for(recorded.wait(), 2)
    (_, seconds), _ = served.proxy_service.record_answer.call_args
    assert seconds > 0.05
