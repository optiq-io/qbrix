import os
import pytest

from cortexsvc.config import CortexSettings


class TestCortexSettingsDefaults:
    """test default configuration values."""

    def test_default_grpc_host(self):
        # arrange & act
        settings = CortexSettings()

        # assert
        assert settings.grpc_host == "0.0.0.0"

    def test_default_grpc_port(self):
        # arrange & act
        settings = CortexSettings()

        # assert
        assert settings.grpc_port == 50052

    def test_default_redis_host(self):
        # arrange & act
        settings = CortexSettings()

        # assert
        assert settings.redis_host == "localhost"

    def test_default_redis_port(self):
        # arrange & act
        settings = CortexSettings()

        # assert
        assert settings.redis_port == 6379

    def test_default_redis_password(self):
        # arrange & act
        settings = CortexSettings()

        # assert
        assert settings.redis_password is None

    def test_default_redis_db(self):
        # arrange & act
        settings = CortexSettings()

        # assert
        assert settings.redis_db == 0


class TestCortexSettingsCustomization:
    """test custom configuration values."""

    def test_custom_grpc_settings(self):
        # arrange & act
        settings = CortexSettings(grpc_host="127.0.0.1", grpc_port=8080)

        # assert
        assert settings.grpc_host == "127.0.0.1"
        assert settings.grpc_port == 8080

    def test_custom_redis_settings(self):
        # arrange & act
        settings = CortexSettings(
            redis_host="redis.example.com",
            redis_port=6380,
            redis_password="secret123",
            redis_db=1,
        )

        # assert
        assert settings.redis_host == "redis.example.com"
        assert settings.redis_port == 6380
        assert settings.redis_password == "secret123"
        assert settings.redis_db == 1


class TestCortexSettingsEnvironmentVariables:
    """test loading from environment variables."""

    def test_load_grpc_host_from_env(self, monkeypatch):
        # arrange
        monkeypatch.setenv("CORTEX_GRPC_HOST", "192.168.1.1")

        # act
        settings = CortexSettings()

        # assert
        assert settings.grpc_host == "192.168.1.1"

    def test_load_grpc_port_from_env(self, monkeypatch):
        # arrange
        monkeypatch.setenv("CORTEX_GRPC_PORT", "9999")

        # act
        settings = CortexSettings()

        # assert
        assert settings.grpc_port == 9999

    def test_load_redis_settings_from_env(self, monkeypatch):
        # arrange
        monkeypatch.setenv("CORTEX_REDIS_HOST", "redis-prod")
        monkeypatch.setenv("CORTEX_REDIS_PORT", "6380")
        monkeypatch.setenv("CORTEX_REDIS_PASSWORD", "prod-secret")
        monkeypatch.setenv("CORTEX_REDIS_DB", "3")

        # act
        settings = CortexSettings()

        # assert
        assert settings.redis_host == "redis-prod"
        assert settings.redis_port == 6380
        assert settings.redis_password == "prod-secret"
        assert settings.redis_db == 3

    def test_env_prefix_is_cortex(self, monkeypatch):
        # arrange
        # setting without CORTEX_ prefix should not be picked up
        monkeypatch.setenv("GRPC_PORT", "7777")
        # setting with CORTEX_ prefix should be picked up
        monkeypatch.setenv("CORTEX_GRPC_PORT", "8888")

        # act
        settings = CortexSettings()

        # assert
        assert settings.grpc_port == 8888
