from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from dataclasses import replace

from proxysvc.core import autonomy
from proxysvc.core.actor import Actor


@dataclass(frozen=True, slots=True)
class Principal:
    """who a token acts for, a connection's or an agent's: the actor, the
    person's role as it is now, and the levels it acts at."""

    actor: Actor
    tenant_id: str
    role: str
    levels: Mapping[str, str]

    def level(self, kind: str) -> autonomy.Level:
        return autonomy.level_of(kind, self.levels)

    def acting(self, kind: str, *also: str) -> Actor:
        """the actor for one change, at its level for the kind, or the
        strictest of the kinds a change is also."""
        level = max((self.level(k) for k in (kind, *also)), key=autonomy.LEVELS.index)
        return replace(self.actor, level=level)
