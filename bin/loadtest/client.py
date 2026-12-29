from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import requests

from .config import settings


class ProxyError(Exception):
    def __init__(self, response: requests.Response):
        self.status = response.status_code
        try:
            body = response.json()
        except ValueError:
            body = {}
        self.code = body.get("code") if isinstance(body, dict) else None
        detail = body.get("detail") if isinstance(body, dict) else None
        request = response.request
        super().__init__(
            f"{request.method} {request.path_url}: {self.status} "
            f"{self.code or ''} {detail or response.text[:200]}".strip()
        )


@dataclass
class Decision:
    loop: str
    unit: str
    option: str
    request_id: str | None
    reason: str


class ProxyClient:
    """the proxy's HTTP API, as a member's token or a workspace key."""

    def __init__(
        self,
        *,
        token: str | None = None,
        api_key: str | None = None,
        base_url: str | None = None,
    ):
        self.base_url = (base_url or settings.proxy_address).rstrip("/")
        self.session = requests.Session()
        if token:
            self.session.headers["Authorization"] = f"Bearer {token}"
        if api_key:
            self.session.headers["X-API-Key"] = api_key

    def close(self) -> None:
        self.session.close()

    def _call(self, method: str, path: str, timeout: float = 10, **kwargs) -> Any:
        r = self.session.request(
            method, f"{self.base_url}{path}", timeout=timeout, **kwargs
        )
        if r.status_code >= 400:
            raise ProxyError(r)
        return r.json() if r.content else None

    def health(self) -> None:
        self._call("GET", "/api/health", timeout=5)

    def engines(self) -> list[dict]:
        return self._call("GET", "/api/v1/engines")["engines"]

    def status(self) -> dict:
        return self._call("GET", "/api/v1/runtime/status")

    def latency(self, minutes: int) -> dict:
        return self._call("GET", "/api/v1/runtime/latency", params={"minutes": minutes})

    def create_metric(self, name: str, semantic: str, window_seconds: int) -> dict:
        return self._call(
            "POST",
            "/api/v1/metrics",
            json={
                "name": name,
                "semantic": semantic,
                "type": "conversion",
                "window_seconds": window_seconds,
            },
        )

    def metric(self, name: str) -> dict:
        return self._call("GET", f"/api/v1/metrics/{name}")

    def create_loop(
        self,
        *,
        name: str,
        key: str,
        metric: str,
        options: list[dict],
        engine: str,
        context: list[dict] | None = None,
    ) -> dict:
        body: dict[str, Any] = {
            "name": name,
            "key": key,
            "purpose": "load test",
            "metric": metric,
            "options": options,
            "engine": engine,
        }
        if context:
            body["context"] = context
        return self._call("POST", "/api/v1/loops", json=body)

    def launch(self, loop: str) -> dict:
        return self._call("POST", f"/api/v1/loops/{loop}/launch")

    def retire(self, loop: str, reason: str) -> dict:
        return self._call(
            "POST", f"/api/v1/loops/{loop}/retire", json={"reason": reason}
        )

    def results(self, loop: str) -> dict:
        return self._call("GET", f"/api/v1/loops/{loop}/results", timeout=30)

    def select(self, loop: str, unit: str, properties: dict) -> Decision:
        data = self._call(
            "POST",
            "/api/v1/select",
            timeout=5,
            json={"loop": loop, "context": {"unit": unit, "properties": properties}},
        )
        return Decision(
            loop=loop,
            unit=unit,
            option=data["option"]["key"],
            request_id=data["request_id"],
            reason=data["reason"],
        )

    def outcome(self, request_id: str, value: float) -> dict:
        return self._call(
            "POST",
            "/api/v1/outcome",
            timeout=5,
            json={"request_id": request_id, "value": value},
        )

    def track(
        self,
        metric: str,
        value: float,
        *,
        decisions: str | None = None,
        unit: str | None = None,
    ) -> dict:
        body: dict[str, Any] = {"metric": metric, "value": value}
        if decisions:
            body["decisions"] = decisions
        if unit:
            body["unit"] = unit
        return self._call("POST", "/api/v1/track", timeout=5, json=body)
