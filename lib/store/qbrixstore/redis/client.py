from __future__ import annotations

import asyncio
import json
import logging
import time
from collections import Counter
from collections.abc import Mapping
from collections.abc import Sequence
from dataclasses import asdict
from dataclasses import dataclass
from dataclasses import replace
from typing import Callable

import redis.asyncio as redis
from redis.asyncio.client import Pipeline
from redis.exceptions import WatchError

from qbrixstore.config import RedisSettings
from qbrixstore.event import MilestoneEvent
from qbrixstore.redis.health import COUNTING_GAP_MS
from qbrixstore.redis.health import INTAKE_TTL_PAST_WINDOW_SEC
from qbrixstore.redis.health import Intake
from qbrixstore.redis.health import LEDGER_PROGRESS_TTL_SEC
from qbrixstore.redis.health import LOOP_CALLS_TTL_SEC
from qbrixstore.redis.health import LedgerProgress
from qbrixstore.redis.health import LoopSelectReason
from qbrixstore.redis.health import METRIC_HEALTH_DISPOSITIONS
from qbrixstore.redis.health import METRIC_HEALTH_TTL_SEC
from qbrixstore.redis.health import OUTCOME_HEALTH_TTL_SEC
from qbrixstore.redis.health import OutcomeDisposition
from qbrixstore.redis.health import OutcomeHealth
from qbrixstore.redis.health import SELECT_HEALTH_TTL_SEC
from qbrixstore.redis.health import SelectErrorReason
from qbrixstore.redis.health import SelectHealth
from qbrixstore.redis.health import SelectOutcome
from qbrixstore.redis.latency import LATENCY_TTL_SEC
from qbrixstore.redis.latency import Latency
from qbrixstore.redis.latency import LatencySeries
from qbrixstore.redis.latency import LatencySlot
from qbrixstore.redis.milestone import MilestoneCycle
from qbrixstore.redis.milestone import MilestoneState
from qbrixstore.stream import topology

logger = logging.getLogger(__name__)

_LEARNING_ATTEMPTS = 5
PROBE_TIMEOUT_SEC = 5.0

SEALER_MARK_KEY = "qbrix:sealer:sealed_up_to"
LEDGER_PROGRESS_KEY = "qbrix:ledger:progress"
FIRST_SEALS_DUE_KEY = "qbrix:milestone:first_seal_due"
COUNTING_KEY = "qbrix:health:counting"


def _stream_id(message_id: str) -> tuple[int, int]:
    ms, _, seq = message_id.partition("-")
    return int(ms), int(seq or 0)


@dataclass(frozen=True)
class Learning:
    """what an experiment or a cycle has learned: its params, how many outcomes
    or sealed decisions they include, the highest feedback stream id applied to
    them, and the ledger time below which every sealed decision is applied."""

    params: dict | None
    applied: int = 0
    last_id: str = "0-0"
    sealed_up_to: int = 0

    def includes(self, message_id: str) -> bool:
        return _stream_id(message_id) <= _stream_id(self.last_id)

    def advance(self, params: dict, message_ids: list[str]) -> Learning:
        return replace(
            self,
            params=params,
            applied=self.applied + len(message_ids),
            last_id=max([self.last_id, *message_ids], key=_stream_id),
        )

    def seal(self, params: dict, count: int, sealed_up_to: int) -> Learning:
        return replace(
            self,
            params=params,
            applied=self.applied + count,
            sealed_up_to=sealed_up_to,
        )

    @classmethod
    def decode(cls, params: str | None, record: str | None) -> Learning:
        if record is None:
            return cls(params=json.loads(params) if params is not None else None)
        fields = json.loads(record)
        return cls(
            params=json.loads(params) if params is not None else None,
            applied=fields["applied"],
            last_id=fields["last_id"],
            sealed_up_to=fields.get("sealed_up_to", 0),
        )

    def encode_record(self) -> str:
        return json.dumps(
            {
                "applied": self.applied,
                "last_id": self.last_id,
                "sealed_up_to": self.sealed_up_to,
            }
        )


Train = Callable[[dict | None, Learning], Learning | None]
StageAck = Callable[[Pipeline], None]

# a total outlives any pause a cycle is likely to sit through; each count renews it
CYCLE_DECISIONS_TTL_SEC = 400 * 24 * 60 * 60


