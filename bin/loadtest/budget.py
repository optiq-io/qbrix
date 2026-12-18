"""
what an app sees under load: select through the python SDK with a latency
budget, at a fixed arrival rate, and count how often qbrix answered in time
and how often the SDK fell back to the app's own option.

needs the SDK, which the workspace doesn't install:

    cd bin
    uv run --with "qbrix[http]" python -m loadtest.budget --rates 100,200,400
"""

from __future__ import annotations

import asyncio
import math
import multiprocessing
import random
import time
import uuid
from dataclasses import dataclass

import click

from .config import settings
from .setup import LoopRun
from .setup import SetupError
from .setup import check_access
from .setup import launch_loops
from .setup import random_properties
from .setup import retire_all
from .setup import setup_client

KEY_RATE_LIMIT = 100
KEY_RATE_SHARE = 0.8


@dataclass
class Step:
    rate: float
    duration: float
    warmup: float
    budget: float
    loops: list[str]
    metric: str
    keys: list[str]
    base_url: str
    conversion: float


@dataclass
class Sample:
    latency_ms: float
    fallback: bool
    lag_ms: float


async def _drive(step: Step) -> list[Sample]:
    from qbrix import AsyncQbrix
    from qbrix import Option
    from qbrix import Settings

    clients = [
        AsyncQbrix(api_key=key or None, base_url=step.base_url, max_retries=0)
        for key in step.keys
    ]
    budget = Settings(
        offline=Option(key="fallback"), timeout=step.budget, max_retries=0
    )
    samples: list[Sample] = []
    background: set[asyncio.Task] = set()
    total = int(step.rate * (step.warmup + step.duration))
    start = time.perf_counter()
    measured_from = start + step.warmup

    async def convert(client: AsyncQbrix, request_id: str) -> None:
        try:
            await client.track(step.metric, 1, decisions=request_id, timeout=2.0)
        except Exception:
            pass

    async def one(i: int, scheduled: float) -> None:
        client = clients[i % len(clients)]
        began = time.perf_counter()
        decision = await client.select(
            step.loops[i % len(step.loops)],
            {"unit": uuid.uuid4().hex, "properties": random_properties()},
            budget,
        )
        took = time.perf_counter() - began
        if scheduled >= measured_from:
            samples.append(
                Sample(
                    latency_ms=took * 1000,
                    fallback=decision.reason == "offline",
                    lag_ms=(began - scheduled) * 1000,
                )
            )
        if decision.request_id and random.random() < step.conversion:
            task = asyncio.create_task(convert(client, decision.request_id))
            background.add(task)
            task.add_done_callback(background.discard)

    pending: set[asyncio.Task] = set()
    for i in range(total):
        scheduled = start + i / step.rate
        delay = scheduled - time.perf_counter()
        if delay > 0:
            await asyncio.sleep(delay)
        task = asyncio.create_task(one(i, scheduled))
        pending.add(task)
        task.add_done_callback(pending.discard)
    await asyncio.gather(*pending, *background, return_exceptions=True)
    for client in clients:
        await client.close()
    return samples


def _worker(step: Step) -> list[Sample]:
    return asyncio.run(_drive(step))


def _percentile(values: list[float], q: float) -> float:
    if not values:
        return float("nan")
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, math.ceil(q * len(ordered)) - 1)]


def _run(step: Step, workers: int) -> dict:
    shares = [
        Step(
            rate=step.rate / workers,
            duration=step.duration,
            warmup=step.warmup,
            budget=step.budget,
            loops=step.loops,
            metric=step.metric,
            keys=step.keys[w::workers],
            base_url=step.base_url,
            conversion=step.conversion,
        )
        for w in range(workers)
    ]
    ctx = multiprocessing.get_context("spawn")
    with ctx.Pool(workers) as pool:
        samples = [s for part in pool.map(_worker, shares) for s in part]
    latencies = [s.latency_ms for s in samples]
    fallbacks = sum(s.fallback for s in samples)
    count = len(samples) or 1
    return {
        "rate": step.rate,
        "requests": len(samples),
        "achieved": len(samples) / step.duration,
        "qbrix": 1 - fallbacks / count,
        "fallback": fallbacks / count,
        "p50": _percentile(latencies, 0.50),
        "p95": _percentile(latencies, 0.95),
        "p99": _percentile(latencies, 0.99),
        "max": max(latencies, default=float("nan")),
        "lag_p99": _percentile([s.lag_ms for s in samples], 0.99),
    }


