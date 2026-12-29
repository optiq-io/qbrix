from __future__ import annotations

import random
import uuid
from collections import Counter
from collections import defaultdict
from dataclasses import dataclass
from dataclasses import field

from .client import ProxyClient
from .client import ProxyError
from .config import settings

PROPERTIES: list[dict] = [
    {
        "name": "device",
        "type": "categorical",
        "values": ["mobile", "desktop", "tablet"],
    },
    {"name": "region", "type": "categorical", "values": ["us", "eu", "apac"]},
    {"name": "plan", "type": "categorical", "values": ["free", "pro", "enterprise"]},
    {"name": "returning", "type": "boolean"},
    {"name": "basket", "type": "numeric", "min": 0, "max": 500},
]


class SetupError(Exception):
    pass


@dataclass
class Access:
    dev: bool
    engine: dict


@dataclass
class LoopRun:
    key: str
    metric: str
    engine: str
    probabilities: dict[str, float]
    minutes: dict[int, Counter] = field(default_factory=lambda: defaultdict(Counter))

    @property
    def best(self) -> str:
        return max(self.probabilities, key=self.probabilities.__getitem__)


def setup_client() -> ProxyClient:
    return ProxyClient(token=settings.token or None)


def check_access() -> Access:
    """tell dev mode from a real install, and fail before any traffic when
    a real install is missing what setup or traffic needs."""
    anonymous = ProxyClient()
    try:
        anonymous.engines()
        dev = True
    except ProxyError as e:
        if e.status != 401:
            raise SetupError(str(e)) from e
        dev = False
    except OSError as e:
        raise SetupError(f"no proxy at {settings.proxy_address}: {e}") from e
    finally:
        anonymous.close()

    if not dev:
        if not settings.token:
            raise SetupError(
                "LOADTEST_TOKEN is not set: creating and launching loops needs a "
                "member's access token (POST /api/auth/login)"
            )
        if not settings.api_keys:
            raise SetupError(
                "LOADTEST_API_KEY is not set: select, outcome and track need a "
                "workspace key, or several separated by commas"
            )

    client = setup_client()
    try:
        engines = {engine["name"]: engine for engine in client.engines()}
    except ProxyError as e:
        raise SetupError(f"LOADTEST_TOKEN was refused: {e}") from e
    finally:
        client.close()

    name = settings.engine.split(":")[0]
    if name not in engines:
        raise SetupError(
            f"no engine {settings.engine!r}: this install runs " f"{', '.join(engines)}"
        )
    engine = engines[name]
    if engine["needs_context"] and settings.properties < 1:
        raise SetupError(f"{name} learns from context: pass --properties 1 or more")
    if not 0 <= settings.properties <= len(PROPERTIES):
        raise SetupError(f"--properties is 0 to {len(PROPERTIES)}")
    return Access(dev=dev, engine=engine)


def random_properties() -> dict:
    properties: dict = {}
    for prop in PROPERTIES[: settings.properties]:
        if prop["type"] == "categorical":
            properties[prop["name"]] = random.choice(prop["values"])
        elif prop["type"] == "boolean":
            properties[prop["name"]] = random.random() < 0.5
        else:
            properties[prop["name"]] = random.randint(prop["min"], prop["max"])
    return properties


def ensure_metric(client: ProxyClient) -> str:
    """one metric per window, reused across runs: a metric a loop has used
    can't be deleted."""
    name = f"loadtest.conversion.{settings.window_seconds}s"
    try:
        client.create_metric(
            name,
            semantic="A simulated visitor converts, sent by the load test.",
            window_seconds=settings.window_seconds,
        )
        return name
    except ProxyError as e:
        if e.code != "METRIC_NAME_TAKEN":
            raise
    metric = client.metric(name)
    if (
        metric["type"] != "conversion"
        or metric["window_seconds"] != settings.window_seconds
    ):
        raise SetupError(
            f"the metric {name!r} exists as a {metric['type']} with a "
            f"{metric['window_seconds']}s window"
        )
    return name


def hidden_probabilities(options: list[str]) -> dict[str, float]:
    lo, hi = settings.conversion_min, settings.conversion_max
    steps = max(len(options) - 1, 1)
    probabilities = [lo + (hi - lo) * i / steps for i in range(len(options))]
    random.shuffle(probabilities)
    return dict(zip(options, probabilities))


