from __future__ import annotations

from collections.abc import Mapping
from datetime import datetime
from datetime import timezone

from qbrixstore.postgres.models import Agent
from qbrixstore.postgres.models import AgentEvent
from qbrixstore.postgres.models import User

from proxysvc.mod.people import FORMER_MEMBER


def _iso(value: datetime) -> str:
    return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).isoformat()


def _name(user: User | None) -> str:
    return (user.name or user.email) if user else FORMER_MEMBER


def agent_to_dict(agent: Agent, users: Mapping[str, User]) -> dict:
    owner = users.get(agent.owner_id)
    return {
        "id": agent.id,
        "name": agent.name,
        "description": agent.description,
        "owner": {
            "id": agent.owner_id,
            "name": _name(owner),
            "active": bool(owner and owner.is_active),
        },
        "created_by": (
            {"id": agent.created_by_id, "name": _name(users.get(agent.created_by_id))}
            if agent.created_by_id
            else None
        ),
        "created_at": _iso(agent.created_at),
        "updated_at": _iso(agent.updated_at),
    }


def event_to_dict(event: AgentEvent, users: Mapping[str, User]) -> dict:
    return {
        "id": event.id,
        "what": event.what,
        "by": {"id": event.by_user_id, "name": _name(users.get(event.by_user_id))},
        "at": _iso(event.at),
        "detail": event.detail,
    }
