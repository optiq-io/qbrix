from __future__ import annotations

from collections.abc import Iterable
from collections.abc import Mapping

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from qbrixstore.postgres.models import Agent
from qbrixstore.postgres.models import User

FORMER_MEMBER = "former member"


class People:
    """the names of the people one response mentions, read in one query.

    ids are kept without a foreign key wherever history must outlive a user, so
    a missing user is a former member, never an error.
    """

    def __init__(
        self, names: Mapping[str, str], agents: Mapping[str, str] | None = None
    ):
        self._names = dict(names)
        self._agents = dict(agents or {})

    @classmethod
    async def load(
        cls,
        session: AsyncSession,
        tenant_id: str,
        user_ids: Iterable[str],
        agent_ids: Iterable[str] = (),
    ) -> People:
        """agent_ids are read with their names as they are now, removed or not."""
        ids = {user_id for user_id in user_ids if user_id}
        names: dict[str, str] = {}
        if ids:
            stmt = select(User.id, User.name, User.email).where(
                User.tenant_id == tenant_id, User.id.in_(ids)
            )
            rows = (await session.execute(stmt)).all()
            names = {row.id: row.name or row.email for row in rows}
        wanted = {agent_id for agent_id in agent_ids if agent_id}
        agents: dict[str, str] = {}
        if wanted:
            stmt = select(Agent.id, Agent.name).where(
                Agent.tenant_id == tenant_id, Agent.id.in_(wanted)
            )
            agents = {row.id: row.name for row in (await session.execute(stmt)).all()}
        return cls(names, agents)

    def name(self, user_id: str) -> str:
        return self._names.get(user_id, FORMER_MEMBER)

    def agent_name(self, agent_id: str, acted_as: str = "") -> str:
        """an agent's name now; the name it had when it acted if the row is gone."""
        return self._agents.get(agent_id) or acted_as or "an agent"
