import json
import subprocess
import sys

import pytest

from qbrixcore.engine import ENGINES
from qbrixcore.engine.metric import MetricType

PROXY_SELECT_TIMEOUT_MS = 1000

# runs in a fresh interpreter: a module loaded by an earlier test would hide
# one that a cold motor loads on its first select.
_COLD_SELECT = """
import asyncio
import json
import sys
import time
from unittest.mock import AsyncMock

from motorsvc import server

from qbrixcore.engine import ENGINES
from qbrixcore.engine.metric import MetricType
from qbrixcore.engine.metric import ScoreRange
from motorsvc.config import MotorSettings
from motorsvc.service import MotorService

engine, metric_type = sys.argv[1], MetricType(sys.argv[2])
resolved = ENGINES.get(engine).resolve(
    metric_type,
    score_range=ScoreRange(0.0, 1.0) if metric_type is MetricType.SCORE else None,
    context_dim=2,
)
record = {
    "id": "cycle-1",
    "pool": {
        "id": "loop-1",
        "name": "loop",
        "arms": [{"id": f"option-{i}", "name": f"option-{i}"} for i in range(3)],
    },
    "policy": resolved.policy_cls.name,
    "policy_params": dict(resolved.fixed_params),
}


async def first_select():
    service = MotorService(MotorSettings())
    await service.start()
    service._redis.get_experiment = AsyncMock(return_value=record)
    service._redis.get_params = AsyncMock(return_value=None)
    loaded = set(sys.modules)
    start = time.perf_counter()
    await service.select("tenant-1", "cycle-1", "unit-1", [0.5, 0.5], {})
    elapsed_ms = (time.perf_counter() - start) * 1000
    await service.stop()
    return sorted(set(sys.modules) - loaded), elapsed_ms


modules, elapsed_ms = asyncio.run(first_select())
print(json.dumps({"modules": modules, "elapsed_ms": elapsed_ms}))
"""


def _resolutions() -> list[tuple[str, str]]:
    return [
        (name, metric_type.value)
        for name in ENGINES.names
        for metric_type in MetricType
    ]


@pytest.mark.unit
@pytest.mark.parametrize("engine,metric_type", _resolutions())
def test_first_select_on_a_cold_motor_loads_nothing(engine, metric_type):
    """a cold motor's first select runs inside the proxy's select deadline, so
    it must not load code: loading an extension module for the first time on
    a fresh install can take longer than the whole deadline."""
    result = subprocess.run(
        [sys.executable, "-c", _COLD_SELECT, engine, metric_type],
        capture_output=True,
        text=True,
        check=True,
    )
    first = json.loads(result.stdout.strip().splitlines()[-1])

    assert first["modules"] == []
    assert first["elapsed_ms"] < PROXY_SELECT_TIMEOUT_MS
