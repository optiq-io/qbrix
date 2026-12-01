from __future__ import annotations

import pytest

from proxysvc.mod.change.serialize import VERBS
from proxysvc.mod.change.entry import diff
from proxysvc.mod.change.undo import NOT_UNDOABLE
from proxysvc.mod.change.undo import UNDOABLE_KINDS

pytestmark = pytest.mark.unit


def test_every_kind_has_its_verb():
    assert (UNDOABLE_KINDS | NOT_UNDOABLE.keys()) <= VERBS.keys()


def test_a_change_with_one_side_has_nothing_to_compare():
    assert diff(None, {"name": "a"}) == []
    assert diff({"name": "a"}, None) == []


def test_unchanged_fields_stay_out():
    same = {"name": "a", "state": "live", "updated_at": "1"}

    assert diff(same, {**same, "updated_at": "2"}) == []


def test_options_added_and_removed_have_one_side():
    before = {"options": [{"key": "a", "name": "A"}, {"key": "b", "name": "B"}]}
    after = {"options": [{"key": "b", "name": "B"}, {"key": "c", "name": "C"}]}

    assert diff(before, after) == [
        {"field": "option", "before": None, "after": "C"},
        {"field": "option", "before": "A", "after": None},
    ]


def test_context_properties_read_one_chip_each():
    device = {"name": "device", "type": "categorical", "values": ["mobile", "desktop"]}
    seats = {"name": "seats", "type": "numeric", "min": 1, "max": 500}
    returning = {"name": "returning", "type": "boolean"}
    before = {"context": [device, returning]}
    after = {"context": [{**device, "values": ["mobile", "desktop", "tablet"]}, seats]}

    assert diff(before, after) == [
        {
            "field": "device",
            "before": "mobile, desktop",
            "after": "mobile, desktop, tablet",
        },
        {"field": "context", "before": None, "after": "seats"},
        {"field": "context", "before": "returning", "after": None},
    ]
    assert diff({"context": None}, {"context": [seats]}) == [
        {"field": "context", "before": None, "after": "seats"}
    ]


def test_a_loops_metric_reads_by_name():
    before = {"metric": {"id": "1", "name": "purchase"}}
    after = {"metric": {"id": "2", "name": "signup"}}

    assert diff(before, after) == [
        {"field": "metric", "before": "purchase", "after": "signup"}
    ]


def test_a_metrics_window_reads_as_a_length():
    assert diff({"window_seconds": 86400}, {"window_seconds": 3600}) == [
        {"field": "window", "before": "1d", "after": "1h"}
    ]


def test_a_value_that_is_not_text_reads_as_json():
    assert diff({"audience": {"rollout": 10}}, {"audience": {"rollout": 20}}) == [
        {"field": "audience", "before": '{"rollout": 10}', "after": '{"rollout": 20}'}
    ]


def _on(engine: str, version: str, cycle: str = "c1") -> dict:
    return {
        "engine": engine,
        "cycle": {
            "id": cycle,
            "number": 1,
            "engine": engine,
            "engine_version": version,
        },
    }


def test_a_switch_reads_as_how_the_cycle_holds_its_version():
    assert diff(_on("spinoza:1", "1.3"), _on("spinoza:1.3", "1.3")) == [
        {"field": "engine version", "before": "follows 1.x", "after": "stays on 1.3"}
    ]


def test_a_minor_moving_reads_as_the_versions():
    assert diff(_on("spinoza:1", "1.0"), _on("spinoza:1", "1.1")) == [
        {"field": "engine version", "before": "1.0", "after": "1.1"}
    ]


def test_a_new_cycle_on_a_minor_reads_as_its_engine():
    changed = diff(_on("spinoza:1", "1.3"), _on("spinoza:1.3", "1.3", cycle="c2"))

    assert {"field": "engine", "before": "spinoza:1", "after": "spinoza:1.3"} in changed


def test_a_levels_change_reads_one_chip_per_kind_that_moved():
    before = {"name": "Claude Code", "levels": {"cycle.start": "notify"}}
    after = {
        "name": "Claude Code",
        "levels": {
            "cycle.start": "notify",
            "loop.pause": "ask",
            "loop.launch": "notify",
        },
    }

    assert diff(before, after) == [
        {"field": "loop.launch", "before": "ask", "after": "notify"},
        {"field": "loop.pause", "before": "notify", "after": "ask"},
    ]


def test_returning_levels_to_the_defaults_reads_the_default_levels():
    before = {"name": "Claude Code", "levels": {"cycle.start": "notify"}}
    after = {"name": "Claude Code", "levels": {}}

    assert diff(before, after) == [
        {"field": "cycle.start", "before": "notify", "after": "ask"}
    ]
