from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import datetime
from datetime import timezone

from sqlalchemy.exc import IntegrityError

from qbrixstore.postgres.models import Agent
from qbrixstore.postgres.session import get_session

from proxysvc.core.actor import Actor
from proxysvc.core.error import AgentNameTakenError
from proxysvc.core.error import AgentNotFoundError
from proxysvc.core.error import AgentOwnerError
from proxysvc.core.error import AgentUnavailableError
from proxysvc.core.principal import Principal
from proxysvc.mod.agent.repository import AgentRepository
from proxysvc.mod.agent.rule import name_of
from proxysvc.mod.agent.serialize import agent_to_dict
from proxysvc.mod.agent.serialize import event_to_dict

logger = logging.getLogger(__name__)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _taken(name: str) -> AgentNameTakenError:
    return AgentNameTakenError(f"an agent named {name!r} already exists")


class AgentService:
    """the workspace's agents, which act with their owner's role.

    a setting admins manage, not a change: every write adds one row to the
    agent's events and none to the change log. removing keeps the row, so
    history keeps the agent's name.
    """

    def __init__(self, *, clock: Callable[[], datetime] = _now):
        self._clock = clock

    async def list(self, tenant_id: str) -> list[dict]:
        async with get_session() as session:
            repo = AgentRepository(session, tenant_id)
            agents = await repo.list()
            users = await repo.users(
                {a.owner_id for a in agents} | {a.created_by_id or "" for a in agents}
            )
            return [agent_to_dict(a, users) for a in agents]

    async def get(self, tenant_id: str, agent_id: str) -> dict:
        async with get_session() as session:
            repo = AgentRepository(session, tenant_id)
            return await self._entry(repo, await self._find(repo, agent_id))

    async def create(
        self,
        tenant_id: str,
        *,
        name: str,
        description: str,
        owner_id: str,
        actor: Actor,
    ) -> dict:
        name = name_of(name)
        async with get_session() as session:
            repo = AgentRepository(session, tenant_id)
            await self._check_owner(repo, owner_id)
            if await repo.named(name) is not None:
                raise _taken(name)
            now = self._clock()
            try:
                agent = await repo.create(
                    name=name,
                    description=description.strip(),
                    owner_id=owner_id,
                    created_by_id=actor.user_id,
                    now=now,
                )
            except IntegrityError as e:
                raise _taken(name) from e
            await repo.record(
                agent.id,
                "created",
                by_user_id=actor.user_id,
                at=now,
                detail={
                    "name": agent.name,
                    "description": agent.description,
                    "owner_id": owner_id,
                },
            )
            found = await self._entry(repo, agent)
        logger.info(f"created agent {found['id']} in tenant {tenant_id}")
        return found

    async def edit(
        self,
        tenant_id: str,
        agent_id: str,
        *,
        name: str | None = None,
        description: str | None = None,
        actor: Actor,
    ) -> dict:
        """rename and re-describe in one write; each part that changes adds
        its own event."""
        async with get_session() as session:
            repo = AgentRepository(session, tenant_id)
            agent = await self._find(repo, agent_id)
            now = self._clock()
            if name is not None:
                name = name_of(name)
                if name != agent.name:
                    other = await repo.named(name)
                    if other is not None and other.id != agent.id:
                        raise _taken(name)
                    before, agent.name = agent.name, name
                    await repo.record(
                        agent.id,
                        "renamed",
                        by_user_id=actor.user_id,
                        at=now,
                        detail={"before": before, "after": name},
                    )
            if description is not None:
                description = description.strip()
                if description != agent.description:
                    before, agent.description = agent.description, description
                    await repo.record(
                        agent.id,
                        "described",
                        by_user_id=actor.user_id,
                        at=now,
                        detail={"before": before, "after": description},
                    )
            if session.is_modified(agent):
                agent.updated_at = now
            try:
                await session.flush()
            except IntegrityError as e:
                raise _taken(name or agent.name) from e
            return await self._entry(repo, agent)

    async def rename(
        self, tenant_id: str, agent_id: str, name: str, *, actor: Actor
    ) -> dict:
        return await self.edit(tenant_id, agent_id, name=name, actor=actor)

    async def describe(
        self, tenant_id: str, agent_id: str, description: str, *, actor: Actor
    ) -> dict:
        return await self.edit(
            tenant_id, agent_id, description=description, actor=actor
        )

    async def change_owner(
        self, tenant_id: str, agent_id: str, owner_id: str, *, actor: Actor
    ) -> dict:
        """the new owner must be an active member of the workspace."""
        async with get_session() as session:
            repo = AgentRepository(session, tenant_id)
            agent = await self._find(repo, agent_id)
            await self._check_owner(repo, owner_id)
            if owner_id != agent.owner_id:
                now = self._clock()
                before, agent.owner_id = agent.owner_id, owner_id
                agent.updated_at = now
                await repo.record(
                    agent.id,
                    "owner_changed",
                    by_user_id=actor.user_id,
                    at=now,
                    detail={"before": before, "after": owner_id},
                )
            return await self._entry(repo, agent)

    async def remove(self, tenant_id: str, agent_id: str, *, actor: Actor) -> None:
        async with get_session() as session:
            repo = AgentRepository(session, tenant_id)
            agent = await self._find(repo, agent_id)
            now = self._clock()
            agent.removed_at = now
            agent.updated_at = now
            await repo.record(
                agent.id,
                "removed",
                by_user_id=actor.user_id,
                at=now,
                detail={"name": agent.name},
            )
        logger.info(f"removed agent {agent_id} in tenant {tenant_id}")

    async def events(self, tenant_id: str, agent_id: str) -> list[dict]:
        """the agent's settings record, newest first, also once it is removed."""
        async with get_session() as session:
            repo = AgentRepository(session, tenant_id)
            if await repo.get(agent_id, removed=True) is None:
                raise AgentNotFoundError(f"agent {agent_id} not found")
            events = await repo.events(agent_id)
            users = await repo.users({e.by_user_id for e in events})
            return [event_to_dict(e, users) for e in events]

    async def principal(
        self, tenant_id: str, agent_id: str, request_id: str = ""
    ) -> Principal:
        """who the agent acts as: its owner, with the owner's role as it is
        now and the default levels. refused while the agent is removed or its
        owner is deactivated, and allowed again once the owner is active."""
        async with get_session() as session:
            repo = AgentRepository(session, tenant_id)
            agent = await repo.get(agent_id, removed=True)
            if agent is None:
                raise AgentNotFoundError(f"agent {agent_id} not found")
            if agent.removed_at is not None:
                raise AgentUnavailableError("this agent was removed")
            owner = await repo.owner(agent.owner_id)
            if owner is None:
                raise AgentUnavailableError("this agent's owner is deactivated")
            return Principal(
                actor=Actor.agent(
                    owner.id,
                    agent_id=agent.id,
                    agent_name=agent.name,
                    request_id=request_id,
                ),
                tenant_id=tenant_id,
                role=owner.role,
                levels={},
            )

    @staticmethod
    async def _find(repo: AgentRepository, agent_id: str) -> Agent:
        agent = await repo.get(agent_id)
        if agent is None:
            raise AgentNotFoundError(f"agent {agent_id} not found")
        return agent

    @staticmethod
    async def _check_owner(repo: AgentRepository, owner_id: str) -> None:
        if await repo.owner(owner_id) is None:
            raise AgentOwnerError(
                "an agent's owner must be an active member of the workspace"
            )

    @staticmethod
    async def _entry(repo: AgentRepository, agent: Agent) -> dict:
        users = await repo.users({agent.owner_id, agent.created_by_id or ""})
        return agent_to_dict(agent, users)
