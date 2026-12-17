from __future__ import annotations

import os
from dataclasses import dataclass
from dataclasses import field
from typing import Mapping

from qbrixstore.event import Event
from qbrixstore.event import MetricEvent
from qbrixstore.event import MilestoneEvent
from qbrixstore.event import SelectionEvent

# a group that is not listed on its stream's spec cannot be joined, so the
# registry below is the complete set of consumers in the system.

# a newly created group starts here unless its stream overrides it: "0" drains
# whatever history the stream still holds. only applies at group creation; an
# existing group keeps its own position.
DEFAULT_START_ID = "0"


def stream_cap(variable: str, default: int) -> int:
    """a stream's cap from the environment: one shared variable, not a
    per-service setting, because its publisher and its consumers must agree."""
    raw = os.environ.get(variable)
    if raw is None or not raw.strip():
        return default
    try:
        value = int(raw)
    except ValueError:
        raise ValueError(f"{variable} must be a whole number, got {raw!r}") from None
    if value <= 0:
        raise ValueError(f"{variable} must be positive, got {value}")
    return value


# eq=False: registry entries are singletons, so identity is the right identity,
# and it keeps the spec hashable despite carrying a mapping.
@dataclass(frozen=True, eq=False)
class StreamSpec:
    """the shape of one redis stream: who writes it, who reads it, how it trims.

    this is the single declaration of a stream's topology. the properties that
    have to hold across *all* of a stream's consumers — above all whether an ack
    may delete the entry — are derived here rather than passed at each call
    site, because no single call site can know what the others do.
    """

    name: str
    event: type[Event]
    groups: frozenset[str]
    max_len: int
    start_ids: Mapping[str, str] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if not self.groups:
            raise ValueError(f"{self.name}: a stream needs at least one group")
        unknown = set(self.start_ids) - self.groups
        if unknown:
            raise ValueError(f"{self.name}: start_ids for undeclared groups {unknown}")

    @property
    def delete_on_ack(self) -> bool:
        """whether acking an entry may also delete it.

        xdel removes the entry for *every* consumer group, so it is only safe
        when this stream has exactly one. adding a second group to `groups`
        flips this for all existing consumers with no call-site change — which
        is the entire reason topology is declared in one place. a stream that
        does not delete on ack is trimmed instead to what all of its groups have
        acked (`RedisStreamConsumer.trim_acked`).
        """
        return len(self.groups) == 1

    def start_id(self, group: str) -> str:
        return self.start_ids.get(group, DEFAULT_START_ID)

    def require_group(self, group: str) -> None:
        if group not in self.groups:
            raise ValueError(
                f"{group!r} is not a declared consumer group of {self.name!r} "
                f"(declared: {sorted(self.groups)})"
            )


# redis runs noeviction, and a stream at its cap that doesn't fit maxmemory
# refuses every write, trimming included. the caps are sized so all of them full,
# at the widest context, fit the chart's 1gb; test_topology holds them to it.
# a stream normally sits far below its cap, trimmed to what its groups have
# acked; the cap only binds when a group lags by that much, and then drops
# entries that group has not read.

SELECTION = StreamSpec(
    name="qbrix:selection",
    event=SelectionEvent,
    groups=frozenset({"trace", "metering"}),
    max_len=stream_cap("SELECTION_STREAM_MAX_LEN", 120_000),
    # a fresh metering group starts at the tail: pre-subscription backlog is
    # unbillable, and stripe rejects events >35 days old, which would wedge the
    # ack-after-emit consumer.
    start_ids={"metering": "$"},
)

EVENT = StreamSpec(
    name="qbrix:event",
    event=MetricEvent,
    groups=frozenset({"trace"}),
    max_len=stream_cap("EVENT_STREAM_MAX_LEN", 100_000),
)

MILESTONE = StreamSpec(
    name="qbrix:milestone",
    event=MilestoneEvent,
    groups=frozenset({"trace"}),
    max_len=stream_cap("MILESTONE_STREAM_MAX_LEN", 10_000),
)

ALL: tuple[StreamSpec, ...] = (SELECTION, EVENT, MILESTONE)