class RedisClient:
    def __init__(self, settings: RedisSettings | None = None):
        if settings is None:
            settings = RedisSettings()
        self._settings = settings
        self._client: redis.Redis | None = None

    async def connect(self) -> None:
        # from_url builds its own ConnectionPool, so each RedisClient holds a
        # separate pool rather than sharing one process-wide.
        self._client = redis.from_url(
            self._settings.url,
            decode_responses=True,
            **self._settings.client_kwargs,
        )

    async def probe(self) -> bool:
        """one ping at startup so a wrong certificate or password is logged at
        once instead of at the first request. never raises: redis being down
        must not stop a service from starting."""
        try:
            await asyncio.wait_for(self.client.ping(), PROBE_TIMEOUT_SEC)
        except Exception as exc:
            logger.error(
                "redis at %s:%s is not answering: %s",
                self._settings.host,
                self._settings.port,
                exc,
            )
            return False
        return True

    async def close(self) -> None:
        if self._client:
            await self._client.aclose()

    @property
    def client(self) -> redis.Redis:
        if self._client is None:
            raise RuntimeError("Redis client not connected. Call connect() first.")
        return self._client

    @staticmethod
    def _param_key(tenant_id: str, experiment_id: str) -> str:
        return f"qbrix:tenant:{tenant_id}:params:{experiment_id}"

    @staticmethod
    def _learning_key(tenant_id: str, experiment_id: str) -> str:
        return f"qbrix:tenant:{tenant_id}:learning:{experiment_id}"

    @staticmethod
    def _experiment_key(tenant_id: str, experiment_id: str) -> str:
        return f"qbrix:tenant:{tenant_id}:experiment:{experiment_id}"

    @staticmethod
    def _usage_key(tenant_id: str, period_key: str) -> str:
        return f"qbrix:tenant:{tenant_id}:usage:selections:{period_key}"

    async def get_params(self, tenant_id: str, experiment_id: str) -> dict | None:
        data = await self.client.get(self._param_key(tenant_id, experiment_id))
        if data is None:
            return None
        return json.loads(data)

    async def set_params(
        self, tenant_id: str, experiment_id: str, params: dict, ttl: int | None = None
    ) -> None:
        key = self._param_key(tenant_id, experiment_id)
        await self.client.set(key, json.dumps(params), ex=ttl)

    async def read_learning(self, tenant_id: str, experiment_id: str) -> Learning:
        params, record = await self.client.mget(
            self._param_key(tenant_id, experiment_id),
            self._learning_key(tenant_id, experiment_id),
        )
        return Learning.decode(params, record)

    async def apply_learning(
        self,
        tenant_id: str,
        experiment_id: str,
        train: Train,
        ack: StageAck,
    ) -> Learning | None:
        """train on the current learning and commit the result with the ack.

        the experiment, params and learning record are watched, so a reset,
        delete or pause that lands while ``train`` runs reruns it on the fresh
        state instead of being overwritten. ``train`` returns ``None`` when
        there is nothing to write; the ack is committed either way.
        """
        experiment_key = self._experiment_key(tenant_id, experiment_id)
        param_key = self._param_key(tenant_id, experiment_id)
        learning_key = self._learning_key(tenant_id, experiment_id)

        async with self.client.pipeline(transaction=True) as pipe:
            for _ in range(_LEARNING_ATTEMPTS):
                try:
                    await pipe.watch(experiment_key, param_key, learning_key)
                    experiment, params, record = await pipe.mget(
                        experiment_key, param_key, learning_key
                    )
                    learned = train(
                        json.loads(experiment) if experiment is not None else None,
                        Learning.decode(params, record),
                    )
                    pipe.multi()
                    if learned is not None:
                        # noinspection PyAsyncCall
                        pipe.set(param_key, json.dumps(learned.params))
                        # noinspection PyAsyncCall
                        pipe.set(learning_key, learned.encode_record())
                    ack(pipe)
                    await pipe.execute()
                    return learned
                except WatchError:
                    continue
        raise WatchError(
            f"learning for {tenant_id}/{experiment_id} kept changing during "
            f"{_LEARNING_ATTEMPTS} attempts"
        )

    async def restore_learning(
        self, tenant_id: str, experiment_id: str, learning: Learning
    ) -> Learning:
        """replace the learning with ``learning`` and return what it replaced.

        watched like ``apply_learning``, so the returned learning is exactly
        the one the restore overwrote, even while cortex trains.
        """
        experiment_key = self._experiment_key(tenant_id, experiment_id)
        param_key = self._param_key(tenant_id, experiment_id)
        learning_key = self._learning_key(tenant_id, experiment_id)

        async with self.client.pipeline(transaction=True) as pipe:
            for _ in range(_LEARNING_ATTEMPTS):
                try:
                    await pipe.watch(experiment_key, param_key, learning_key)
                    params, record = await pipe.mget(param_key, learning_key)
                    replaced = Learning.decode(params, record)
                    pipe.multi()
                    if learning.params is None:
                        # noinspection PyAsyncCall
                        pipe.delete(param_key)
                    else:
                        # noinspection PyAsyncCall
                        pipe.set(param_key, json.dumps(learning.params))
                    # noinspection PyAsyncCall
                    pipe.set(learning_key, learning.encode_record())
                    await pipe.execute()
                    return replaced
                except WatchError:
                    continue
        raise WatchError(
            f"learning for {tenant_id}/{experiment_id} kept changing during "
            f"{_LEARNING_ATTEMPTS} attempts"
        )

    async def server_time_ms(self) -> int:
        seconds, micros = await self.client.time()
        return int(seconds) * 1000 + int(micros) // 1000

    async def sealer_mark(self) -> int | None:
        value = await self.client.get(SEALER_MARK_KEY)
        return int(value) if value is not None else None

    async def set_sealer_mark(
        self,
        sealed_up_to: int,
        unattributed: dict[tuple[str, str], int] | None = None,
    ) -> None:
        """move the sealer's mark, counting the slice's unattributed events per
        (tenant, metric) in the same transaction, so a repeated slice can't
        count them twice."""
        pipe = self.client.pipeline(transaction=True)
        for (tenant_id, metric_id), count in (unattributed or {}).items():
            self.stage_metric_outcomes(
                pipe, tenant_id, metric_id, {OutcomeDisposition.UNATTRIBUTED: count}
            )
        # noinspection PyAsyncCall
        pipe.set(SEALER_MARK_KEY, sealed_up_to)
        await pipe.execute()

    async def set_ledger_progress(self, progress: LedgerProgress) -> None:
        await self.client.set(
            LEDGER_PROGRESS_KEY,
            json.dumps(asdict(progress)),
            ex=LEDGER_PROGRESS_TTL_SEC,
        )

    async def ledger_progress(self) -> LedgerProgress | None:
        """how far the ledger is complete, as cortex last saw it; none when
        cortex hasn't checked recently."""
        value = await self.client.get(LEDGER_PROGRESS_KEY)
        if value is None:
            return None
        return LedgerProgress(**json.loads(value))

    @staticmethod
    def _milestone_key(tenant_id: str, cycle_id: str) -> str:
        return f"qbrix:tenant:{tenant_id}:milestone:{cycle_id}"

    @staticmethod
    def _first_call_key(tenant_id: str, loop_id: str) -> str:
        return f"qbrix:tenant:{tenant_id}:milestone:first_call:{loop_id}"

    async def milestone_states(
        self, cycles: Sequence[MilestoneCycle]
    ) -> dict[MilestoneCycle, MilestoneState]:
        """the state of each cycle that has one."""
        if not cycles:
            return {}
        values = await self.client.mget(
            [self._milestone_key(c.tenant_id, c.cycle_id) for c in cycles]
        )
        return {
            cycle: MilestoneState.decode(value)
            for cycle, value in zip(cycles, values)
            if value is not None
        }

    async def expect_first_seal(
        self, cycle: MilestoneCycle, closes_ms: int, state: MilestoneState
    ) -> None:
        """start a cycle's state, and remember when its first window closes."""
        pipe = self.client.pipeline(transaction=True)
        # noinspection PyAsyncCall
        pipe.set(self._milestone_key(cycle.tenant_id, cycle.cycle_id), state.encode())
        # noinspection PyAsyncCall
        pipe.zadd(FIRST_SEALS_DUE_KEY, {cycle.encode(): closes_ms}, nx=True)
        await pipe.execute()

    async def first_seals_due(self, until_ms: int) -> list[tuple[MilestoneCycle, int]]:
        """the cycles whose first window has closed by then, with when it did."""
        due = await self.client.zrangebyscore(
            FIRST_SEALS_DUE_KEY, "-inf", until_ms, withscores=True
        )
        return [(MilestoneCycle.decode(member), int(score)) for member, score in due]

    async def commit_milestone(
        self,
        cycle: MilestoneCycle,
        state: MilestoneState,
        event: MilestoneEvent | None = None,
    ) -> None:
        """store a cycle's state with the event it gave rise to, or neither, so
        a crash can't lose an event or emit one twice."""
        pipe = self.client.pipeline(transaction=True)
        # noinspection PyAsyncCall
        pipe.set(self._milestone_key(cycle.tenant_id, cycle.cycle_id), state.encode())
        if state.first_seal:
            # noinspection PyAsyncCall
            pipe.zrem(FIRST_SEALS_DUE_KEY, cycle.encode())
        if event is not None:
            # noinspection PyAsyncCall
            pipe.xadd(
                topology.MILESTONE.name,
                event.to_dict(),
                maxlen=topology.MILESTONE.max_len,
                approximate=True,
            )
        await pipe.execute()

    async def first_call_once(self, tenant_id: str, loop_id: str) -> bool:
        """whether this is the first call a draft has had."""
        claimed = await self.client.set(
            self._first_call_key(tenant_id, loop_id), 1, nx=True
        )
        return bool(claimed)

    async def forget_first_call(self, tenant_id: str, loop_id: str) -> None:
        await self.client.delete(self._first_call_key(tenant_id, loop_id))

    async def get_experiment(self, tenant_id: str, experiment_id: str) -> dict | None:
        data = await self.client.get(self._experiment_key(tenant_id, experiment_id))
        if data is None:
            return None
        return json.loads(data)

    async def set_experiment(
        self,
        tenant_id: str,
        experiment_id: str,
        experiment: dict,
        ttl: int | None = None,
    ) -> None:
        key = self._experiment_key(tenant_id, experiment_id)
        await self.client.set(key, json.dumps(experiment), ex=ttl)

    async def incr_selection_usage(
        self, tenant_id: str, period_key: str, ttl: int
    ) -> int:
        """atomically increment and return the per-tenant selection counter for the
        billing period, refreshing its ttl so the key expires after the period ends.
        """
        key = self._usage_key(tenant_id, period_key)
        pipe = self.client.pipeline()
        # noinspection PyAsyncCall
        pipe.incr(key)
        # noinspection PyAsyncCall
        pipe.expire(key, ttl)
        response = await pipe.execute()
        return int(response[0]) if response[0] else 0

    async def get_selection_usage(self, tenant_id: str, period_key: str) -> int:
        """read the current selection count for the period without incrementing."""
        value = await self.client.get(self._usage_key(tenant_id, period_key))
        return int(value) if value else 0

    @staticmethod
    def _select_health_key(
        tenant_id: str,
        experiment_id: str,
        minute: int,
        outcome: SelectOutcome,
        reason: SelectErrorReason | None = None,
    ) -> str:
        key = (
            f"qbrix:tenant:{tenant_id}:health:select:{experiment_id}"
            f":{minute}:{outcome.value}"
        )
        return f"{key}:{reason.value}" if reason is not None else key

    async def record_select(
        self,
        tenant_id: str,
        experiment_id: str,
        outcome: SelectOutcome,
        reason: SelectErrorReason | None = None,
        minute: int | None = None,
        window_ms: int | None = None,
        count_decision: bool = False,
    ) -> None:
        """count one select call in its minute bucket, and its reason if any.

        with the window of the metric it decides for, an answered call is also
        counted as one of the cycle's decisions. count_decision adds it to the
        cycle's total, which a cycle ending after a number of decisions reads."""
        if minute is None:
            minute = int(time.time()) // 60
        keys = [self._select_health_key(tenant_id, experiment_id, minute, outcome)]
        if reason is not None:
            keys.append(
                self._select_health_key(
                    tenant_id, experiment_id, minute, outcome, reason
                )
            )
        pipe = self.client.pipeline(transaction=False)
        for key in keys:
            # noinspection PyAsyncCall
            pipe.incr(key)
            # noinspection PyAsyncCall
            pipe.expire(key, SELECT_HEALTH_TTL_SEC)
        if outcome is SelectOutcome.ERROR:
            erroring = self._erroring_key(minute)
            # noinspection PyAsyncCall
            pipe.sadd(erroring, f"{tenant_id}:{experiment_id}")
            # noinspection PyAsyncCall
            pipe.expire(erroring, SELECT_HEALTH_TTL_SEC)
        if outcome is SelectOutcome.OK and window_ms is not None:
            intake = self._intake_key(tenant_id, experiment_id)
            # noinspection PyAsyncCall
            pipe.hincrby(intake, "decisions", 1)
            # noinspection PyAsyncCall
            pipe.hincrby(intake, "since_outcome", 1)
            # noinspection PyAsyncCall
            pipe.pexpire(intake, _intake_ttl_ms(window_ms))
        if count_decision:
            total = self._decisions_key(tenant_id, experiment_id)
            # noinspection PyAsyncCall
            pipe.incr(total)
            # noinspection PyAsyncCall
            pipe.expire(total, CYCLE_DECISIONS_TTL_SEC)
        await pipe.execute()

    @staticmethod
    def _decisions_key(tenant_id: str, experiment_id: str) -> str:
        return f"qbrix:tenant:{tenant_id}:cycle:{experiment_id}:decisions"

    async def cycle_decisions(self, tenant_id: str, experiment_id: str) -> int:
        """how many decisions the cycle has counted toward its end."""
        value = await self.client.get(self._decisions_key(tenant_id, experiment_id))
        return int(value) if value else 0

    async def forget_cycle_decisions(self, tenant_id: str, experiment_id: str) -> None:
        await self.client.delete(self._decisions_key(tenant_id, experiment_id))

    @staticmethod
    def _intake_key(tenant_id: str, experiment_id: str) -> str:
        return f"qbrix:tenant:{tenant_id}:health:intake:{experiment_id}"

    async def record_intake(
        self,
        tenant_id: str,
        experiment_id: str,
        window_ms: int,
        at_ms: int | None = None,
    ) -> None:
        """count one outcome the proxy received for a cycle, valid or not, and
        start counting decisions since it again."""
        if at_ms is None:
            at_ms = int(time.time() * 1000)
        intake = self._intake_key(tenant_id, experiment_id)
        pipe = self.client.pipeline(transaction=False)
        # noinspection PyAsyncCall
        pipe.hincrby(intake, "outcomes", 1)
        # noinspection PyAsyncCall
        pipe.hset(intake, mapping={"since_outcome": 0, "last_ms": at_ms})
        # noinspection PyAsyncCall
        pipe.pexpire(intake, _intake_ttl_ms(window_ms))
        await pipe.execute()

    def stage_intake(
        self,
        pipe: Pipeline,
        tenant_id: str,
        experiment_id: str,
        window_ms: int,
        outcomes: int,
        at_ms: int,
    ) -> None:
        """queue outcomes the sealer matched to a cycle by unit onto a caller's
        pipeline, marking its intake as arriving through the ledger."""
        intake = self._intake_key(tenant_id, experiment_id)
        # noinspection PyAsyncCall
        pipe.hincrby(intake, "outcomes", outcomes)
        # noinspection PyAsyncCall
        pipe.hset(
            intake, mapping={"since_outcome": 0, "last_ms": at_ms, "via_ledger": 1}
        )
        # noinspection PyAsyncCall
        pipe.pexpire(intake, _intake_ttl_ms(window_ms))

    async def intakes(
        self, cycles: Sequence[tuple[str, str]]
    ) -> dict[tuple[str, str], Intake]:
        """each (tenant, cycle)'s intake in one round trip; a cycle that
        received nothing in its window reads as empty."""
        pipe = self.client.pipeline(transaction=False)
        for tenant_id, experiment_id in cycles:
            # noinspection PyAsyncCall
            pipe.hgetall(self._intake_key(tenant_id, experiment_id))
        found = await pipe.execute() if cycles else []
        return {
            cycle: Intake(
                decisions=int(fields.get("decisions", 0)),
                outcomes=int(fields.get("outcomes", 0)),
                since_outcome=int(fields.get("since_outcome", 0)),
                last_outcome_ms=(
                    int(fields["last_ms"]) if "last_ms" in fields else None
                ),
                via_ledger="via_ledger" in fields,
            )
            for cycle, fields in zip(cycles, found)
        }

    @staticmethod
    def _erroring_key(minute: int) -> str:
        return f"qbrix:health:select:erroring:{minute}"

    async def erroring(
        self, window_minutes: int, now_minute: int | None = None
    ) -> set[tuple[str, str]]:
        """the (tenant, id) pairs with an error over the last ``window_minutes``
        minutes, the current one included."""
        if now_minute is None:
            now_minute = int(time.time()) // 60
        keys = [
            self._erroring_key(m)
            for m in range(now_minute - window_minutes + 1, now_minute + 1)
        ]
        members = await self.client.sunion(keys) if keys else set()
        pairs = set()
        for member in members:
            tenant_id, _, experiment_id = member.rpartition(":")
            pairs.add((tenant_id, experiment_id))
        return pairs

    @staticmethod
    def _lease_key(name: str) -> str:
        return f"qbrix:lease:{name}"

    async def acquire_lease(self, name: str, holder: str, ttl_ms: int) -> bool:
        """take the lease if nobody holds it, or renew it if ``holder`` does."""
        key = self._lease_key(name)
        if await self.client.set(key, holder, nx=True, px=ttl_ms):
            return True
        async with self.client.pipeline(transaction=True) as pipe:
            try:
                await pipe.watch(key)
                if await pipe.get(key) != holder:
                    return False
                pipe.multi()
                # noinspection PyAsyncCall
                pipe.pexpire(key, ttl_ms)
                await pipe.execute()
                return True
            except WatchError:
                return False

    async def release_lease(self, name: str, holder: str) -> None:
        """give the lease up, only if ``holder`` still holds it."""
        key = self._lease_key(name)
        async with self.client.pipeline(transaction=True) as pipe:
            try:
                await pipe.watch(key)
                if await pipe.get(key) != holder:
                    return
                pipe.multi()
                # noinspection PyAsyncCall
                pipe.delete(key)
                await pipe.execute()
            except WatchError:
                return

    async def select_health(
        self,
        tenant_id: str,
        experiment_id: str,
        window_minutes: int,
        now_minute: int | None = None,
    ) -> SelectHealth:
        """sum the select outcomes of the last ``window_minutes`` minutes,
        the current one included."""
        if now_minute is None:
            now_minute = int(time.time()) // 60
        minutes = range(now_minute - window_minutes + 1, now_minute + 1)
        slots: list[tuple[SelectOutcome, SelectErrorReason | None]] = [
            (outcome, None) for outcome in SelectOutcome
        ] + [(SelectOutcome.ERROR, reason) for reason in SelectErrorReason]
        keys = [
            self._select_health_key(tenant_id, experiment_id, m, outcome, reason)
            for m in minutes
            for outcome, reason in slots
        ]
        values = await self.client.mget(keys) if keys else []

        outcomes = {outcome: 0 for outcome in SelectOutcome}
        by_reason: dict[str, int] = {}
        for (outcome, reason), value in zip(slots * len(minutes), values):
            if not value:
                continue
            if reason is None:
                outcomes[outcome] += int(value)
            else:
                by_reason[reason.value] = by_reason.get(reason.value, 0) + int(value)

        return SelectHealth(
            ok=outcomes[SelectOutcome.OK],
            client=outcomes[SelectOutcome.CLIENT],
            error=outcomes[SelectOutcome.ERROR],
            not_found=outcomes[SelectOutcome.NOT_FOUND],
            by_reason=by_reason,
        )

    @staticmethod
    def _latency_key(tenant_id: str, series: LatencySeries, minute: int) -> str:
        return f"qbrix:tenant:{tenant_id}:latency:{series.value}:{minute}"

    async def add_latency(self, counts: Mapping[LatencySlot, int]) -> None:
        """add a replica's counts to every replica's, in one round trip."""
        pipe = self.client.pipeline(transaction=False)
        keys = set()
        for (tenant_id, series, minute, bucket), count in counts.items():
            key = self._latency_key(tenant_id, series, minute)
            keys.add(key)
            # noinspection PyAsyncCall
            pipe.hincrby(key, str(bucket), count)
        for key in keys:
            # noinspection PyAsyncCall
            pipe.expire(key, LATENCY_TTL_SEC)
        await pipe.execute()

    async def latencies(
        self, tenant_id: str, window_minutes: int, now_minute: int | None = None
    ) -> dict[LatencySeries, Latency]:
        """each series over the last ``window_minutes`` whole minutes and the
        current one so far, across every replica."""
        if now_minute is None:
            now_minute = int(time.time()) // 60
        slots = [
            (series, minute)
            for series in LatencySeries
            for minute in range(now_minute - window_minutes, now_minute + 1)
        ]
        pipe = self.client.pipeline(transaction=False)
        for series, minute in slots:
            # noinspection PyAsyncCall
            pipe.hgetall(self._latency_key(tenant_id, series, minute))
        totals: dict[LatencySeries, Counter[int]] = {
            series: Counter() for series in LatencySeries
        }
        for (series, _), row in zip(slots, await pipe.execute()):
            totals[series].update({int(b): int(n) for b, n in row.items()})
        return {series: Latency(total) for series, total in totals.items()}

    @staticmethod
    def _loop_select_key(
        tenant_id: str, loop_id: str, minute: int, reason: LoopSelectReason
    ) -> str:
        return (
            f"qbrix:tenant:{tenant_id}:health:loop_select:{loop_id}"
            f":{minute}:{reason.value}"
        )

    async def record_loop_select(
        self,
        tenant_id: str,
        loop_id: str,
        reason: LoopSelectReason,
        minute: int | None = None,
    ) -> None:
        """count one answered select call for a loop by its reason, in its
        minute, and whatever its reason in its hour."""
        if minute is None:
            minute = int(time.time()) // 60
        key = self._loop_select_key(tenant_id, loop_id, minute, reason)
        hourly = self._loop_calls_key(tenant_id, loop_id, minute // 60)
        pipe = self.client.pipeline(transaction=False)
        # noinspection PyAsyncCall
        pipe.incr(key)
        # noinspection PyAsyncCall
        pipe.expire(key, SELECT_HEALTH_TTL_SEC)
        # noinspection PyAsyncCall
        pipe.incr(hourly)
        # noinspection PyAsyncCall
        pipe.expire(hourly, LOOP_CALLS_TTL_SEC)
        await pipe.execute()

    @staticmethod
    def _loop_calls_key(tenant_id: str, loop_id: str, hour: int) -> str:
        return f"qbrix:tenant:{tenant_id}:health:loop_calls:{loop_id}:{hour}"

    async def loops_hourly_calls(
        self, tenant_id: str, loop_ids: Sequence[str], hours: Sequence[int]
    ) -> dict[str, dict[int, int]]:
        """each loop's answered select calls in each of ``hours``, counted
        since the epoch in whole hours, in one round trip."""
        slots = [(loop_id, hour) for loop_id in loop_ids for hour in hours]
        keys = [self._loop_calls_key(tenant_id, *slot) for slot in slots]
        values = await self.client.mget(keys) if keys else []
        counts: dict[str, dict[int, int]] = {
            loop_id: {hour: 0 for hour in hours} for loop_id in loop_ids
        }
        for (loop_id, hour), value in zip(slots, values):
            if value:
                counts[loop_id][hour] = int(value)
        return counts

    async def counting_since(self, now_ms: int) -> int:
        """mark that qbrix is counting calls at ``now_ms``, and return since
        when it has without a gap longer than ``COUNTING_GAP_MS``.

        written by the alert pass, which runs on one replica at a time, so
        an install that was down, or couldn't reach redis, starts again."""
        since, last = await self.client.hmget(COUNTING_KEY, "since", "last")
        if since is None or last is None or now_ms - int(last) > COUNTING_GAP_MS:
            since = now_ms
        pipe = self.client.pipeline(transaction=False)
        # noinspection PyAsyncCall
        pipe.hset(COUNTING_KEY, mapping={"since": int(since), "last": now_ms})
        # noinspection PyAsyncCall
        pipe.expire(COUNTING_KEY, LOOP_CALLS_TTL_SEC)
        await pipe.execute()
        return int(since)

    async def loop_selects(
        self,
        tenant_id: str,
        loop_id: str,
        window_minutes: int,
        now_minute: int | None = None,
    ) -> dict[str, int]:
        """a loop's answered select calls by reason over the last
        ``window_minutes`` minutes, the current one included."""
        counts = await self.loops_selects(
            tenant_id, [loop_id], window_minutes, now_minute
        )
        return counts[loop_id]

    async def loops_selects(
        self,
        tenant_id: str,
        loop_ids: Sequence[str],
        window_minutes: int,
        now_minute: int | None = None,
    ) -> dict[str, dict[str, int]]:
        """``loop_selects`` for many loops in one round trip, keyed by loop id."""
        if now_minute is None:
            now_minute = int(time.time()) // 60
        minutes = range(now_minute - window_minutes + 1, now_minute + 1)
        slots = [
            (loop_id, m, reason)
            for loop_id in loop_ids
            for m in minutes
            for reason in LoopSelectReason
        ]
        keys = [self._loop_select_key(tenant_id, *slot) for slot in slots]
        values = await self.client.mget(keys) if keys else []
        counts = {
            loop_id: {reason.value: 0 for reason in LoopSelectReason}
            for loop_id in loop_ids
        }
        for (loop_id, _, reason), value in zip(slots, values):
            if value:
                counts[loop_id][reason.value] += int(value)
        return counts

    @staticmethod
    def _outcome_health_key(
        tenant_id: str,
        experiment_id: str,
        minute: int,
        disposition: OutcomeDisposition,
    ) -> str:
        return (
            f"qbrix:tenant:{tenant_id}:health:outcome:{experiment_id}"
            f":{minute}:{disposition.value}"
        )

    @staticmethod
    def _last_arrival_key(tenant_id: str, experiment_id: str) -> str:
        return f"qbrix:tenant:{tenant_id}:health:outcome:{experiment_id}:last_arrival"

    @staticmethod
    def _invalid_outcome_key(tenant_id: str, minute: int) -> str:
        return f"qbrix:tenant:{tenant_id}:health:outcome_invalid:{minute}"

    def stage_outcomes(
        self,
        pipe: Pipeline,
        tenant_id: str,
        experiment_id: str,
        counts: dict[OutcomeDisposition, int],
        last_arrival_ms: int | None = None,
        minute: int | None = None,
    ) -> None:
        """queue outcome counts onto a caller's pipeline, so they land with
        whatever else it writes, or not at all."""
        if minute is None:
            minute = int(time.time()) // 60
        for disposition, count in counts.items():
            if count <= 0:
                continue
            key = self._outcome_health_key(
                tenant_id, experiment_id, minute, disposition
            )
            # noinspection PyAsyncCall
            pipe.incrby(key, count)
            # noinspection PyAsyncCall
            pipe.expire(key, OUTCOME_HEALTH_TTL_SEC)
        if last_arrival_ms is not None:
            # noinspection PyAsyncCall
            pipe.set(
                self._last_arrival_key(tenant_id, experiment_id),
                last_arrival_ms,
                ex=OUTCOME_HEALTH_TTL_SEC,
            )

    async def count_outcomes(
        self,
        tenant_id: str,
        experiment_id: str,
        counts: dict[OutcomeDisposition, int],
        minute: int | None = None,
    ) -> None:
        pipe = self.client.pipeline(transaction=False)
        self.stage_outcomes(pipe, tenant_id, experiment_id, counts, minute=minute)
        await pipe.execute()

    async def count_invalid_outcome(
        self, tenant_id: str, minute: int | None = None
    ) -> None:
        """count an outcome whose token failed verification. it names no
        experiment that can be trusted, so it is counted per tenant only."""
        if minute is None:
            minute = int(time.time()) // 60
        key = self._invalid_outcome_key(tenant_id, minute)
        pipe = self.client.pipeline(transaction=False)
        # noinspection PyAsyncCall
        pipe.incr(key)
        # noinspection PyAsyncCall
        pipe.expire(key, OUTCOME_HEALTH_TTL_SEC)
        await pipe.execute()

    async def invalid_outcomes(
        self, tenant_id: str, window_minutes: int, now_minute: int | None = None
    ) -> int:
        if now_minute is None:
            now_minute = int(time.time()) // 60
        keys = [
            self._invalid_outcome_key(tenant_id, m)
            for m in range(now_minute - window_minutes + 1, now_minute + 1)
        ]
        values = await self.client.mget(keys) if keys else []
        return sum(int(value) for value in values if value)

    @staticmethod
    def _metric_outcome_key(
        tenant_id: str, metric_id: str, hour: int, disposition: OutcomeDisposition
    ) -> str:
        return (
            f"qbrix:tenant:{tenant_id}:health:metric:{metric_id}"
            f":{hour}:{disposition.value}"
        )

    def stage_metric_outcomes(
        self,
        pipe: Pipeline,
        tenant_id: str,
        metric_id: str,
        counts: dict[OutcomeDisposition, int],
        hour: int | None = None,
    ) -> None:
        """queue a metric's outcome counts, by the hour, onto a caller's
        pipeline. a metric's counts cover every loop that improves it."""
        if hour is None:
            hour = int(time.time()) // 3600
        for disposition, count in counts.items():
            if count <= 0:
                continue
            key = self._metric_outcome_key(tenant_id, metric_id, hour, disposition)
            # noinspection PyAsyncCall
            pipe.incrby(key, count)
            # noinspection PyAsyncCall
            pipe.expire(key, METRIC_HEALTH_TTL_SEC)

    async def count_metric_outcomes(
        self,
        tenant_id: str,
        metric_id: str,
        counts: dict[OutcomeDisposition, int],
        hour: int | None = None,
    ) -> None:
        pipe = self.client.pipeline(transaction=False)
        self.stage_metric_outcomes(pipe, tenant_id, metric_id, counts, hour=hour)
        await pipe.execute()

    async def metric_outcomes(
        self,
        tenant_id: str,
        metric_ids: Sequence[str],
        hours: int,
        now_hour: int | None = None,
    ) -> dict[str, dict[str, int]]:
        """each metric's outcome counts by disposition over the last ``hours``
        hours, the current one included, from one read."""
        if now_hour is None:
            now_hour = int(time.time()) // 3600
        dispositions = METRIC_HEALTH_DISPOSITIONS
        span = range(now_hour - hours + 1, now_hour + 1)
        keys = [
            self._metric_outcome_key(tenant_id, metric_id, h, d)
            for metric_id in metric_ids
            for h in span
            for d in dispositions
        ]
        values = await self.client.mget(keys) if keys else []
        per_metric = len(span) * len(dispositions)
        counts = {
            metric_id: {d.value: 0 for d in dispositions} for metric_id in metric_ids
        }
        for i, value in enumerate(values):
            if value:
                metric_id = metric_ids[i // per_metric]
                name = dispositions[i % len(dispositions)].value
                counts[metric_id][name] += int(value)
        return counts

    async def outcome_health(
        self,
        tenant_id: str,
        experiment_id: str,
        window_minutes: int,
        now_minute: int | None = None,
    ) -> OutcomeHealth:
        """sum the outcome dispositions of the last ``window_minutes`` minutes,
        the current one included, with the last arrival."""
        if now_minute is None:
            now_minute = int(time.time()) // 60
        minutes = range(now_minute - window_minutes + 1, now_minute + 1)
        dispositions = list(OutcomeDisposition)
        keys = [
            self._outcome_health_key(tenant_id, experiment_id, m, disposition)
            for m in minutes
            for disposition in dispositions
        ]
        *values, last_arrival = await self.client.mget(
            *keys, self._last_arrival_key(tenant_id, experiment_id)
        )

        learned = 0
        by_reason: dict[str, int] = {}
        for disposition, value in zip(dispositions * len(minutes), values):
            if not value:
                continue
            if disposition is OutcomeDisposition.LEARNED:
                learned += int(value)
            else:
                by_reason[disposition.value] = by_reason.get(
                    disposition.value, 0
                ) + int(value)

        return OutcomeHealth(
            learned=learned,
            not_learned=sum(by_reason.values()),
            by_reason=by_reason,
            last_arrival_ms=int(last_arrival) if last_arrival is not None else None,
        )

    async def outcomes_health(
        self,
        cycles: Sequence[tuple[str, str]],
        window_minutes: int,
        dispositions: Sequence[OutcomeDisposition],
        now_minute: int | None = None,
    ) -> dict[tuple[str, str], OutcomeHealth]:
        """``outcome_health`` for many (tenant, cycle) pairs in one round trip,
        reading only ``dispositions`` and no last arrival."""
        if now_minute is None:
            now_minute = int(time.time()) // 60
        minutes = range(now_minute - window_minutes + 1, now_minute + 1)
        pipe = self.client.pipeline(transaction=False)
        for tenant_id, experiment_id in cycles:
            # noinspection PyAsyncCall
            pipe.mget(
                [
                    self._outcome_health_key(tenant_id, experiment_id, m, d)
                    for m in minutes
                    for d in dispositions
                ]
            )
        found = await pipe.execute() if cycles and dispositions else []
        healths = {}
        for cycle, values in zip(cycles, found):
            learned = 0
            by_reason: dict[str, int] = {}
            for disposition, value in zip(list(dispositions) * len(minutes), values):
                if not value:
                    continue
                if disposition is OutcomeDisposition.LEARNED:
                    learned += int(value)
                else:
                    by_reason[disposition.value] = by_reason.get(
                        disposition.value, 0
                    ) + int(value)
            healths[cycle] = OutcomeHealth(
                learned=learned,
                not_learned=sum(by_reason.values()),
                by_reason=by_reason,
            )
        return healths


def _intake_ttl_ms(window_ms: int) -> int:
    return window_ms + INTAKE_TTL_PAST_WINDOW_SEC * 1000
