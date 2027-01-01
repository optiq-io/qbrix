from __future__ import annotations

import json
from collections import Counter
from collections.abc import Collection
from collections.abc import Mapping
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

from qbrixcore.engine import EngineSpec
from qbrixstore.postgres.models import Change

from proxysvc.core import autonomy

from proxysvc.mod.change.note import NOTE_KINDS
from proxysvc.mod.change.serialize import history_entry
from proxysvc.mod.change.serialize import verb_for
from proxysvc.mod.change.serialize import who_made
from proxysvc.mod.change.undo import not_undoable_reason
from proxysvc.mod.change.undo import is_undoable
from proxysvc.mod.loop.control import chances_split
from proxysvc.mod.metric.serialize import window_label
from proxysvc.mod.people import People

FOLD_WITHIN = timedelta(minutes=10)
COUNTS_WITHIN = timedelta(days=7)

_PLAIN_FIELDS = (
    "name",
    "purpose",
    "key",
    "state",
    "committed",
    "audience",
    "engine",
    "fallback",
    "delivery",
)


@dataclass(frozen=True, slots=True)
class TargetName:
    """what a target is called now, or was last called if it is gone."""

    name: str | None
    key: str | None = None


def counts(
    rows: Sequence[tuple[str, str | None, str, int]], who: Collection[str] = ()
) -> dict:
    """totals from count_workspace's rows. who narrows everything but the
    breakdown by who, which offers the other choices while one is selected."""
    by_who = {"member": 0, "connection": 0, "agent": 0, "qbrix": 0}
    by_client: Counter[str] = Counter()
    total = undone = 0
    for actor_kind, client_name, status, count in rows:
        by_who[actor_kind] += count
        if who and actor_kind not in who:
            continue
        total += count
        if status == "undone":
            undone += count
        if actor_kind == "connection" and client_name:
            by_client[client_name] += count
    return {
        "total": total,
        "undone": undone,
        "who": by_who,
        "clients": [
            {"name": name, "count": count}
            for name, count in sorted(by_client.items(), key=lambda c: (-c[1], c[0]))
        ],
    }


def fold(changes: Sequence[Change]) -> list[list[Change]]:
    """consecutive changes, newest first, grouped when the same actor made the
    same kind of change to the same target within the window of the one before.
    an undo and what it undid stay rows of their own, or "undone by" is lost."""
    groups: list[list[Change]] = []
    for change in changes:
        if groups and _continues(groups[-1][-1], change):
            groups[-1].append(change)
        else:
            groups.append([change])
    return groups


def _continues(newer: Change, older: Change) -> bool:
    return (
        _foldable(newer)
        and _foldable(older)
        and _burst_key(newer) == _burst_key(older)
        and newer.created_at - older.created_at <= FOLD_WITHIN
    )


def _foldable(change: Change) -> bool:
    return (
        change.status == "applied"
        and change.undoes_id is None
        and change.kind not in NOTE_KINDS
    )


def _burst_key(change: Change) -> tuple:
    return (
        change.target_type,
        change.target_id,
        change.kind,
        change.actor_kind,
        change.actor_user_id,
        change.connection_id,
        change.agent_id,
    )


def _text(value: Any) -> str | None:
    if value is None or isinstance(value, str):
        return value
    return json.dumps(value, sort_keys=True)


def _difference(field: str, before: Any, after: Any) -> dict:
    return {"field": field, "before": _text(before), "after": _text(after)}


def _metric_name(snapshot: dict) -> str | None:
    metric = snapshot.get("metric")
    return metric["name"] if metric else None


def _metric_part(snapshot: dict, field: str) -> Any:
    """a field of a metric snapshot, or of a loop snapshot's metric. other
    targets, such as a gate, have a version of their own."""
    if "metric" in snapshot:
        return (snapshot["metric"] or {}).get(field)
    if "semantic" in snapshot:
        return snapshot.get(field)
    return None


def _owner_name(snapshot: dict) -> str | None:
    owner = snapshot.get("owner")
    return owner["name"] if owner else None


def _cycle(snapshot: dict) -> str | None:
    cycle = snapshot.get("cycle")
    return str(cycle["number"]) if cycle else None


