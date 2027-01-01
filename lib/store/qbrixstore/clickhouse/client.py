from __future__ import annotations

import json
import math
from collections import defaultdict
from dataclasses import astuple
from dataclasses import fields
from typing import Iterator
from typing import Sequence

import clickhouse_connect
from clickhouse_connect.driver.client import Client

from qbrixstore.clickhouse.ledger import CycleSpan
from qbrixstore.clickhouse.ledger import DecisionBucket
from qbrixstore.clickhouse.ledger import DecisionCount
from qbrixstore.clickhouse.ledger import LedgerDecision
from qbrixstore.clickhouse.ledger import LedgerOutcome
from qbrixstore.clickhouse.ledger import MetricArrival
from qbrixstore.clickhouse.ledger import MetricPulse
from qbrixstore.clickhouse.ledger import MetricVersion
from qbrixstore.clickhouse.ledger import OutcomeRef
from qbrixstore.clickhouse.ledger import PropertyArrival
from qbrixstore.clickhouse.ledger import SealedDecision
from qbrixstore.clickhouse.ledger import SealedStats
from qbrixstore.clickhouse.ledger import TrailingCount
from qbrixstore.clickhouse.ledger import UnitEvent
from qbrixstore.clickhouse.ledger import UnitMatch
from qbrixstore.event import SelectionEvent
from qbrixstore.event import MetricEvent
from qbrixstore.event.selection import SET_CHANCES
from qbrixstore.event import MilestoneEvent
from qbrixstore.config import ClickHouseSettings

LEDGER_QUERY_CHUNK = 2_000
ARRIVAL_BUCKETS = 24

_DECISION_SELECT = """
SELECT
    tenant_id,
    loop_id,
    cycle_id,
    decision_id,
    arm_index AS option_index,
    unit,
    metric_id,
    metric_version,
    metric_type,
    timestamp_ms AS opened_ms,
    window_ms,
    ledger_ms,
    context_vector
FROM selection_events
"""


_NO_CUT = 2**63 - 1


def _span_filter(time_column: str, cycle_column: str) -> str:
    """rows of the spans' cycles made inside their own span. the outer bounds
    keep the read on the order key; the per-cycle bounds pick each span."""
    span = f"indexOf({{cycles:Array(String)}}, {cycle_column})"
    return f"""tenant_id = {{tenant:String}}
              AND {cycle_column} IN {{cycles:Array(String)}}
              AND {time_column} >= {{lo:Int64}}
              AND {time_column} < {{hi:Int64}}
              AND {time_column} >= arrayElement({{since:Array(Int64)}}, {span})
              AND {time_column} < arrayElement({{until:Array(Int64)}}, {span})"""


def _span_parameters(tenant_id: str, spans: Sequence[CycleSpan]) -> dict:
    return {
        "tenant": tenant_id,
        "cycles": [span.cycle_id for span in spans],
        "since": [span.since_ms for span in spans],
        "until": [span.until_ms for span in spans],
        "lo": min(span.since_ms for span in spans),
        "hi": max(span.until_ms for span in spans),
    }


def _chunks_by_tenant(items: Sequence) -> Iterator[tuple[str, list]]:
    by_tenant: dict[str, list] = defaultdict(list)
    for item in items:
        by_tenant[item.tenant_id].append(item)
    for tenant_id, group in by_tenant.items():
        for start in range(0, len(group), LEDGER_QUERY_CHUNK):
            yield tenant_id, group[start : start + LEDGER_QUERY_CHUNK]


