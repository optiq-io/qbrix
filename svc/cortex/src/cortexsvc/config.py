from pydantic_settings import SettingsConfigDict

from qbrixruntime.config import GrpcSettings


class CortexSettings(GrpcSettings):

    model_config = SettingsConfigDict(env_prefix="CORTEX_")

    grpc_port: int = 50052

    redis_host: str = "localhost"
    redis_port: int = 6379
    redis_password: str | None = None
    redis_db: int = 0

    clickhouse_host: str = "localhost"
    clickhouse_port: int = 8123
    clickhouse_user: str = "default"
    clickhouse_password: str = ""
    clickhouse_database: str = "qbrix"

    seal_interval_sec: float = 10.0
    ledger_stall_sec: float = 60.0
