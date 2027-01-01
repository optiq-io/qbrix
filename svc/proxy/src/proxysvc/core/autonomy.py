"""how much a connection may do on its own, per kind of change.

every kind a connection can make has a level and a default; reads have none.
a connection stores only the levels its person moved off the default.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Literal
from typing import get_args

Level = Literal["own", "notify", "ask"]
LEVELS: tuple[Level, ...] = get_args(Level)


@dataclass(frozen=True, slots=True)
class Kind:
    name: str
    default: Level
    on_loop: bool


# no change is recorded with this kind: it is the level a call with cycle
# controls, such as set chances, is checked against
CYCLE_CONTROL = "cycle.control"

KINDS: tuple[Kind, ...] = (
    Kind("loop.create", "own", on_loop=False),
    Kind("metric.create", "own", on_loop=False),
    Kind("note.add", "own", on_loop=True),
    Kind("loop.launch", "ask", on_loop=True),
    Kind("cycle.start", "ask", on_loop=True),
    Kind(CYCLE_CONTROL, "ask", on_loop=True),
    Kind("loop.retire", "ask", on_loop=True),
    Kind("loop.rename", "notify", on_loop=True),
    Kind("brief.update", "notify", on_loop=True),
    Kind("loop.pause", "notify", on_loop=True),
    Kind("loop.resume", "notify", on_loop=True),
    Kind("loop.commit", "notify", on_loop=True),
    Kind("loop.reopen", "notify", on_loop=True),
    Kind("cycle.reset", "notify", on_loop=True),
    Kind("delivery.update", "notify", on_loop=True),
    Kind("context.update", "notify", on_loop=True),
    Kind("engine.version", "notify", on_loop=True),
    Kind("metric.update", "notify", on_loop=False),
    Kind("metric.delete", "notify", on_loop=False),
)

DEFAULTS: dict[str, Level] = {kind.name: kind.default for kind in KINDS}

ON_LOOP: tuple[str, ...] = tuple(kind.name for kind in KINDS if kind.on_loop)

NOT_BY_CONNECTIONS = frozenset(
    {
        "loop.delete",
        "engine.minor",
        "cycle.chances_ended",
        "connection.levels",
    }
)


def checked_against(kind: str, args: Mapping[str, object]) -> tuple[str, ...]:
    """the kinds whose levels a call of this kind is checked against. it takes
    the strictest of them."""
    also = ("context.update",) if kind == "cycle.start" and "context" in args else ()
    if args.get("chances") is None:
        return (kind, *also)
    changes = bool(also) or any(
        args.get(name) is not None
        for name in ("options", "engine", "metric", "fallback")
    )
    if kind == "cycle.start" and not changes:
        return (CYCLE_CONTROL,)
    return (CYCLE_CONTROL, kind, *also)


def level_of(kind: str, overrides: Mapping[str, str]) -> Level:
    return overrides.get(kind, DEFAULTS[kind])


def levels(overrides: Mapping[str, str]) -> list[dict]:
    """every kind with its level and its default, in the order of KINDS."""
    return [
        {
            "kind": kind.name,
            "level": level_of(kind.name, overrides),
            "default": kind.default,
        }
        for kind in KINDS
    ]


def changed(overrides: Mapping[str, str]) -> list[dict]:
    """the kinds whose level is off its default."""
    return [entry for entry in levels(overrides) if entry["level"] != entry["default"]]


def by_level(overrides: Mapping[str, str] | None = None) -> dict[Level, list[str]]:
    """every kind grouped by its level: the defaults, as a new connection
    starts, or with a connection's overrides."""
    overrides = overrides or {}
    return {
        level: [kind.name for kind in KINDS if level_of(kind.name, overrides) == level]
        for level in LEVELS
    }


def moved(
    before: Mapping[str, str], after: Mapping[str, str]
) -> list[tuple[str, Level, Level]]:
    """the kinds whose level differs between two sets of overrides, in the
    order of KINDS."""
    return [
        (kind.name, level_of(kind.name, before), level_of(kind.name, after))
        for kind in KINDS
        if level_of(kind.name, before) != level_of(kind.name, after)
    ]


def normalise(overrides: Mapping[str, str]) -> dict[str, Level]:
    """the overrides worth storing: known kinds off their default."""
    return {
        kind: level
        for kind, level in overrides.items()
        if kind in DEFAULTS and level != DEFAULTS[kind]
    }


def check(levels_by_kind: Mapping[str, str]) -> None:
    """refuse a kind that takes no level, or a level that doesn't exist."""
    for kind, level in levels_by_kind.items():
        if kind not in DEFAULTS:
            raise ValueError(f"{kind!r} is not a kind of change that takes a level")
        if level not in LEVELS:
            raise ValueError(
                f"{level!r} is not a level; use one of {', '.join(LEVELS)}"
            )
