from __future__ import annotations

from pydantic_settings import BaseSettings


class LoadTestSettings(BaseSettings):
    proxy_host: str = "localhost"
    proxy_port: int = 8080
    proxy_scheme: str = "http"

    token: str = ""
    api_key: str = ""

    loops: int = 1
    options: int = 3
    engine: str = "spinoza"
    window_seconds: int = 60
    properties: int = 3

    conversion_min: float = 0.05
    conversion_max: float = 0.30
    convert_delay_min_ms: int = 100
    convert_delay_max_ms: int = 2000
    track_share: float = 0.3

    model_config = {"env_prefix": "LOADTEST_"}

    @property
    def proxy_address(self) -> str:
        return f"{self.proxy_scheme}://{self.proxy_host}:{self.proxy_port}"

    @property
    def api_keys(self) -> list[str]:
        return [key.strip() for key in self.api_key.split(",") if key.strip()]


settings = LoadTestSettings()
