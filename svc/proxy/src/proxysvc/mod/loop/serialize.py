from __future__ import annotations

from qbrixcore.engine import Resolved
from qbrixstore.postgres.models import Cycle
from qbrixstore.postgres.models import Loop
from qbrixstore.postgres.models import LoopOption

from proxysvc.mod.loop.control import public_controls
from proxysvc.mod.loop.delivery import delivery_of
from proxysvc.mod.people import People


def _stamp(value) -> str | None:
    return value.isoformat() if value else None


def option_to_dict(option: LoopOption) -> dict:
    return {
        "id": option.id,
        "key": option.key,
        "name": option.name,
        "config": option.config or {},
    }


def cycle_to_dict(cycle: Cycle) -> dict:
    version = cycle.metric_version
    return {
        "id": cycle.id,
        "number": cycle.number,
        "engine": cycle.engine,
        "engine_version": cycle.engine_version,
        "metric_version": f"{version.major}.{version.minor}",
        "context": cycle.context_schema,
        "controls": public_controls(cycle.controls),
        "started_at": _stamp(cycle.started_at),
        "ended_at": _stamp(cycle.ended_at),
    }


def loop_to_dict(loop: Loop, people: People) -> dict:
    metric = loop.metric
    version = metric.versions[-1]
    return {
        "id": loop.id,
        "key": loop.key,
        "name": loop.name,
        "purpose": loop.purpose,
        "metric": {
            "id": metric.id,
            "name": metric.name,
            "type": metric.type,
            "version": f"{version.major}.{version.minor}",
            "semantic": version.semantic,
            "window_seconds": version.window_sec,
        },
        "engine": loop.engine,
        "state": loop.state,
        "paused_from": loop.paused_from,
        "committed": loop.committed_key,
        "live_since": _stamp(loop.live_since),
        "owner": {
            "id": loop.owner_user_id,
            "name": people.name(loop.owner_user_id),
        },
        "fallback": loop.fallback_key,
        "delivery": delivery_of(loop.delivery).model_dump(mode="json"),
        "context": loop.context_schema,
        "options": [option_to_dict(option) for option in loop.options],
        "cycle": cycle_to_dict(loop.cycles[-1]) if loop.cycles else None,
        "created_at": _stamp(loop.created_at),
        "updated_at": _stamp(loop.updated_at),
    }


def cycle_record(tenant_id: str, loop: Loop, cycle: Cycle, resolved: Resolved) -> dict:
    """a live cycle as the record motor serves and cortex trains, under the
    cycle's id: the options are the arms, in the cycle's order."""
    return {
        "id": cycle.id,
        "tenant_id": tenant_id,
        "loop_id": loop.id,
        "name": loop.name,
        "pool_id": loop.id,
        "pool": {
            "id": loop.id,
            "name": loop.key,
            "arms": [
                {
                    "id": option["id"],
                    "name": option["key"],
                    "index": index,
                    "is_active": True,
                    "metadata": option["config"],
                }
                for index, option in enumerate(cycle.options)
            ],
        },
        "policy": resolved.policy_cls.name,
        "policy_params": dict(resolved.fixed_params),
        "enabled": True,
    }
