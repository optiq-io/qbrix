from __future__ import annotations

from collections.abc import Collection
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from qbrixstore.postgres.models import Agent
from qbrixstore.postgres.models import AgentEvent
from qbrixstore.postgres.models import User


class AgentRepository:

    def __init__(self, session: AsyncSession, tenant_id: str):
        self._session = session
        self._tenant_id = tenant_id

    async def list(self) -> Sequence[Agent]:
        stmt = (
            select(Agent)
            .where(Agent.tenant_id == self._tenant_id, Agent.removed_at.is_(None))
            .order_by(Agent.created_at, Agent.id)
        )
        return (await self._session.execute(stmt)).scalars().all()

    async def get(self, agent_id: str, *, removed: bool = False) -> Agent | None:
        """an agent of the workspace. a removed one is found only when asked."""
        stmt = select(Agent).where(
            Agent.tenant_id == self._tenant_id, Agent.id == agent_id
        )
        if not removed:
            stmt = stmt.where(Agent.removed_at.is_(None))
        return (await self._session.execute(stmt)).scalar_one_or_none()

    async def named(self, name: str) -> Agent | None:
        stmt = select(Agent).where(
            Agent.tenant_id == self._tenant_id,
            Agent.name == name,
            Agent.removed_at.is_(None),
        )
        return (await self._session.execute(stmt)).scalar_one_or_none()

    async def create(
        self,
        *,
        name: str,
        description: str,
        owner_id: str,
        created_by_id: str,
        now: datetime,
    ) -> Agent:
        agent = Agent(
            tenant_id=self._tenant_id,
            name=name,
            description=description,
            owner_id=owner_id,
            created_by_id=created_by_id,
            created_at=now,
            updated_at=now,
        )
        self._session.add(agent)
        await self._session.flush()
        return agent

    async def record(
        self,
        agent_id: str,
        what: str,
        *,
        by_user_id: str,
        at: datetime,
        detail: dict | None = None,
    ) -> AgentEvent:
        event = AgentEvent(
            tenant_id=self._tenant_id,
            agent_id=agent_id,
            what=what,
            by_user_id=by_user_id,
            at=at,
            detail=detail,
        )
        self._session.add(event)
        await self._session.flush()
        return event

    async def events(self, agent_id: str) -> Sequence[AgentEvent]:
        stmt = (
            select(AgentEvent)
            .where(
                AgentEvent.tenant_id == self._tenant_id,
                AgentEvent.agent_id == agent_id,
            )
            .order_by(AgentEvent.at.desc(), AgentEvent.id.desc())
        )
        return (await self._session.execute(stmt)).scalars().all()

    async def owner(self, user_id: str) -> User | None:
        """a person of the workspace who is active now."""
        stmt = select(User).where(
            User.tenant_id == self._tenant_id,
            User.id == user_id,
            User.is_active.is_(True),
        )
        return (await self._session.execute(stmt)).scalar_one_or_none()

    async def users(self, user_ids: Collection[str]) -> dict[str, User]:
        ids = {user_id for user_id in user_ids if user_id}
        if not ids:
            return {}
        stmt = select(User).where(User.tenant_id == self._tenant_id, User.id.in_(ids))
        return {u.id: u for u in (await self._session.execute(stmt)).scalars().all()}
