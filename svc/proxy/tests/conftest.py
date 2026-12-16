import os
import time
from pathlib import Path
from types import SimpleNamespace

# the suite runs as the cloud edition unless the caller picks otherwise, so
# `PROXY_EE_ENABLED=false pytest` exercises the oss edition. set before
# proxysvc.config is imported, since the http app mounts routers off it.
os.environ.setdefault("PROXY_EE_ENABLED", "true")
os.environ.setdefault("PROXY_CLICKHOUSE_HOST", "localhost")
# the suite's baseline is the cloud's open signup; the self-host modes have
# their own tests, which set the mode themselves.
os.environ.setdefault("PROXY_SIGNUP_MODE", "open")
# the repository holds the docs the image ships at /app/docs
os.environ.setdefault("PROXY_DOCS_PATH", str(Path(__file__).resolve().parents[3]))

import pytest


class RecordingSender:
    """an email sender that delivers nowhere but counts as configured.

    the distinction matters: an unconfigured deployment auto-verifies new
    accounts, so a test that wants the verification flow needs a sender that
    reports itself enabled.
    """

    enabled = True

    def __init__(self):
        self.sent: list[tuple[str, str, str]] = []

    async def send(self, to: str, subject: str, html: str) -> None:
        self.sent.append((to, subject, html))


@pytest.fixture
def recording_sender() -> RecordingSender:
    return RecordingSender()


@pytest.fixture
def pinned_limiter_clock(monkeypatch) -> float:
    """hold the auth service's clock still for the whole test.

    its limiters count per fixed minute, so a test that loops up to a
    per-minute limit would otherwise start a fresh count whenever the loop
    crosses a minute boundary. pinned halfway into a window, so the
    Retry-After it reports is deterministic too.
    """
    import proxysvc.mod.auth.service as service_module

    now = float(int(time.time()) // 60 * 60 + 30)
    monkeypatch.setattr(service_module, "time", SimpleNamespace(time=lambda: now))
    return now
