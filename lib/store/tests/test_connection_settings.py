from __future__ import annotations

import ssl
from unittest.mock import MagicMock

import pytest

from qbrixstore.clickhouse.client import ClickHouseClient
from qbrixstore.config import ClickHouseConnection
from qbrixstore.config import ClickHouseSettings
from qbrixstore.config import PostgresConnection
from qbrixstore.config import PostgresSettings
from qbrixstore.config import RedisConnection
from qbrixstore.config import RedisSettings

pytestmark = pytest.mark.unit


class TestPostgresDsn:
    def test_plain(self):
        settings = PostgresSettings(host="db", user="u", password="p", database="d")
        assert settings.dsn == "postgresql+asyncpg://u:p@db:5432/d"

    def test_credentials_are_encoded(self):
        settings = PostgresSettings(user="a@b", password="p:/?#@%w")
        assert settings.dsn.startswith(
            "postgresql+asyncpg://a%40b:p%3A%2F%3F%23%40%25w@"
        )


class TestPostgresSslMode:
    def test_prefer_passes_nothing(self):
        assert PostgresSettings(sslmode="prefer").connect_args == {}

    @pytest.mark.parametrize("mode", ["disable", "allow"])
    def test_driver_modes_pass_through(self, mode):
        assert PostgresSettings(sslmode=mode).connect_args == {"ssl": mode}

    def test_require_encrypts_without_verifying(self):
        context = PostgresSettings(sslmode="require").connect_args["ssl"]
        assert context.verify_mode == ssl.CERT_NONE
        assert context.check_hostname is False

    def test_verify_ca_checks_the_chain_not_the_name(self):
        context = PostgresSettings(sslmode="verify-ca").connect_args["ssl"]
        assert context.verify_mode == ssl.CERT_REQUIRED
        assert context.check_hostname is False

    def test_verify_full_checks_the_name_too(self):
        context = PostgresSettings(sslmode="verify-full").connect_args["ssl"]
        assert context.verify_mode == ssl.CERT_REQUIRED
        assert context.check_hostname is True

    def test_unknown_mode_is_rejected(self):
        with pytest.raises(ValueError):
            PostgresSettings(sslmode="strict")

    def test_missing_ca_file_fails_loudly(self):
        with pytest.raises(FileNotFoundError):
            PostgresSettings(
                sslmode="verify-full", ssl_ca_file="/nonexistent/ca.pem"
            ).connect_args


class TestRedisUrl:
    def test_plain(self):
        assert RedisSettings(host="r").url == "redis://r:6379/0"

    def test_password_only(self):
        assert RedisSettings(host="r", password="p").url == "redis://:p@r:6379/0"

    def test_username_and_password_are_encoded(self):
        settings = RedisSettings(host="r", username="u@x", password="p/w:#")
        assert settings.url == "redis://u%40x:p%2Fw%3A%23@r:6379/0"

    def test_ssl_uses_rediss(self):
        assert RedisSettings(host="r", ssl=True).url == "rediss://r:6379/0"

    def test_no_client_kwargs_without_ssl(self):
        assert RedisSettings(ssl_ca_file="/ca.pem").client_kwargs == {}

    def test_ssl_verifies_by_default(self):
        assert RedisSettings(ssl=True).client_kwargs == {
            "ssl_cert_reqs": "required",
            "ssl_check_hostname": True,
        }

    def test_ssl_ca_file_and_no_verify(self):
        kwargs = RedisSettings(
            ssl=True, ssl_ca_file="/ca.pem", ssl_verify=False
        ).client_kwargs
        assert kwargs == {
            "ssl_cert_reqs": "none",
            "ssl_check_hostname": False,
            "ssl_ca_certs": "/ca.pem",
        }


