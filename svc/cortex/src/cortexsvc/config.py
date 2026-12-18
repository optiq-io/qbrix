from pydantic_settings import SettingsConfigDict

from qbrixruntime.config import GrpcSettings
from qbrixstore.config import ClickHouseConnection
from qbrixstore.config import RedisConnection


class CortexSettings(GrpcSettings, RedisConnection, ClickHouseConnection):

    model_config = SettingsConfigDict(env_prefix="CORTEX_")

    grpc_port: int = 50052

    seal_interval_sec: float = 10.0
    ledger_stall_sec: float = 60.0