def _row(r: dict) -> str:
    return (
        f"| {r['rate']:.0f} | {r['achieved']:.0f} | {r['requests']:,} "
        f"| {r['qbrix']:.2%} | {r['fallback']:.2%} "
        f"| {r['p50']:.0f} | {r['p95']:.0f} | {r['p99']:.0f} | {r['max']:.0f} "
        f"| {r['lag_p99']:.0f} |"
    )


@click.command()
@click.option("--host", "-h", default="localhost", help="proxy host")
@click.option("--port", "-p", default=8000, type=int, help="proxy HTTP port")
@click.option("--scheme", type=click.Choice(["http", "https"]), default="http")
@click.option(
    "--rates",
    default="100,200,300,400,500",
    help="select rates to run, per second, comma-separated",
)
@click.option("--duration", "-t", default=60, type=float, help="seconds per rate")
@click.option("--warmup", default=5, type=float, help="seconds before measuring")
@click.option(
    "--budget", default=250, type=float, help="the SDK's select timeout, in ms"
)
@click.option("--loops", "-n", default=3, type=int, help="loops to launch")
@click.option("--options", default=3, type=int, help="options per loop")
@click.option(
    "--conversion",
    default=0.15,
    type=float,
    help="share of answered decisions that send a track",
)
@click.option(
    "--workers", "-w", default=4, type=int, help="generator processes, each open-loop"
)
def run(
    host: str,
    port: int,
    scheme: str,
    rates: str,
    duration: float,
    warmup: float,
    budget: float,
    loops: int,
    options: int,
    conversion: float,
    workers: int,
) -> None:
    """select through the python SDK with a latency budget at fixed rates,
    and print how many answers came from qbrix and how many from the
    fallback."""
    settings.proxy_host = host
    settings.proxy_port = port
    settings.proxy_scheme = scheme
    settings.loops = loops
    settings.options = options
    plan = [float(r) for r in rates.split(",") if r.strip()]

    try:
        access = check_access()
    except SetupError as e:
        raise click.ClickException(str(e)) from e
    keys = settings.api_keys or [""]
    if not access.dev:
        needed = math.ceil(max(plan) / (KEY_RATE_LIMIT * KEY_RATE_SHARE))
        if len(keys) < needed:
            raise click.ClickException(
                f"{max(plan):.0f} select/s needs {needed} keys in "
                "LOADTEST_API_KEY to stay under the per-key limit; a 429 "
                "would count as a fallback"
            )

    client = setup_client()
    launched: list[LoopRun] = []
    results = []
    try:
        launch_loops(client, access, launched)
        for rate in plan:
            print(f"running {rate:.0f} select/s for {duration:.0f}s")
            step = Step(
                rate=rate,
                duration=duration,
                warmup=warmup,
                budget=budget / 1000,
                loops=[loop.key for loop in launched],
                metric=launched[0].metric,
                keys=keys,
                base_url=settings.proxy_address,
                conversion=conversion,
            )
            results.append(_run(step, min(workers, len(keys))))
            print(_row(results[-1]))
    finally:
        retire_all(client, launched)
        client.close()

    print()
    print(
        f"budget {budget:.0f} ms. latency is what the app waited, in ms, "
        "fallback included. lag is how late the generator started a request."
    )
    print()
    print(
        "| target/s | achieved/s | requests | from qbrix | fallback "
        "| p50 | p95 | p99 | max | lag p99 |"
    )
    print("|---|---|---|---|---|---|---|---|---|---|")
    for r in results:
        print(_row(r))


if __name__ == "__main__":
    run()
