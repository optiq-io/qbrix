from __future__ import annotations

from dataclasses import dataclass
from dataclasses import field


@dataclass(frozen=True)
class LedgerDecision:
    """a decision as the ledger holds it, with the metric terms it was opened
    under. ledger_ms is when it reached the queue in front of the ledger."""

    tenant_id: str
    loop_id: str
    cycle_id: str
    decision_id: str
    option_index: int
    unit: str
    metric_id: str
    metric_version: str
    metric_type: str
    opened_ms: int
    window_ms: int
    ledger_ms: int
    context_vector: tuple[float, ...] = field(default=(), hash=False)

    @property
    def closes_ms(self) -> int:
        return self.opened_ms + self.window_ms


@dataclass(frozen=True)
class LedgerOutcome:
    """one outcome for one decision. an event for several decisions is one
    outcome per decision. by_unit marks an event matched to the decision by
    its unit; its ledger_ms is when it was matched."""

    tenant_id: str
    decision_id: str
    event_id: str
    value: float
    at_ms: int
    received_ms: int
    ledger_ms: int
    by_unit: bool = False


@dataclass(frozen=True)
class UnitEvent:
    """an event that carried no decisions, only the unit it happened to."""

    tenant_id: str
    metric_id: str
    metric_version: str
    unit: str
    event_id: str
    value: float
    at_ms: int
    received_ms: int
    ledger_ms: int


@dataclass(frozen=True)
class UnitMatch:
    """a unit event credited to one decision. ledger_ms is when it was
    matched, so it is judged like an outcome that reached the ledger then."""

    tenant_id: str
    loop_id: str
    cycle_id: str
    decision_id: str
    option_index: int
    opened_ms: int
    metric_id: str
    metric_version: str
    event_id: str
    value: float
    at_ms: int
    received_ms: int
    ledger_ms: int


@dataclass(frozen=True)
class OutcomeRef:
    """the decision an outcome names, enough to find it in the ledger."""

    tenant_id: str
    cycle_id: str
    decision_id: str
    opened_ms: int


@dataclass(frozen=True)
class SealedDecision:
    """a decision whose outcome is final. value is none when its metric has
    nothing to learn from no outcome."""

    tenant_id: str
    loop_id: str
    cycle_id: str
    decision_id: str
    option_index: int
    unit: str
    metric_id: str
    metric_version: str
    metric_type: str
    opened_ms: int
    sealed_ms: int
    sealed_by: str
    value: float | None
    outcomes: int
    context_vector: tuple[float, ...] = field(default=(), hash=False)


@dataclass(frozen=True)
class CycleSpan:
    """a cycle's decisions made in [since, until)."""

    cycle_id: str
    since_ms: int
    until_ms: int


@dataclass(frozen=True)
class DecisionBucket:
    """decisions one option got in one step of a series, each once."""

    bucket_ms: int
    option_index: int
    decisions: int


@dataclass(frozen=True)
class DecisionCount:
    """decisions one option of a cycle got in a span, each once, and of those
    that reached the ledger before complete up to, how many have sealed and
    how many are waiting."""

    cycle_id: str
    option_index: int
    decisions: int
    sealed: int
    waiting: int


@dataclass(frozen=True)
class SealedStats:
    """the sealed decisions with a value one option of a cycle got in a span:
    their count, the sum of their values and of their squares."""

    cycle_id: str
    option_index: int
    n: int
    total: float
    total_sq: float


@dataclass(frozen=True)
class TrailingCount:
    """the decisions one option of a cycle got in a range of ledger time, with
    the earliest of them and the window they were opened under."""

    tenant_id: str
    loop_id: str
    cycle_id: str
    option_index: int
    decisions: int
    first_ms: int
    window_ms: int


@dataclass(frozen=True)
class PropertyArrival:
    """one context property as decisions carried it, by the json type its
    value had: how many carried it and the latest value, as raw json."""

    name: str
    type: str
    arrived: int
    last_ms: int
    last: str


@dataclass(frozen=True)
class MetricVersion:
    """a metric's version and the window it judges outcomes by."""

    metric_id: str
    version: str
    window_ms: int


@dataclass(frozen=True)
class MetricArrival:
    """when a metric's outcomes happened after the decision they credit, under
    its current version: buckets split the window into equal slices, the last
    one holding everything after it. a late outcome happened or reached qbrix
    after its window."""

    metric_id: str
    outcomes: int
    late: int
    half_ms: int
    p99_ms: int
    buckets: tuple[int, ...]


@dataclass(frozen=True)
class MetricPulse:
    """a metric's events that reached the ledger in one minute."""

    metric_id: str
    minute_ms: int
    outcomes: int