class ClickHouseClient:
    """client for batch inserting events to clickhouse."""

    SELECTION_COLUMNS = [
        "tenant_id",
        "experiment_id",
        "request_id",
        "event_id",
        "arm_id",
        "arm_name",
        "arm_index",
        "is_default",
        "context_id",
        "context_vector",
        "context_metadata",
        "timestamp_ms",
        "policy",
        "loop_id",
        "cycle_id",
        "decision_id",
        "reason",
        "unit",
        "properties",
        "metric_id",
        "metric_version",
        "metric_type",
        "score_lo",
        "score_hi",
        "window_ms",
        "ledger_ms",
    ]

    METRIC_COLUMNS = [
        "tenant_id",
        "metric_id",
        "metric_version",
        "value",
        "decisions",
        "unit",
        "event_id",
        "at_ms",
        "received_ms",
        "source",
        "ledger_ms",
    ]

    SEALED_COLUMNS = [field.name for field in fields(SealedDecision)]

    UNIT_MATCH_COLUMNS = [field.name for field in fields(UnitMatch)]

    MILESTONE_COLUMNS = [
        "event_id",
        "kind",
        "tenant_id",
        "loop_id",
        "cycle_id",
        "payload",
        "at_ms",
    ]

    DECISION_FIELDS = (
        "decision_id",
        "loop_id",
        "cycle_id",
        "option_index",
        "opened_ms",
    )

    def __init__(self, settings: ClickHouseSettings | None = None):
        if settings is None:
            settings = ClickHouseSettings()
        self._settings = settings
        self._client: Client | None = None

    def connect(self, create_database: bool = True) -> None:
        if create_database:
            init_client = clickhouse_connect.get_client(
                **self._settings.connection_kwargs
            )
            try:
                exists = init_client.command(
                    "SELECT count() FROM system.databases WHERE name = {name:String}",
                    parameters={"name": self._settings.database},
                )
                if not int(exists):
                    init_client.command(
                        f"CREATE DATABASE IF NOT EXISTS {self._settings.database}"
                    )
            finally:
                init_client.close()

        self._client = clickhouse_connect.get_client(
            **self._settings.connection_kwargs,
            database=self._settings.database,
            autogenerate_session_id=False,
        )

    def close(self) -> None:
        if self._client:
            self._client.close()
            self._client = None

    @staticmethod
    def _managed_float(value) -> float | None:
        """convert nan/inf to None for JSON-safe output."""
        if value is None:
            return None
        if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
            return None
        return float(value)

    @property
    def client(self) -> Client:
        if self._client is None:
            raise RuntimeError("ClickHouse client not connected. Call connect() first.")
        return self._client

    def insert_selection_events(
        self,
        events: Sequence[SelectionEvent],
        ledger_ms: Sequence[int] | None = None,
    ) -> None:
        """batch insert selection events, each with when it reached the queue
        in front of the ledger (its own timestamp when not given)."""
        if not events:
            return

        stamps = ledger_ms if ledger_ms is not None else [None] * len(events)
        rows = [
            self._selection_to_row(event, stamp)
            for event, stamp in zip(events, stamps, strict=True)
        ]
        self.client.insert(
            table="selection_events",
            data=rows,
            column_names=self.SELECTION_COLUMNS,
        )

    @staticmethod
    def _selection_to_row(event: SelectionEvent, ledger_ms: int | None = None) -> tuple:
        """convert selection event to clickhouse row tuple."""
        return (
            event.tenant_id,
            event.experiment_id,
            event.request_id,
            event.event_id,
            event.arm_id,
            event.arm_name,
            event.arm_index,
            event.is_default,
            event.context_id,
            event.context_vector,
            json.dumps(event.context_metadata),
            event.timestamp_ms,
            event.policy,
            event.loop_id,
            event.cycle_id,
            event.decision_id,
            event.reason,
            event.unit,
            json.dumps(event.properties),
            event.metric_id,
            event.metric_version,
            event.metric_type,
            event.score_lo,
            event.score_hi,
            event.window_ms,
            ledger_ms if ledger_ms is not None else event.timestamp_ms,
        )

    def insert_metric_events(
        self,
        events: Sequence[MetricEvent],
        ledger_ms: Sequence[int] | None = None,
    ) -> None:
        """batch insert metric events, each with when it reached the queue in
        front of the ledger (its received time when not given)."""
        if not events:
            return

        stamps = ledger_ms if ledger_ms is not None else [None] * len(events)
        rows = [
            self._metric_to_row(event, stamp)
            for event, stamp in zip(events, stamps, strict=True)
        ]
        self.client.insert(
            table="metric_events",
            data=rows,
            column_names=self.METRIC_COLUMNS,
        )

    @classmethod
    def _metric_to_row(cls, event: MetricEvent, ledger_ms: int | None = None) -> tuple:
        """convert metric event to clickhouse row tuple."""
        return (
            event.tenant_id,
            event.metric_id,
            event.metric_version,
            event.value,
            [
                tuple(decision[name] for name in cls.DECISION_FIELDS)
                for decision in event.decisions
            ],
            event.unit,
            event.event_id,
            event.at_ms,
            event.received_ms,
            event.source,
            ledger_ms if ledger_ms is not None else event.received_ms,
        )

    def insert_sealed_decisions(self, sealed: Sequence[SealedDecision]) -> None:
        if not sealed:
            return

        self.client.insert(
            table="sealed_decisions",
            data=[astuple(decision) for decision in sealed],
            column_names=self.SEALED_COLUMNS,
        )

    def insert_milestones(self, events: Sequence[MilestoneEvent]) -> None:
        if not events:
            return

        self.client.insert(
            table="milestones",
            data=[
                (
                    event.event_id,
                    event.kind,
                    event.tenant_id,
                    event.loop_id,
                    event.cycle_id,
                    json.dumps(event.payload),
                    event.at_ms,
                )
                for event in events
            ],
            column_names=self.MILESTONE_COLUMNS,
        )

    def query_milestones(
        self,
        tenant_id: str,
        loop_ids: Sequence[str] | None = None,
        kinds: Sequence[str] | None = None,
        since_ms: int | None = None,
        limit: int = 100,
    ) -> list[MilestoneEvent]:
        """a workspace's milestones, newest first, each once."""
        conditions = ["tenant_id = {tenant:String}"]
        parameters: dict = {"tenant": tenant_id, "limit": limit}
        if loop_ids is not None:
            conditions.append("loop_id IN {loops:Array(String)}")
            parameters["loops"] = list(loop_ids)
        if kinds is not None:
            conditions.append("kind IN {kinds:Array(String)}")
            parameters["kinds"] = list(kinds)
        if since_ms is not None:
            conditions.append("at_ms >= {since:Int64}")
            parameters["since"] = since_ms
        rows = self._rows(
            f"""
            SELECT event_id, kind, tenant_id, loop_id, cycle_id, payload, at_ms
            FROM milestones FINAL
            WHERE {" AND ".join(conditions)}
            ORDER BY at_ms DESC, event_id
            LIMIT {{limit:UInt32}}
            """,
            parameters,
        )
        return [
            MilestoneEvent(**{**row, "payload": json.loads(row["payload"])})
            for row in rows
        ]

    def _rows(self, sql: str, parameters: dict) -> list[dict]:
        result = self.client.query(sql, parameters=parameters)
        return [dict(zip(result.column_names, row)) for row in result.result_rows]

    def first_decision_ms(self) -> int | None:
        """the earliest ledger time any decision can seal or be answered at."""
        result = self.client.query(
            "SELECT minOrNull(least(timestamp_ms, ledger_ms)) "
            "FROM selection_events WHERE decision_id != ''"
        )
        value = result.result_rows[0][0] if result.result_rows else None
        return int(value) if value is not None else None

    def query_window_seals(self, start_ms: int, end_ms: int) -> list[LedgerDecision]:
        """decisions whose window closes in [start, end), each once; a decision
        that reached the ledger after its window closed counts from then."""
        rows = self._rows(
            f"""
            {_DECISION_SELECT}
            WHERE decision_id != ''
              AND greatest(timestamp_ms + window_ms, ledger_ms) >= {{start:Int64}}
              AND greatest(timestamp_ms + window_ms, ledger_ms) < {{end:Int64}}
            LIMIT 1 BY decision_id
            """,
            {"start": start_ms, "end": end_ms},
        )
        return [LedgerDecision(**row) for row in rows]

    def trailing_decisions(self, start_ms: int, end_ms: int) -> list[TrailingCount]:
        """every cycle's decisions per option that reached the ledger in
        [start, end), each once. those drawn at set chances are left out: a
        person chose their split, so they say nothing about who is ahead."""
        rows = self._rows(
            """
            SELECT
                tenant_id,
                loop_id,
                cycle_id,
                arm_index AS option_index,
                uniqExact(decision_id) AS decisions,
                min(timestamp_ms) AS first_ms,
                max(window_ms) AS window_ms
            FROM selection_events
            WHERE decision_id != ''
              AND policy != {set_chances:String}
              AND ledger_ms >= {start:Int64}
              AND ledger_ms < {end:Int64}
            GROUP BY tenant_id, loop_id, cycle_id, option_index
            """,
            {"start": start_ms, "end": end_ms, "set_chances": SET_CHANCES},
        )
        return [TrailingCount(**row) for row in rows]

    def query_arrived_outcomes(self, start_ms: int, end_ms: int) -> list[OutcomeRef]:
        """the decisions named by outcomes that reached the ledger, or were
        matched by unit, in [start, end)."""
        rows = self._rows(
            """
            SELECT DISTINCT
                tenant_id,
                tupleElement(d, 'cycle_id') AS cycle_id,
                tupleElement(d, 'decision_id') AS decision_id,
                tupleElement(d, 'opened_ms') AS opened_ms
            FROM metric_events
            ARRAY JOIN decisions AS d
            WHERE ledger_ms >= {start:Int64} AND ledger_ms < {end:Int64}
            UNION DISTINCT
            SELECT tenant_id, cycle_id, decision_id, opened_ms
            FROM unit_matches
            WHERE ledger_ms >= {start:Int64} AND ledger_ms < {end:Int64}
            """,
            {"start": start_ms, "end": end_ms},
        )
        return [OutcomeRef(**row) for row in rows]

    def query_unit_events(
        self, start_ms: int, end_ms: int, race_ms: int
    ) -> list[UnitEvent]:
        """events with only a unit that are judged in [start, end): one race
        after they reached the ledger, so the decisions they may credit have
        reached it too. an event that carried decisions has no unit here."""
        rows = self._rows(
            """
            SELECT DISTINCT
                tenant_id, metric_id, metric_version, unit, event_id, value,
                at_ms, received_ms, ledger_ms
            FROM metric_events
            WHERE empty(decisions)
              AND unit != ''
              AND ledger_ms >= {start:Int64}
              AND ledger_ms < {end:Int64}
            """,
            {"start": start_ms - race_ms, "end": end_ms - race_ms},
        )
        return [UnitEvent(**row) for row in rows]

    def query_unit_decisions(
        self, events: Sequence[UnitEvent], race_ms: int
    ) -> list[LedgerDecision]:
        """the decisions these events' units got under their metrics that
        could be open at one of the events, each once."""
        decisions = []
        for tenant_id, chunk in _chunks_by_tenant(events):
            min_at = min(event.at_ms for event in chunk)
            decisions += [
                LedgerDecision(**row)
                for row in self._rows(
                    f"""
                    {_DECISION_SELECT}
                    WHERE tenant_id = {{tenant:String}}
                      AND decision_id != ''
                      AND unit IN {{units:Array(String)}}
                      AND metric_id IN {{metrics:Array(String)}}
                      AND timestamp_ms <= {{max_at:Int64}}
                      AND timestamp_ms + window_ms >= {{min_at:Int64}}
                      AND greatest(timestamp_ms + window_ms, ledger_ms) >= {{min_at:Int64}}
                      AND ledger_ms < {{before:Int64}}
                    LIMIT 1 BY decision_id
                    """,
                    {
                        "tenant": tenant_id,
                        "units": sorted({event.unit for event in chunk}),
                        "metrics": sorted({event.metric_id for event in chunk}),
                        "max_at": max(event.at_ms for event in chunk),
                        "min_at": min_at,
                        "before": max(event.ledger_ms for event in chunk) + race_ms,
                    },
                )
            ]
        return decisions

    def insert_unit_matches(self, matches: Sequence[UnitMatch]) -> None:
        if not matches:
            return

        self.client.insert(
            table="unit_matches",
            data=[astuple(match) for match in matches],
            column_names=self.UNIT_MATCH_COLUMNS,
        )

    def query_decisions(self, refs: Sequence[OutcomeRef]) -> list[LedgerDecision]:
        """the decisions these refs name, each once, read by the order key's
        prefix: workspace, cycle and opening time."""
        decisions = []
        for tenant_id, chunk in _chunks_by_tenant(refs):
            decisions += [
                LedgerDecision(**row)
                for row in self._rows(
                    f"""
                    {_DECISION_SELECT}
                    WHERE tenant_id = {{tenant:String}}
                      AND experiment_id IN {{cycles:Array(String)}}
                      AND timestamp_ms >= {{since:Int64}}
                      AND timestamp_ms <= {{until:Int64}}
                      AND decision_id IN {{ids:Array(String)}}
                    LIMIT 1 BY decision_id
                    """,
                    {
                        "tenant": tenant_id,
                        "cycles": sorted({ref.cycle_id for ref in chunk}),
                        "since": min(ref.opened_ms for ref in chunk),
                        "until": max(ref.opened_ms for ref in chunk),
                        "ids": [ref.decision_id for ref in chunk],
                    },
                )
            ]
        return decisions

    def query_outcomes(
        self, decisions: Sequence[LedgerDecision], until_ms: int
    ) -> list[LedgerOutcome]:
        """every outcome for these decisions that reached the ledger before
        until, each once. a redelivered entry is the same row twice; a resent
        event is a row of its own."""
        outcomes = []
        for tenant_id, chunk in _chunks_by_tenant(decisions):
            outcomes += [
                LedgerOutcome(**row)
                for row in self._rows(
                    """
                    SELECT DISTINCT
                        tenant_id,
                        tupleElement(d, 'decision_id') AS decision_id,
                        event_id,
                        value,
                        at_ms,
                        received_ms,
                        ledger_ms,
                        false AS by_unit
                    FROM metric_events
                    ARRAY JOIN decisions AS d
                    WHERE tenant_id = {tenant:String}
                      AND at_ms >= {since:Int64}
                      AND ledger_ms < {until:Int64}
                      AND tupleElement(d, 'decision_id') IN {ids:Array(String)}
                    UNION ALL
                    SELECT DISTINCT
                        tenant_id,
                        decision_id,
                        event_id,
                        value,
                        at_ms,
                        received_ms,
                        ledger_ms,
                        true AS by_unit
                    FROM unit_matches
                    WHERE tenant_id = {tenant:String}
                      AND at_ms >= {since:Int64}
                      AND ledger_ms < {until:Int64}
                      AND decision_id IN {ids:Array(String)}
                    """,
                    {
                        "tenant": tenant_id,
                        "since": min(decision.opened_ms for decision in chunk),
                        "until": until_ms,
                        "ids": [decision.decision_id for decision in chunk],
                    },
                )
            ]
        return outcomes

    def decision_series(
        self,
        tenant_id: str,
        cycle_id: str,
        since_ms: int,
        until_ms: int,
        step_ms: int,
    ) -> list[DecisionBucket]:
        """a cycle's decisions per option per step in [since, until), each
        once: a decision written twice has the same time, so the same step."""
        rows = self._rows(
            """
            SELECT
                intDiv(timestamp_ms, {step:Int64}) * {step:Int64} AS bucket_ms,
                arm_index AS option_index,
                uniqExact(decision_id) AS decisions
            FROM selection_events
            WHERE tenant_id = {tenant:String}
              AND experiment_id = {cycle:String}
              AND timestamp_ms >= {since:Int64}
              AND timestamp_ms < {until:Int64}
              AND decision_id != ''
            GROUP BY bucket_ms, option_index
            ORDER BY bucket_ms, option_index
            """,
            {
                "tenant": tenant_id,
                "cycle": cycle_id,
                "since": since_ms,
                "until": until_ms,
                "step": step_ms,
            },
        )
        return [DecisionBucket(**row) for row in rows]

    def decision_counts(
        self,
        tenant_id: str,
        spans: Sequence[CycleSpan],
        complete_up_to_ms: int | None,
    ) -> list[DecisionCount]:
        """each span's decisions per option, each once, and how many of those
        that reached the ledger before complete up to have sealed. with no
        complete up to, every decision in the ledger counts."""
        if not spans:
            return []
        rows = self._rows(
            f"""
            SELECT
                cycle_id,
                option_index,
                count() AS decisions,
                countIf(reached AND is_sealed) AS sealed,
                countIf(reached AND NOT is_sealed) AS waiting
            FROM (
                SELECT
                    cycle_id,
                    option_index,
                    reached,
                    (cycle_id, decision_id) IN (
                        SELECT cycle_id, decision_id
                        FROM sealed_decisions
                        WHERE tenant_id = {{tenant:String}}
                          AND cycle_id IN {{cycles:Array(String)}}
                    ) AS is_sealed
                FROM (
                    SELECT
                        experiment_id AS cycle_id,
                        decision_id,
                        any(arm_index) AS option_index,
                        min(ledger_ms) < {{cut:Int64}} AS reached
                    FROM selection_events
                    WHERE {_span_filter("timestamp_ms", "experiment_id")}
                      AND decision_id != ''
                    GROUP BY cycle_id, decision_id
                )
            )
            GROUP BY cycle_id, option_index
            """,
            {
                **_span_parameters(tenant_id, spans),
                "cut": (
                    complete_up_to_ms if complete_up_to_ms is not None else _NO_CUT
                ),
            },
        )
        return [DecisionCount(**row) for row in rows]

    def property_arrivals(
        self, tenant_id: str, loop_id: str, since_ms: int, limit: int = 200
    ) -> tuple[int, list[PropertyArrival]]:
        """a loop's decisions since a time, and the context properties they
        carried, per name and json type of the value."""
        filters = {"tenant": tenant_id, "loop": loop_id, "since": since_ms}
        where = """tenant_id = {tenant:String}
              AND loop_id = {loop:String}
              AND timestamp_ms >= {since:Int64}
              AND decision_id != ''"""
        total = self._rows(
            f"SELECT count() AS decisions FROM selection_events WHERE {where}",
            filters,
        )
        rows = self._rows(
            f"""
            SELECT
                tupleElement(pair, 1) AS name,
                toString(JSONType(tupleElement(pair, 2))) AS type,
                count() AS arrived,
                max(timestamp_ms) AS last_ms,
                argMax(tupleElement(pair, 2), timestamp_ms) AS last
            FROM selection_events
            ARRAY JOIN JSONExtractKeysAndValuesRaw(properties) AS pair
            WHERE {where}
            GROUP BY name, type
            ORDER BY arrived DESC
            LIMIT {{limit:UInt32}}
            """,
            {**filters, "limit": limit},
        )
        decisions = int(total[0]["decisions"]) if total else 0
        return decisions, [PropertyArrival(**row) for row in rows]

    def sealed_stats(
        self, tenant_id: str, spans: Sequence[CycleSpan]
    ) -> list[SealedStats]:
        """each span's sealed decisions with a value, per option, by when they
        were made. a decision sealed twice is one row after FINAL."""
        if not spans:
            return []
        rows = self._rows(
            f"""
            SELECT
                cycle_id,
                option_index,
                count() AS n,
                sum(assumeNotNull(value)) AS total,
                sum(assumeNotNull(value) * assumeNotNull(value)) AS total_sq
            FROM sealed_decisions FINAL
            WHERE {_span_filter("opened_ms", "cycle_id")}
              AND value IS NOT NULL
            GROUP BY cycle_id, option_index
            """,
            _span_parameters(tenant_id, spans),
        )
        return [SealedStats(**row) for row in rows]

    def metric_arrivals(
        self,
        tenant_id: str,
        versions: Sequence[MetricVersion],
        since_ms: int,
        buckets: int = ARRIVAL_BUCKETS,
    ) -> list[MetricArrival]:
        """how long after their decision each metric's outcomes happened, for
        events since a time under each metric's current version, carried or
        matched by unit. an event written twice, or crediting a decision
        twice, counts once per decision; a match by unit on a decision a
        carried event names is a duplicate and doesn't count.

        a unit match is made only on a decision open at its event, so a
        carried event naming that decision happened at most one window
        before the match: the duplicate read starts there."""
        if not versions:
            return []
        current = """metric_id IN {metrics:Array(String)}
                  AND metric_version = arrayElement({versions:Array(String)},
                      indexOf({metrics:Array(String)}, metric_id))"""
        rows = self._rows(
            f"""
            SELECT
                metric_id,
                count() AS outcomes,
                countIf(wait > window_ms OR arrived > window_ms) AS late,
                quantilesExact(0.5, 0.99)(wait) AS quantiles,
                sumMap([least(intDiv(wait * {{buckets:Int64}}, window_ms),
                              {{buckets:Int64}})], [toUInt64(1)]) AS histogram
            FROM (
                SELECT
                    metric_id,
                    min(wait) AS wait,
                    min(arrived) AS arrived,
                    any(greatest(arrayElement({{windows:Array(Int64)}},
                        indexOf({{metrics:Array(String)}}, metric_id)), 1)) AS window_ms
                FROM (
                    SELECT
                        metric_id,
                        event_id,
                        tupleElement(d, 'decision_id') AS decision_id,
                        at_ms - tupleElement(d, 'opened_ms') AS wait,
                        received_ms - tupleElement(d, 'opened_ms') AS arrived
                    FROM metric_events
                    ARRAY JOIN decisions AS d
                    WHERE tenant_id = {{tenant:String}}
                      AND at_ms >= {{since:Int64}}
                      AND {current}
                    UNION ALL
                    SELECT
                        metric_id,
                        event_id,
                        decision_id,
                        at_ms - opened_ms AS wait,
                        received_ms - opened_ms AS arrived
                    FROM unit_matches
                    WHERE tenant_id = {{tenant:String}}
                      AND at_ms >= {{since:Int64}}
                      AND {current}
                      AND decision_id NOT IN (
                          SELECT tupleElement(d, 'decision_id')
                          FROM metric_events
                          ARRAY JOIN decisions AS d
                          WHERE tenant_id = {{tenant:String}}
                            AND at_ms >= {{named_since:Int64}}
                            AND metric_id IN {{metrics:Array(String)}}
                      )
                )
                GROUP BY metric_id, event_id, decision_id
            )
            WHERE wait >= 0
            GROUP BY metric_id
            """,
            {
                "tenant": tenant_id,
                "since": since_ms,
                "named_since": since_ms - max(v.window_ms for v in versions),
                "buckets": buckets,
                "metrics": [v.metric_id for v in versions],
                "versions": [v.version for v in versions],
                "windows": [v.window_ms for v in versions],
            },
        )
        arrivals = []
        for row in rows:
            histogram = [0] * (buckets + 1)
            for index, count in zip(*row["histogram"]):
                histogram[int(index)] = int(count)
            half, p99 = row["quantiles"]
            arrivals.append(
                MetricArrival(
                    metric_id=row["metric_id"],
                    outcomes=int(row["outcomes"]),
                    late=int(row["late"]),
                    half_ms=int(half),
                    p99_ms=int(p99),
                    buckets=tuple(histogram),
                )
            )
        return arrivals

    def metric_pulse(
        self, tenant_id: str, since_ms: int, until_ms: int
    ) -> list[MetricPulse]:
        """each metric's events per minute of ledger time in [since, until),
        each event once."""
        rows = self._rows(
            """
            SELECT
                metric_id,
                intDiv(ledger_ms, 60000) * 60000 AS minute_ms,
                uniqExact(event_id) AS outcomes
            FROM metric_events
            WHERE tenant_id = {tenant:String}
              AND ledger_ms >= {since:Int64}
              AND ledger_ms < {until:Int64}
            GROUP BY metric_id, minute_ms
            """,
            {"tenant": tenant_id, "since": since_ms, "until": until_ms},
        )
        return [MetricPulse(**row) for row in rows]

    def health_check(self) -> bool:
        """check if clickhouse is healthy."""
        try:
            result = self.client.query("SELECT 1")
            return result.result_rows == [(1,)]
        except Exception:  # noqa
            return False