def launch_loops(client: ProxyClient, access: Access, loops: list[LoopRun]) -> None:
    metric = ensure_metric(client)
    context = (
        PROPERTIES[: settings.properties] if access.engine["needs_context"] else None
    )
    suffix = uuid.uuid4().hex[:6]
    options = [f"option-{j + 1}" for j in range(settings.options)]
    for i in range(settings.loops):
        key = f"loadtest-{suffix}-{i + 1}"
        client.create_loop(
            name=f"Load test {suffix} {i + 1}",
            key=key,
            metric=metric,
            options=[
                {"name": f"Option {j + 1}", "key": o} for j, o in enumerate(options)
            ],
            engine=settings.engine,
            context=context,
        )
        client.launch(key)
        run = LoopRun(
            key=key,
            metric=metric,
            engine=settings.engine,
            probabilities=hidden_probabilities(options),
        )
        loops.append(run)
        hidden = ", ".join(f"{o} {p:.2f}" for o, p in run.probabilities.items())
        print(f"launched {key} on {settings.engine}, metric {metric}: {hidden}")


def _share(counts: Counter, option: str) -> str:
    total = sum(counts.values())
    return f"{counts[option] / total:.0%}" if total else "-"


def report(client: ProxyClient, loops: list[LoopRun]) -> None:
    print("\n== results ==")
    for loop in loops:
        first = loop.minutes.get(0, Counter())
        last_minute = max(loop.minutes, default=0)
        last = loop.minutes.get(last_minute, Counter())
        print(f"\n{loop.key} ({loop.engine}), metric {loop.metric}")
        try:
            results = client.results(loop.key)
        except ProxyError as e:
            print(f"  results unavailable: {e}")
            results = None
        served = {}
        if results and results.get("share"):
            served = {o["key"]: o for o in results["share"]["options"]}
        print(
            f"  {'option':<12}{'hidden':>8}{'first min':>11}"
            f"{'last min':>10}{'decisions':>11}{'sealed':>8}{'waiting':>9}"
        )
        for option, probability in loop.probabilities.items():
            row = served.get(option, {})
            mark = "*" if option == loop.best else " "
            print(
                f" {mark}{option:<12}{probability:>8.2f}{_share(first, option):>11}"
                f"{_share(last, option):>10}{row.get('decisions', '-'):>11}"
                f"{row.get('sealed', '-'):>8}{row.get('waiting', '-'):>9}"
            )
        if last_minute == 0:
            print("  the run lasted under two minutes: no last minute to compare")
        if results:
            health = results["health"]
            outcomes = health["outcomes"]
            print(
                f"  outcomes: learned {outcomes['learned']}, late {outcomes['late']}, "
                f"duplicate {outcomes['duplicate']}, invalid {outcomes['invalid']}; "
                f"failed decisions {health['decision_errors']}; "
                f"last learned {health['last_learned_at'] or 'never'}"
            )
    try:
        learning = client.status()["learning"]
        lag = learning["lag_ms"]
        print(
            f"\nlearning: {'behind' if learning['behind'] else 'keeping up'}, "
            f"ledger lag {'unknown' if lag is None else f'{lag} ms'}"
        )
    except ProxyError as e:
        print(f"\nlearning status unavailable: {e}")
    try:
        latency = client.latency(minutes=5)
        print("\ninside qbrix, last 5 minutes (ms):")
        for name, timing in (
            ("answering", latency["answering"]),
            ("deciding", latency["deciding"]["without_context"]),
            ("deciding with context", latency["deciding"]["with_context"]),
        ):
            if timing["count"]:
                print(
                    f"  {name:<22} p50 {timing['p50_ms']}, p95 {timing['p95_ms']}, "
                    f"p99 {timing['p99_ms']} over {timing['count']}"
                )
    except ProxyError as e:
        print(f"\nlatency unavailable: {e}")


def retire_all(client: ProxyClient, loops: list[LoopRun]) -> None:
    for loop in loops:
        try:
            client.retire(loop.key, reason="the load test finished")
            print(f"retired {loop.key}")
        except ProxyError as e:
            print(f"failed to retire {loop.key}: {e}")
