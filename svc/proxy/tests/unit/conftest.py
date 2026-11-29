"""shared fixtures for proxysvc unit tests."""

from __future__ import annotations

import pytest

from proxysvc.config import ProxySettings


@pytest.fixture
def proxy_settings() -> ProxySettings:
    return ProxySettings(
        runenv="test",
        postgres_host="localhost",
        postgres_port=5432,
        postgres_user="test",
        postgres_password="test",
        postgres_database="test",
        redis_host="localhost",
        redis_port=6379,
        token_secret="test-secret-key-for-unit-tests",
        jwt_secret_key="test-jwt-secret",
        jwt_algorithm="HS256",
        jwt_access_token_expire_minutes=30,
        jwt_refresh_token_expire_days=7,
    )
