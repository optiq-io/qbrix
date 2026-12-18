from pydantic_settings import SettingsConfigDict

from qbrixruntime.config import GrpcSettings
from qbrixstore.config import ClickHouseConnection
from qbrixstore.config import RedisConnection


class TraceSettings(GrpcSettings, RedisConnection, ClickHouseConnection):

    model_config = SettingsConfigDict(env_prefix="TRACE_")

    grpc_port: int = 50053

    consumer_name: str = "worker-0"

    batch_size: int = 500
    flush_interval_sec: float = 5.0
