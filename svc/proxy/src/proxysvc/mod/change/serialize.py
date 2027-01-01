from __future__ import annotations

from typing import Any

from pydantic import BaseModel

from qbrixstore.postgres.models import Change

from proxysvc.mod.people import People
from proxysvc.mod.change.note import NOTE
from proxysvc.mod.change.undo import is_undoable

VERBS = {
    "loop.create": "created",
    "loop.launch": "launched",
    "loop.rename": "renamed",
    "loop.commit": "committed",
    "loop.reopen": "reopened",
    "loop.pause": "paused",
    "loop.resume": "resumed",
    "loop.retire": "retired",
    "loop.delete": "deleted",
    "cycle.start": "started a new cycle of",
    "cycle.reset": "reset",
    "delivery.update": "changed the delivery of",
    "context.update": "changed the context of",
    "brief.update": "changed the brief of",
    "engine.version": "changed the engine version of",
    "engine.minor": "updated the engine of",
    "cycle.chances_ended": "ended the set chances of",
    "metric.create": "created",
    "metric.update": "changed",
    "metric.delete": "deleted",
    "note.add": "added a note to",
    "connection.levels": "changed the levels of",
}
_ANY_KIND = "changed"
_METRIC_ON_LOOP = "changed the metric of"

UNDOING = {
    "loop.create": "the creation of",
    "loop.rename": "the rename of",
    "loop.commit": "the commit of",
    "loop.reopen": "the reopening of",
    "loop.pause": "the pause of",
    "loop.resume": "the resumption of",
    "brief.update": "the change to the brief of",
    "delivery.update": "the change to the delivery of",
    "context.update": "the change to the context of",
    "engine.version": "the change to the engine version of",
    "metric.create": "the creation of",
    "metric.update": "the change to",
    "connection.levels": "the change to the levels of",
}
_ANY_UNDOING = "a change to"

ASKING = {
    "loop.create": "create",
    "loop.launch": "launch",
    "loop.rename": "rename",
    "loop.commit": "commit",
    "loop.reopen": "reopen",
    "loop.pause": "pause",
    "loop.resume": "resume",
    "loop.retire": "retire",
    "cycle.start": "start a new cycle of",
    "cycle.reset": "reset",
    "delivery.update": "change the delivery of",
    "context.update": "change the context of",
    "engine.version": "change the engine version of",
    "brief.update": "change the brief of",
    "metric.create": "create",
    "metric.update": "change",
    "metric.delete": "delete",
    "note.add": "add a note to",
}


def verb_of(kind: str) -> str:
    return VERBS.get(kind, _ANY_KIND)


def verb_for(change: Change, undone_kind: str | None = None) -> str:
    """the verb as the change stands: done, asked for, or asked for and
    turned down. an undo names what it undid, by the undone change's kind,
    since its own kind is the inverse's."""
    if change.undoes_id is not None:
        undoing = UNDOING.get(undone_kind or "", _ANY_UNDOING)
        if change.status == "waiting":
            return f"asks to undo {undoing}"
        if change.status == "declined":
            return f"asked to undo {undoing}"
        return f"undid {undoing}"
    if change.status == "waiting":
        return f"asks to {ASKING.get(change.kind, 'change')}"
    if change.status == "declined":
        return f"asked to {ASKING.get(change.kind, 'change')}"
    if change.kind == "metric.update" and change.target_type == "loop":
        return _METRIC_ON_LOOP
    return verb_of(change.kind)


def snapshot(value: Any) -> Any:
    """a json-safe copy of a serialized object, for a change's before and after."""
    if isinstance(value, BaseModel):
        return value.model_dump(mode="json")
    if isinstance(value, dict):
        return {key: snapshot(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [snapshot(item) for item in value]
    return value


def who_made(change: Change, people: People) -> dict:
    """an agent's change reads as its owner's, whose name this gives."""
    by_qbrix = change.actor_kind == "qbrix"
    return {
        "kind": change.actor_kind,
        "user_id": None if by_qbrix else change.actor_user_id,
        "name": None if by_qbrix else people.name(change.actor_user_id),
    }


def agent_of(change: Change, people: People) -> dict | None:
    if not change.agent_id:
        return None
    return {
        "id": change.agent_id,
        "name": people.agent_name(change.agent_id, change.client_name or ""),
    }


def history_entry(
    change: Change, people: People, undone_kind: str | None = None
) -> dict:
    """a change as history reads it: what, when, who and through what, why.

    a connection acts for its person, so it reads as that person via the
    client; an agent acts for its owner, so it reads as the owner with the
    agent beside; a change by qbrix has no person.
    """
    return {
        "id": change.id,
        "kind": change.kind,
        "verb": verb_for(change, undone_kind),
        "at": change.created_at.isoformat() if change.created_at else None,
        "status": change.status,
        "who": who_made(change, people),
        "via": (
            {"connection_id": change.connection_id, "client": change.client_name}
            if change.connection_id
            else None
        ),
        "agent": agent_of(change, people),
        "reason": change.reason,
        "evidence": change.evidence,
        "note": change.after["text"] if change.kind == NOTE else None,
        "request_id": change.request_id,
        "undoes_id": change.undoes_id,
        "level": change.level,
        "asked_at": change.asked_at.isoformat() if change.asked_at else None,
        "decision": decision_of(change, people),
    }


def decision_of(change: Change, people: People) -> dict | None:
    """who answered a change that asked first, where, and why when declined."""
    if change.decided_by_user_id is None:
        return None
    return {
        "answer": "declined" if change.status == "declined" else "approved",
        "who": {
            "kind": "member",
            "user_id": change.decided_by_user_id,
            "name": people.name(change.decided_by_user_id),
        },
        "at": change.decided_at.isoformat() if change.decided_at else None,
        "where": change.decided_in,
        "reason": change.decision_reason,
    }


def change_to_dict(change: Change) -> dict:
    return {
        "id": change.id,
        "kind": change.kind,
        "target_type": change.target_type,
        "target_id": change.target_id,
        "actor": {
            "kind": change.actor_kind,
            "user_id": change.actor_user_id,
            "connection_id": change.connection_id,
            "agent_id": change.agent_id,
            "client_name": change.client_name,
            "api_key_id": change.api_key_id,
        },
        "request_id": change.request_id,
        "reason": change.reason,
        "evidence": change.evidence,
        "before": change.before,
        "after": change.after,
        "status": change.status,
        "undoable": is_undoable(change.kind, change.before, change.after)
        and change.status == "applied",
        "undoes_id": change.undoes_id,
        "created_at": change.created_at.isoformat() if change.created_at else None,
    }
