from __future__ import annotations

from dataclasses import dataclass

from qbrixstore.redis import Latency
from qbrixstore.redis import LatencySeries


@dataclass(frozen=True)
class Timing:
    count: int
    p50_ms: float | None
    p95_ms: float | None
    p99_ms: float | None


@dataclass(frozen=True)
class Deciding:
    without_context: Timing
    with_context: Timing


@dataclass(frozen=True)
class WorkspaceLatency:
    """how long selects on live loops took inside qbrix: the whole answer, and
    the decision within it."""

    minutes: int
    answering: Timing
    deciding: Deciding


def timing(latency: Latency) -> Timing:
    def at(q: float) -> float | None:
        value = latency.percentile_ms(q)
        return round(value, 3) if value is not None else None

    return Timing(latency.count, at(0.50), at(0.95), at(0.99))


def workspace_latency(
    minutes: int, latencies: dict[LatencySeries, Latency]
) -> WorkspaceLatency:
    return WorkspaceLatency(
        minutes=minutes,
        answering=timing(latencies[LatencySeries.ANSWER]),
        deciding=Deciding(
            without_context=timing(latencies[LatencySeries.DECIDE]),
            with_context=timing(latencies[LatencySeries.DECIDE_CONTEXT]),
        ),
    )