def _controls(snapshot: dict) -> dict:
    return (snapshot.get("cycle") or {}).get("controls") or {}


def _running(snapshot: dict) -> dict | None:
    chances = _controls(snapshot).get("chances")
    if chances is None or chances["ended_at"] is not None:
        return None
    return chances


def _engine_version(snapshot: dict) -> str | None:
    cycle = snapshot.get("cycle")
    return cycle["engine_version"] if cycle else None


def _engine_hold(snapshot: dict) -> str:
    """how a cycle holds its engine version: following its major, or staying
    on the minor it runs."""
    cycle = snapshot["cycle"]
    if EngineSpec.parse(cycle["engine"]).minor is not None:
        return f"stays on {cycle['engine_version']}"
    return f"follows {cycle['engine_version'].split('.')[0]}.x"


def _switched_hold(before: dict, after: dict) -> bool:
    """whether a change switched a cycle between following its major and
    staying on a minor, which the engine version says on its own."""
    cycle_before = before.get("cycle")
    cycle_after = after.get("cycle")
    return (
        cycle_before is not None
        and cycle_after is not None
        and cycle_before["id"] == cycle_after["id"]
        and cycle_before["engine"] != cycle_after["engine"]
    )


def _window(snapshot: dict) -> str | None:
    seconds = snapshot.get("window_seconds") or _metric_part(snapshot, "window_seconds")
    return window_label(seconds) if seconds is not None else None


def _option_names(snapshot: dict) -> dict[str, str]:
    return {option["key"]: option["name"] for option in snapshot.get("options") or ()}


def _properties(snapshot: dict) -> dict[str, dict]:
    return {prop["name"]: prop for prop in snapshot.get("context") or ()}


def _shape(prop: dict) -> str:
    """a context property's values, as a chip reads them."""
    if prop["type"] == "categorical":
        return ", ".join(prop["values"])
    if prop["type"] == "numeric":
        return f"{prop['min']} – {prop['max']}"
    return "boolean"


def diff(
    before: dict | None, after: dict | None, *, waiting: bool = False
) -> list[dict]:
    """what changed, field by field. a change with one side, a create or a
    delete, has nothing to compare."""
    if before is None or after is None:
        return []
    switched = _switched_hold(before, after)
    pairs = [
        (field, before.get(field), after.get(field))
        for field in _PLAIN_FIELDS
        if not (switched and field == "engine")
    ]
    pairs.append(("owner", _owner_name(before), _owner_name(after)))
    pairs.append(("metric", _metric_name(before), _metric_name(after)))
    pairs.append(("window", _window(before), _window(after)))
    pairs.append(
        (
            "metric version",
            _metric_part(before, "version"),
            _metric_part(after, "version"),
        )
    )
    pairs.append(
        ("semantic", _metric_part(before, "semantic"), _metric_part(after, "semantic"))
    )
    pairs.append(("cycle", _cycle(before), _cycle(after)))
    old, new = _running(before), _running(after)
    if old != new:
        pairs.append(
            (
                "chances",
                chances_split(old) if old else None,
                chances_split(new, asked=waiting) if new else None,
            )
        )
    if switched:
        pairs.append(("engine version", _engine_hold(before), _engine_hold(after)))
    else:
        pairs.append(
            ("engine version", _engine_version(before), _engine_version(after))
        )
    changed = [_difference(*pair) for pair in pairs if pair[1] != pair[2]]

    options_before = _option_names(before)
    options_after = _option_names(after)
    changed += [
        _difference("option", None, name)
        for key, name in options_after.items()
        if key not in options_before
    ]
    changed += [
        _difference("option", name, None)
        for key, name in options_before.items()
        if key not in options_after
    ]

    context_before = _properties(before)
    context_after = _properties(after)
    for name, prop in context_after.items():
        was = context_before.get(name)
        if was is None:
            changed.append(_difference("context", None, name))
        elif was != prop:
            changed.append(_difference(name, _shape(was), _shape(prop)))
    changed += [
        _difference("context", name, None)
        for name in context_before
        if name not in context_after
    ]
    if "levels" in before or "levels" in after:
        changed += [
            _difference(kind, was, now)
            for kind, was, now in autonomy.moved(
                before.get("levels") or {}, after.get("levels") or {}
            )
        ]
    return changed


