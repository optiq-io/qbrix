"""fixtures for grpc integration tests.

wiring is duplicated from tests/integration/http/conftest.py rather than
moved to tests/integration/conftest.py — the http conftest patches session
module globals which are only needed by the http test infrastructure, and
lifting them up would make the shared conftest import proxysvc http internals.
keeping the wiring isolated avoids accidental coupling between the two suites.
"""

from __future__ import annotations

import types
from typing import Any
from typing import AsyncGenerator
from unittest.mock import AsyncMock

import pytest_asyncio
from fakeredis.aioredis import FakeRedis
from sqlalchemy.ext.asyncio import async_sessionmaker
from sqlalchemy.ext.asyncio import create_async_engine

import qbrixstore.postgres.session as _session_module
from qbrixstore.postgres.models import Base
from qbrixstore.postgres.models import Tenant
from qbrixstore.redis.client import RedisClient

from proxysvc.mod.auth.service import AuthService
from proxysvc.mod.auth.operator import init_operators
from proxysvc.config import ProxySettings
from proxysvc.core.events import EventEmitter
from proxysvc.transport.grpc.auth.context import GRPCAuthContext
from proxysvc.transport.grpc.auth.context import set_grpc_auth_context
from proxysvc.service import ProxyService
from proxysvc import edition

from svc.proxy.tests.conftest import RecordingSender


class SpyPublisher:
    """drop-in replacement for RedisStreamPublisher that records emitted events."""

    def __init__(self) -> None:
        self.events: list[Any] = []

    async def connect(self) -> None:
        pass

    async def close(self) -> None:
        pass

    async def publish(self, event: Any) -> None:
        self.events.append(event)

    async def publish_many(self, events) -> list:
        return [await self.publish(event) for event in events]


def _emitter_with_spies(selection, metric, milestone) -> EventEmitter:
    """build an EventEmitter whose streams are spy publishers."""
    from qbrixstore.config import RedisSettings

    em = EventEmitter(RedisSettings())
    em._selection = selection
    em._metric = metric
    em._milestone = milestone
    return em


def _make_test_settings() -> ProxySettings:
    return ProxySettings(
        runenv="dev",
        token_secret="test-secret-key-for-integration-tests",
        jwt_secret_key="test-jwt-secret",
        postgres_host="localhost",
        redis_host="localhost",
        motor_host="localhost",
        cortex_host="localhost",
    )


class _WiredGRPC(types.SimpleNamespace):
    """namespace giving gRPC integration tests access to all injected doubles."""


@pytest_asyncio.fixture
async def wired_grpc(monkeypatch) -> AsyncGenerator[_WiredGRPC, Any]:
    """
    build a ProxyService backed by in-memory aiosqlite + fakeredis.
    mirrors the wired_app pattern from tests/integration/http/conftest.py.

    yields a _WiredGRPC namespace with:
        svc          — underlying ProxyService
        selection_spy — SpyPublisher for selection events
        motor_mock   — AsyncMock for MotorClient
        fake_redis   — FakeRedis instance
        engine       — SQLAlchemy async engine (for teardown)
    """
    from sqlalchemy import event as sa_event

    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)

    # enforce foreign keys, as postgres does
    @sa_event.listens_for(engine.sync_engine, "connect")
    def _enable_fk(dbapi_conn, conn_record):  # type: ignore[misc]
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    factory = async_sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr(_session_module, "_engine", engine)
    monkeypatch.setattr(_session_module, "_session_factory", factory)

    # insert tenant-a
    async with _session_module.get_session() as session:
        tenant = Tenant(id="tenant-a", name="Tenant A", slug="tenant-a")
        session.add(tenant)
        await session.flush()

    fake_redis = FakeRedis(decode_responses=True)

    test_settings = _make_test_settings()
    svc = ProxyService(test_settings)

    redis_client = RedisClient()
    redis_client._client = fake_redis
    svc._redis = redis_client

    from proxysvc.core.email import EmailService

    svc._entitlements = edition.entitlements(test_settings, redis_client)
    auth_svc = AuthService(
        redis_client, EmailService(RecordingSender()), svc.entitlements
    )
    init_operators(auth_svc)

    svc._motor_client = AsyncMock()
    svc._motor_client.health = AsyncMock(return_value=True)
    svc._cortex_client = AsyncMock()
    svc._cortex_client.health = AsyncMock(return_value=True)

    selection_spy = SpyPublisher()
    metric_spy = SpyPublisher()
    milestone_spy = SpyPublisher()
    events = _emitter_with_spies(selection_spy, metric_spy, milestone_spy)
    svc._events = events

    # assemble per-domain sub-services from the injected collaborators
    svc._build_services()

    # set grpc auth context so servicer calls resolve the tenant
    set_grpc_auth_context(
        GRPCAuthContext(
            tenant_id="tenant-a",
            user_id="user-x",
            role="admin",
            scopes=["system:admin"],
        )
    )

    wired = _WiredGRPC(
        svc=svc,
        events=events,
        selection_spy=selection_spy,
        metric_spy=metric_spy,
        milestone_spy=milestone_spy,
        motor_mock=svc._motor_client,
        fake_redis=fake_redis,
        engine=engine,
    )

    yield wired

    set_grpc_auth_context(None)
    await fake_redis.aclose()
    await engine.dispose()