class TestClickHouseKwargs:
    def test_defaults_are_plain_http(self):
        kwargs = ClickHouseSettings().connection_kwargs
        assert kwargs["secure"] is False
        assert kwargs["verify"] is True
        assert "ca_cert" not in kwargs

    def test_secure_with_ca(self):
        kwargs = ClickHouseSettings(
            port=8443, secure=True, verify=False, ca_cert="/ca.pem"
        ).connection_kwargs
        assert kwargs["secure"] is True
        assert kwargs["verify"] is False
        assert kwargs["ca_cert"] == "/ca.pem"
        assert kwargs["port"] == 8443


class TestClickHouseConnect:
    @pytest.fixture
    def get_client(self, monkeypatch):
        mock = MagicMock()
        monkeypatch.setattr("clickhouse_connect.get_client", mock)
        return mock

    def test_secure_flags_reach_both_connections(self, get_client):
        settings = ClickHouseSettings(secure=True, ca_cert="/ca.pem")
        ClickHouseClient(settings).connect()
        assert get_client.call_count == 2
        for call in get_client.call_args_list:
            assert call.kwargs["secure"] is True
            assert call.kwargs["ca_cert"] == "/ca.pem"

    def test_existing_database_is_not_created(self, get_client):
        get_client.return_value.command.return_value = 1
        ClickHouseClient(ClickHouseSettings()).connect()
        statements = [c.args[0] for c in get_client.return_value.command.call_args_list]
        assert not any("CREATE DATABASE" in s for s in statements)

    def test_missing_database_is_created(self, get_client):
        get_client.return_value.command.return_value = 0
        ClickHouseClient(ClickHouseSettings()).connect()
        statements = [c.args[0] for c in get_client.return_value.command.call_args_list]
        assert any("CREATE DATABASE" in s for s in statements)


class TestServiceConnections:
    def test_flat_fields_build_the_store_settings(self):
        redis = RedisConnection(
            redis_host="r",
            redis_username="u",
            redis_password="p",
            redis_ssl=True,
            redis_ssl_ca_file="/ca.pem",
            redis_ssl_verify=False,
        ).redis_settings()
        assert (redis.host, redis.username, redis.password) == ("r", "u", "p")
        assert redis.ssl and not redis.ssl_verify and redis.ssl_ca_file == "/ca.pem"

        postgres = PostgresConnection(
            postgres_sslmode="verify-full", postgres_ssl_ca_file="/ca.pem"
        ).postgres_settings()
        assert postgres.sslmode == "verify-full"

        clickhouse = ClickHouseConnection(
            clickhouse_secure=True, clickhouse_verify=False, clickhouse_ca_cert="/c"
        ).clickhouse_settings()
        assert clickhouse.secure and not clickhouse.verify
        assert clickhouse.ca_cert == "/c"

    def test_service_prefix_reads_the_new_variables(self, monkeypatch):
        from cortexsvc.config import CortexSettings

        monkeypatch.setenv("CORTEX_REDIS_SSL", "true")
        monkeypatch.setenv("CORTEX_REDIS_USERNAME", "svc")
        monkeypatch.setenv("CORTEX_CLICKHOUSE_SECURE", "true")
        settings = CortexSettings()
        assert settings.redis_settings().url.startswith("rediss://svc@")
        assert settings.clickhouse_settings().secure is True


class TestRedisProbe:
    async def test_a_failing_ping_is_logged_not_raised(self, caplog):
        from qbrixstore.redis.client import RedisClient

        client = RedisClient(RedisSettings(host="r", port=1))
        client._client = MagicMock()
        client._client.ping = MagicMock(side_effect=ConnectionError("bad certificate"))

        assert await client.probe() is False
        assert "redis at r:1 is not answering: bad certificate" in caplog.text

    async def test_an_answering_redis_passes(self):
        from unittest.mock import AsyncMock

        from qbrixstore.redis.client import RedisClient

        client = RedisClient(RedisSettings())
        client._client = MagicMock()
        client._client.ping = AsyncMock(return_value=True)

        assert await client.probe() is True
