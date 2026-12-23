"""unit tests for TokenOperator and wrapper classes."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock
from unittest.mock import MagicMock

import jwt
import pytest

import proxysvc.mod.auth.operator as operator_module
from proxysvc.mod.auth.operator import TokenOperator, _UserWrapper, _APIKeyWrapper


@pytest.fixture
def token_op() -> TokenOperator:
    return TokenOperator(
        secret_key="test-jwt-secret",
        algorithm="HS256",
        access_token_expire_minutes=30,
        refresh_token_expire_days=7,
    )


def _make_user_obj(**overrides):
    """create a mock user object with attribute access."""
    defaults = {
        "id": "u-1",
        "tenant_id": "t-1",
        "email": "test@example.com",
        "role": "member",
        "plan_tier": "free",
        "is_active": True,
        "token_version": 0,
    }
    defaults.update(overrides)
    user = MagicMock()
    for k, v in defaults.items():
        setattr(user, k, v)
    return user


class TestTokenOperator:

    def test_access_token_has_correct_claims(self, token_op):
        user = _make_user_obj()
        token = token_op.create_access_token(user)

        payload = jwt.decode(
            token,
            "test-jwt-secret",
            algorithms=["HS256"],
            options={"verify_exp": False},
        )
        assert payload["sub"] == "u-1"
        assert payload["tenant_id"] == "t-1"
        assert payload["email"] == "test@example.com"
        assert payload["role"] == "member"
        assert payload["type"] == "access"
        assert "exp" in payload

    def test_refresh_token_has_correct_claims(self, token_op):
        user = _make_user_obj()
        token = token_op.create_refresh_token(user)

        payload = jwt.decode(
            token,
            "test-jwt-secret",
            algorithms=["HS256"],
            options={"verify_exp": False},
        )
        assert payload["sub"] == "u-1"
        assert payload["type"] == "refresh"
        assert payload["ver"] == 0
        assert "exp" in payload

    def test_verify_valid_token(self, token_op):
        user = _make_user_obj()
        token = token_op.create_access_token(user)

        payload = token_op.verify_token(token)
        assert payload is not None
        assert payload["sub"] == "u-1"

    def test_verify_expired_token_returns_none(self, token_op):
        # craft a token that expired in the past
        payload = {
            "sub": "u-1",
            "type": "access",
            "exp": datetime.now(timezone.utc) - timedelta(hours=1),
            "iat": datetime.now(timezone.utc) - timedelta(hours=2),
        }
        token = jwt.encode(payload, "test-jwt-secret", algorithm="HS256")

        result = token_op.verify_token(token)
        assert result is None

    def test_a_token_from_a_clock_running_ahead_still_verifies(self, token_op):
        now = datetime.now(timezone.utc)
        token = jwt.encode(
            {
                "sub": "u-1",
                "exp": now + timedelta(hours=1),
                "iat": now + timedelta(seconds=30),
            },
            "test-jwt-secret",
            algorithm="HS256",
        )

        assert token_op.verify_token(token)["sub"] == "u-1"

    @pytest.mark.parametrize("algorithm", ["none", "HS512"])
    def test_a_token_in_another_algorithm_is_refused(self, token_op, algorithm):
        token = jwt.encode(
            {"sub": "u-1", "exp": datetime.now(timezone.utc) + timedelta(hours=1)},
            None if algorithm == "none" else "test-jwt-secret",
            algorithm=algorithm,
        )

        assert token_op.verify_token(token) is None

    def test_verify_invalid_token_returns_none(self, token_op):
        result = token_op.verify_token("garbage.token.here")
        assert result is None

    def test_get_user_id_from_access_token(self, token_op):
        user = _make_user_obj()
        token = token_op.create_access_token(user)

        user_id = token_op.get_user_id_from_token(token)
        assert user_id == "u-1"

    def test_get_user_id_from_refresh_returns_none(self, token_op):
        user = _make_user_obj()
        token = token_op.create_refresh_token(user)

        user_id = token_op.get_user_id_from_token(token)
        assert user_id is None


class TestRefreshTokenVersion:

    @pytest.fixture
    def auth_op(self, monkeypatch):
        op = MagicMock()
        op.get_user_for_refresh = AsyncMock(return_value=_make_user_obj())
        monkeypatch.setattr(operator_module, "auth_operator", op)
        return op

    def _token(self, token_op, **claims):
        now = datetime.now(timezone.utc)
        payload = {
            "sub": "u-1",
            "exp": now + timedelta(days=1),
            "iat": now,
            "type": "refresh",
            **claims,
        }
        return jwt.encode(payload, "test-jwt-secret", algorithm="HS256")

    async def test_the_token_version_is_checked(self, token_op, auth_op):
        token = token_op.create_refresh_token(_make_user_obj(token_version=3))

        assert await token_op.refresh_access_token(token) is not None
        auth_op.get_user_for_refresh.assert_awaited_once_with("u-1", 3)

    async def test_a_stale_version_is_rejected(self, token_op, auth_op):
        auth_op.get_user_for_refresh.return_value = None

        assert await token_op.refresh_access_token(self._token(token_op, ver=2)) is None

    async def test_a_token_without_a_version_counts_as_version_zero(
        self, token_op, auth_op
    ):
        assert await token_op.refresh_access_token(self._token(token_op)) is not None
        auth_op.get_user_for_refresh.assert_awaited_once_with("u-1", 0)

    async def test_an_access_token_cannot_refresh(self, token_op, auth_op):
        access = token_op.create_access_token(_make_user_obj())

        assert await token_op.refresh_access_token(access) is None
        auth_op.get_user_for_refresh.assert_not_awaited()


class TestUserWrapper:

    def test_attribute_access(self):
        data = {
            "id": "u-1",
            "tenant_id": "t-1",
            "email": "user@test.com",
            "name": "Test User",
            "plan_tier": "growth",
            "role": "admin",
            "is_active": True,
            "created_at": 1000.0,
            "updated_at": 2000.0,
        }
        wrapper = _UserWrapper(data)

        assert wrapper.id == "u-1"
        assert wrapper.tenant_id == "t-1"
        assert wrapper.email == "user@test.com"
        assert wrapper.name == "Test User"
        assert wrapper.plan_tier == "growth"
        assert wrapper.role == "admin"
        assert wrapper.is_active is True
        assert wrapper.created_at == 1000.0
        assert wrapper.updated_at == 2000.0

    def test_is_active_defaults_true(self):
        data = {
            "id": "u-1",
            "tenant_id": "t-1",
            "email": "a@b.com",
            "plan_tier": "free",
            "role": "member",
        }
        wrapper = _UserWrapper(data)
        assert wrapper.is_active is True


class TestAPIKeyWrapper:

    def test_attribute_access(self):
        data = {
            "id": "key-1",
            "name": "My Key",
            "rate_limit_per_minute": 100,
            "is_active": True,
            "created_at": 1000.0,
            "last_used_at": 2000.0,
        }
        wrapper = _APIKeyWrapper(data)

        assert wrapper.id == "key-1"
        assert wrapper.name == "My Key"
        assert wrapper.rate_limit_per_minute == 100
        assert wrapper.is_active is True
        assert wrapper.created_at == 1000.0
        assert wrapper.last_used_at == 2000.0