def _target(change: Change, targets: Mapping[tuple[str, str], TargetName]) -> dict:
    """a target by its name now. kinds with no name lookup, such as a pool, go
    by the snapshot on the change."""
    found = targets.get((change.target_type, change.target_id))
    snapshot = change.after or change.before or {}
    return {
        "type": change.target_type,
        "id": change.target_id,
        "key": found.key if found else snapshot.get("key"),
        "name": found.name if found else snapshot.get("name"),
    }


def _actor_piece(change: Change, people: People) -> dict:
    if change.actor_kind == "qbrix":
        actor = {"kind": "qbrix"}
    elif change.agent_id:
        actor = {
            "kind": "agent",
            "name": people.agent_name(change.agent_id, change.client_name or ""),
            "owner": people.name(change.actor_user_id),
        }
    elif change.connection_id:
        actor = {
            "kind": "connection",
            "name": change.client_name or "a client",
            "on_behalf_of": people.name(change.actor_user_id),
        }
    else:
        actor = {"kind": "member", "name": people.name(change.actor_user_id)}
        if change.api_key_id:
            actor["via"] = "the API"
    return {"kind": "actor", "actor": actor}


def _target_pieces(target: dict) -> list[dict]:
    name = target["name"]
    if target["type"] in ("loop", "metric") and name:
        return [{"kind": target["type"], "name": name}]
    words = f"{target['type']} {name}" if name else f"the {target['type']}"
    return [{"kind": "text", "text": words}]


def pieces(
    change: Change,
    target: dict,
    people: People,
    count: int = 1,
    undone_kind: str | None = None,
) -> list[dict]:
    """the sentence as typed parts: who, one verb per kind, the target. what
    changed stays in the diff, so a value never lands in the sentence."""
    verb = f"made {count} changes to" if count > 1 else verb_for(change, undone_kind)
    return [
        _actor_piece(change, people),
        {"kind": "text", "text": f" {verb} "},
        *_target_pieces(target),
        {"kind": "text", "text": f"{_with_chances(change) if count == 1 else ''}."},
    ]


def _with_chances(change: Change) -> str:
    """the chances a launch or a new cycle started with, which its sentence
    says: they are what that change was for."""
    if change.kind not in ("loop.launch", "cycle.start"):
        return ""
    chances = _controls(change.after or {}).get("chances")
    if chances is None:
        return ""
    asked = change.status in ("waiting", "declined")
    return f" with chances {chances_split(chances, asked=asked)}"


def workspace_entry(
    changes: Sequence[Change],
    people: People,
    targets: Mapping[tuple[str, str], TargetName],
    undoers: Mapping[str, Change],
    undone_kinds: Mapping[str, str] | None = None,
) -> dict:
    """one row of the workspace's changes: a change, or a fold of them newest
    first. a fold reads as its newest, and its diff runs from the oldest's
    before to the newest's after."""
    newest = changes[0]
    oldest = changes[-1]
    target = _target(newest, targets)
    undoer = undoers.get(newest.id)
    undone_kind = (undone_kinds or {}).get(newest.undoes_id or "")
    return {
        **history_entry(newest, people, undone_kind),
        "api_key_id": newest.api_key_id,
        "target": target,
        "before": oldest.before,
        "after": newest.after,
        "pieces": pieces(newest, target, people, len(changes), undone_kind),
        "diff": diff(
            oldest.before,
            newest.after,
            waiting=newest.status in ("waiting", "declined"),
        ),
        "undoable": is_undoable(newest.kind, newest.before, newest.after)
        and newest.status == "applied",
        "not_undoable_reason": not_undoable_reason(
            newest.kind, newest.before, newest.after
        ),
        "undone_by": (
            {
                "id": undoer.id,
                "who": who_made(undoer, people),
                "at": undoer.created_at.isoformat(),
            }
            if undoer
            else None
        ),
        "count": len(changes),
        "first_at": oldest.created_at.isoformat() if oldest.created_at else None,
        "ids": [change.id for change in changes],
    }
