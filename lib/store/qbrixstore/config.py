from __future__ import annotations

import ssl
from typing import Any
from typing import Literal
from urllib.parse import quote

from pydantic import BaseModel
from pydantic_settings import BaseSettings, SettingsConfigDict

SslMode = Literal["disable", "allow", "prefer", "require", "verify-ca", "verify-full"]


def _quoted(value: str) -> str:
    return quote(value, safe="")


class PostgresSettings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="POSTGRES_")

    host: str = "localhost"
    port: int = 5432
    user: str = "qbrix"
    password: str = "qbrix"
    database: str = "qbrix"

    sslmode: SslMode = "prefer"
    ssl_ca_file: str | None = None

    pool_size: int = 20
    max_overflow: int = 30
    pool_timeout: int = 10
    pool_recycle: int = 3600
    pool_pre_ping: bool = True

    @property
    def dsn(self) -> str:
        return (
            f"postgresql+asyncpg://{_quoted(self.user)}:{_quoted(self.password)}"
            f"@{self.host}:{self.port}/{_quoted(self.database)}"
        )

    @property
    def connect_args(self) -> dict[str, Any]:
        mode = self.sslmode
        if mode == "prefer":
            return {}
        if mode in ("disable", "allow"):
            return {"ssl": mode}
        if mode == "require":
            context = ssl.create_default_context()
            context.check_hostname = False
            context.verify_mode = ssl.CERT_NONE
            return {"ssl": context}
        context = ssl.create_default_context(cafile=self.ssl_ca_file or None)
        context.check_hostname = mode == "verify-full"
        return {"ssl": context}


class RedisSettings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="REDIS_")

    host: str = "localhost"
    port: int = 6379
    username: str | None = None
    password: str | None = None
    db: int = 0

    ssl: bool = False
    ssl_ca_file: str | None = None
    ssl_verify: bool = True

    @property
    def url(self) -> str:
        user = _quoted(self.username) if self.username else ""
        secret = f":{_quoted(self.password)}" if self.password else ""
        auth = f"{user}{secret}@" if user or secret else ""
        scheme = "rediss" if self.ssl else "redis"
        return f"{scheme}://{auth}{self.host}:{self.port}/{self.db}"

    @property
    def client_kwargs(self) -> dict[str, Any]:
        if not self.ssl:
            return {}
        kwargs: dict[str, Any] = {
            "ssl_cert_reqs": "required" if self.ssl_verify else "none",
            "ssl_check_hostname": self.ssl_verify,
        }
        if self.ssl_ca_file:
            kwargs["ssl_ca_certs"] = self.ssl_ca_file
        return kwargs


class ClickHouseSettings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="CLICKHOUSE_")

    host: str = "localhost"
    port: int = 8123
    user: str = "default"
    password: str = ""
    database: str = "qbrix"

    secure: bool = False
    verify: bool = True
    ca_cert: str | None = None

    # batch settings for tracesvc
    batch_size: int = 1000
    flush_interval_sec: float = 5.0
    ttl_days: int = 90

    @property
    def connection_kwargs(self) -> dict[str, Any]:
        kwargs: dict[str, Any] = {
            "host": self.host,
            "port": self.port,
            "username": self.user,
            "password": self.password,
            "secure": self.secure,
            "verify": self.verify,
        }
        if self.ca_cert:
            kwargs["ca_cert"] = self.ca_cert
        return kwargs


class PostgresConnection(BaseModel):
    postgres_host: str = "localhost"
    postgres_port: int = 5432
    postgres_user: str = "qbrix"
    postgres_password: str = "qbrix"
    postgres_database: str = "qbrix"
    postgres_sslmode: SslMode = "prefer"
    postgres_ssl_ca_file: str | None = None

    def postgres_settings(self) -> PostgresSettings:
        return PostgresSettings(
            host=self.postgres_host,
            port=self.postgres_port,
            user=self.postgres_user,
            password=self.postgres_password,
            database=self.postgres_database,
            sslmode=self.postgres_sslmode,
            ssl_ca_file=self.postgres_ssl_ca_file,
        )


class RedisConnection(BaseModel):
    redis_host: str = "localhost"
    redis_port: int = 6379
    redis_username: str | None = None
    redis_password: str | None = None
    redis_db: int = 0
    redis_ssl: bool = False
    redis_ssl_ca_file: str | None = None
    redis_ssl_verify: bool = True

    def redis_settings(self) -> RedisSettings:
        return RedisSettings(
            host=self.redis_host,
            port=self.redis_port,
            username=self.redis_username,
            password=self.redis_password,
            db=self.redis_db,
            ssl=self.redis_ssl,
            ssl_ca_file=self.redis_ssl_ca_file,
            ssl_verify=self.redis_ssl_verify,
        )


class ClickHouseConnection(BaseModel):
    clickhouse_host: str = "localhost"
    clickhouse_port: int = 8123
    clickhouse_user: str = "default"
    clickhouse_password: str = ""
    clickhouse_database: str = "qbrix"
    clickhouse_secure: bool = False
    clickhouse_verify: bool = True
    clickhouse_ca_cert: str | None = None

    def clickhouse_settings(self) -> ClickHouseSettings:
        return ClickHouseSettings(
            host=self.clickhouse_host,
            port=self.clickhouse_port,
            user=self.clickhouse_user,
            password=self.clickhouse_password,
            database=self.clickhouse_database,
            secure=self.clickhouse_secure,
            verify=self.clickhouse_verify,
            ca_cert=self.clickhouse_ca_cert,
        )


class StoreSettings(BaseSettings):
    postgres: PostgresSettings = PostgresSettings()
    redis: RedisSettings = RedisSettings()
    clickhouse: ClickHouseSettings = ClickHouseSettings()
