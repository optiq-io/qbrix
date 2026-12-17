"""stream topology registry.

the registry's whole purpose is that stream-wide invariants are derived once
rather than re-applied at each call site, so these tests assert the derivation
and then pin the values it currently produces.
"""

from __future__ import annotations

import pytest

from qbrixstore.event import MetricEvent
from qbrixstore.event import SelectionEvent
from qbrixstore.stream import topology
from qbrixstore.stream.topology import StreamSpec


class TestDeleteOnAck:
    def test_single_group_stream_deletes_on_ack(self):
        spec = StreamSpec(
            name="s", event=MetricEvent, max_len=10, groups=frozenset({"only"})
        )

        assert spec.delete_on_ack is True

    def test_adding_a_second_group_flips_it(self):
        """the invariant that motivated the registry: xdel removes an entry for
        every group, so a stream gaining a second consumer must stop deleting —
        and gaining that consumer is the only edit needed to make it so."""
        one = StreamSpec(
            name="s", event=MetricEvent, max_len=10, groups=frozenset({"a"})
        )
        two = StreamSpec(
            name="s", event=MetricEvent, max_len=10, groups=frozenset({"a", "b"})
        )

        assert one.delete_on_ack is True
        assert two.delete_on_ack is False


class TestStartIds:
    def test_default_start_id_drains_history(self):
        spec = StreamSpec(
            name="s", event=MetricEvent, max_len=10, groups=frozenset({"a"})
        )

        assert spec.start_id("a") == "0"

    def test_per_group_override(self):
        spec = StreamSpec(
            name="s",
            event=MetricEvent,
            max_len=10,
            groups=frozenset({"a", "b"}),
            start_ids={"b": "$"},
        )

        assert spec.start_id("a") == "0"
        assert spec.start_id("b") == "$"

    def test_start_id_for_an_undeclared_group_is_rejected(self):
        """a start id keyed on a typo'd group would silently do nothing."""
        with pytest.raises(ValueError, match="undeclared"):
            StreamSpec(
                name="s",
                event=MetricEvent,
                max_len=10,
                groups=frozenset({"a"}),
                start_ids={"typo": "$"},
            )


class TestGroupMembership:
    def test_declared_group_is_accepted(self):
        topology.SELECTION.require_group("metering")

    def test_undeclared_group_is_rejected(self):
        with pytest.raises(ValueError, match="not a declared consumer group"):
            topology.SELECTION.require_group("cortex")

    def test_a_stream_needs_at_least_one_group(self):
        with pytest.raises(ValueError, match="at least one group"):
            StreamSpec(name="s", event=MetricEvent, max_len=10, groups=frozenset())


class TestDeployedTopology:
    """pins what the registry currently produces.

    the registry was introduced runtime-neutral, so these are the values the
    hand-rolled call sites used before the registry existed. a change here is a
    change to production behaviour and should be deliberate.
    """

    def test_selection(self):
        spec = topology.SELECTION
        assert spec.name == "qbrix:selection"
        assert spec.event is SelectionEvent
        assert spec.groups == frozenset({"trace", "metering"})
        assert spec.max_len == 120_000
        assert spec.delete_on_ack is False
        assert spec.start_id("metering") == "$"
        assert spec.start_id("trace") == "0"

    def test_event(self):
        spec = topology.EVENT
        assert spec.name == "qbrix:event"
        assert spec.event is MetricEvent
        assert spec.groups == frozenset({"trace"})
        assert spec.max_len == 100_000
        assert spec.delete_on_ack is True
        assert spec.start_id("trace") == "0"

    def test_registry_is_complete(self):
        assert set(topology.ALL) == {
            topology.SELECTION,
            topology.EVENT,
            topology.MILESTONE,
        }


class TestStreamCap:
    def test_unset_or_blank_is_the_default(self, monkeypatch):
        monkeypatch.delenv("SOME_STREAM_MAX_LEN", raising=False)
        assert topology.stream_cap("SOME_STREAM_MAX_LEN", 10) == 10
        monkeypatch.setenv("SOME_STREAM_MAX_LEN", " ")
        assert topology.stream_cap("SOME_STREAM_MAX_LEN", 10) == 10

    def test_a_set_value_wins(self, monkeypatch):
        monkeypatch.setenv("SOME_STREAM_MAX_LEN", "50000")
        assert topology.stream_cap("SOME_STREAM_MAX_LEN", 10) == 50_000

    @pytest.mark.parametrize("raw", ["0", "-5", "lots", "1.5"])
    def test_a_bad_value_refuses_to_start(self, monkeypatch, raw):
        monkeypatch.setenv("SOME_STREAM_MAX_LEN", raw)
        with pytest.raises(ValueError, match="SOME_STREAM_MAX_LEN"):
            topology.stream_cap("SOME_STREAM_MAX_LEN", 10)


class TestMemoryBudget:
    """redis runs noeviction, so a stream at its cap that doesn't fit refuses
    every write instead of trimming. bytes per entry are redis MEMORY USAGE at
    the widest context (64 dims), measured on redis 7.4. a selection is measured
    with a 256-character unit and properties at their cap (64 keys, 2 KiB of
    json), and a metric event with a 256-character unit and id."""

    MAXMEMORY = 1024**3
    WORST_BYTES_PER_ENTRY = {
        topology.SELECTION: 5_460,
        topology.EVENT: 1_030,
        topology.MILESTONE: 450,
    }

    def test_every_stream_has_a_measured_size(self):
        assert set(self.WORST_BYTES_PER_ENTRY) == set(topology.ALL)

    def test_all_streams_full_fit_with_room_for_learning(self):
        full = sum(
            spec.max_len * self.WORST_BYTES_PER_ENTRY[spec] for spec in topology.ALL
        )
        assert full <= 0.8 * self.MAXMEMORY
