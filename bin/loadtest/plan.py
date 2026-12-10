from __future__ import annotations

import itertools
import random
import time
import uuid
from contextlib import contextmanager
from typing import Iterator

import gevent
from locust import User
from locust import between
from locust import events
from locust import task

from loadtest.client import Decision
from loadtest.client import ProxyClient
from loadtest.client import ProxyError
from loadtest.config import settings
from loadtest.setup import LoopRun
from loadtest.setup import SetupError
from loadtest.setup import check_access
from loadtest.setup import launch_loops
from loadtest.setup import random_properties
from loadtest.setup import report
from loadtest.setup import retire_all
from loadtest.setup import setup_client

# an event with only a unit is matched a minute after it arrives, and one
# matched in the last minute of its decision's window is late
UNIT_TRACK_MIN_WINDOW = 120


class Run:
    loops: list[LoopRun] = []
    started: float = 0.0
    users = itertools.count()


@contextmanager
def timed(name: str) -> Iterator[None]:
    start = time.perf_counter()
    error: Exception | None = None
    try:
        yield
    except Exception as e:
        error = e
    events.request.fire(
        request_type="http",
        name=name,
        response_time=(time.perf_counter() - start) * 1000,
        response_length=0,
        exception=error,
        context={},
    )


class LoopUser(User):
    """a visitor stream on one loop: select, and for a decision that
    converts, an outcome or a track after a delay."""

    wait_time = between(0.1, 0.5)

    def on_start(self) -> None:
        index = next(Run.users)
        keys = settings.api_keys
        self.api = ProxyClient(api_key=keys[index % len(keys)] if keys else None)
        self.loop = Run.loops[index % len(Run.loops)] if Run.loops else None

    def on_stop(self) -> None:
        self.api.close()

    @task(10)
    def select(self) -> None:
        if self.loop is None:
            return
        decision: Decision | None = None
        with timed("Select"):
            decision = self.api.select(
                self.loop.key, f"visitor-{uuid.uuid4().hex}", random_properties()
            )
        if decision is None or decision.request_id is None:
            return
        minute = int((time.monotonic() - Run.started) // 60)
        self.loop.minutes[minute][decision.option] += 1
        if random.random() < self.loop.probabilities[decision.option]:
            delay_ms = random.randint(
                settings.convert_delay_min_ms, settings.convert_delay_max_ms
            )
            gevent.spawn_later(delay_ms / 1000, self.convert, decision)

    def convert(self, decision: Decision) -> None:
        if random.random() < settings.track_share:
            with timed("Track"):
                self.track(decision)
        else:
            with timed("Outcome"):
                self.api.outcome(decision.request_id, 1)

    def track(self, decision: Decision) -> None:
        if settings.window_seconds > UNIT_TRACK_MIN_WINDOW and random.random() < 0.5:
            self.api.track(self.loop.metric, 1, unit=decision.unit)
        else:
            self.api.track(self.loop.metric, 1, decisions=decision.request_id)

    @task(1)
    def health(self) -> None:
        with timed("Health"):
            self.api.health()


@events.test_start.add_listener
def on_test_start(environment, **kwargs) -> None:  # noqa
    if Run.loops:
        return
    client = setup_client()
    launched: list[LoopRun] = []
    try:
        launch_loops(client, check_access(), launched)
        Run.loops = launched
        Run.started = time.monotonic()
    except (SetupError, ProxyError) as e:
        print(f"setup failed: {e}")
        retire_all(client, launched)
        environment.process_exit_code = 1
        gevent.spawn(environment.runner.quit)
    finally:
        client.close()


@events.test_stop.add_listener
def on_test_stop(environment, **kwargs) -> None:  # noqa
    if not Run.loops:
        return
    client = setup_client()
    try:
        report(client, Run.loops)
        print()
        retire_all(client, Run.loops)
    finally:
        client.close()
        Run.loops = []
