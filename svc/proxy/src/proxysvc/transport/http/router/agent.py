from __future__ import annotations

from typing import Any
from typing import Optional

from fastapi import APIRouter
from fastapi import Depends
from fastapi import status
from pydantic import BaseModel

from proxysvc.core.actor import Actor
from proxysvc.core.error import AgentNameError
from proxysvc.core.error import AgentNameTakenError
from proxysvc.core.error import AgentNotFoundError
from proxysvc.core.error import AgentOwnerError
from proxysvc.service import ProxyService
from proxysvc.transport.http.auth.dependencies import get_current_tenant_id
from proxysvc.transport.http.auth.dependencies import get_person
from proxysvc.transport.http.auth.dependencies import require_scopes
from proxysvc.transport.http.exception import AgentNameTakenException
from proxysvc.transport.http.exception import AgentNotFoundException
from proxysvc.transport.http.exception import InvalidAgentNameException
from proxysvc.transport.http.exception import InvalidAgentOwnerException

router = APIRouter(prefix="/agents", tags=["agents"])

ADMIN = "system:admin"

_proxy_service: Optional[ProxyService] = None


def set_proxy_service(service: ProxyService) -> None:
    global _proxy_service
    _proxy_service = service


def get_proxy_service() -> ProxyService:
    if _proxy_service is None:
        raise RuntimeError("proxy service not initialized")
    return _proxy_service


class PersonRef(BaseModel):
    id: str
    name: str


class OwnerRef(BaseModel):
    id: str
    name: str
    active: bool


class Agent(BaseModel):
    id: str
    name: str
    description: str
    owner: OwnerRef
    created_by: Optional[PersonRef] = None
    created_at: str
    updated_at: str


class AgentList(BaseModel):
    agents: list[Agent]


class AgentEvent(BaseModel):
    id: str
    what: str
    by: PersonRef
    at: str
    detail: Optional[dict[str, Any]] = None


class AgentEvents(BaseModel):
    events: list[AgentEvent]


class AgentRequest(BaseModel):
    name: str
    description: str = ""
    owner_id: str


class AgentEdit(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None


class AgentOwner(BaseModel):
    owner_id: str


@router.get(
    "",
    status_code=status.HTTP_200_OK,
    response_model=AgentList,
    response_model_exclude_none=True,
)
async def list_agents(
    tenant_id: str = Depends(get_current_tenant_id),
    actor: Actor = Depends(get_person),
    user=Depends(require_scopes([ADMIN])),
):
    """the workspace's agents, with their owners."""
    return {"agents": await get_proxy_service().agents.list(tenant_id)}


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=Agent,
    response_model_exclude_none=True,
)
async def create_agent(
    body: AgentRequest,
    tenant_id: str = Depends(get_current_tenant_id),
    actor: Actor = Depends(get_person),
    user=Depends(require_scopes([ADMIN])),
):
    """create an agent with one owner, an active member of the workspace."""
    try:
        return await get_proxy_service().agents.create(
            tenant_id,
            name=body.name,
            description=body.description,
            owner_id=body.owner_id,
            actor=actor,
        )
    except AgentNameError as e:
        raise InvalidAgentNameException(str(e))
    except AgentNameTakenError as e:
        raise AgentNameTakenException(str(e))
    except AgentOwnerError as e:
        raise InvalidAgentOwnerException(str(e))


@router.get(
    "/{agent_id}",
    status_code=status.HTTP_200_OK,
    response_model=Agent,
    response_model_exclude_none=True,
)
async def get_agent(
    agent_id: str,
    tenant_id: str = Depends(get_current_tenant_id),
    actor: Actor = Depends(get_person),
    user=Depends(require_scopes([ADMIN])),
):
    try:
        return await get_proxy_service().agents.get(tenant_id, agent_id)
    except AgentNotFoundError as e:
        raise AgentNotFoundException(str(e))


@router.patch(
    "/{agent_id}",
    status_code=status.HTTP_200_OK,
    response_model=Agent,
    response_model_exclude_none=True,
)
async def edit_agent(
    agent_id: str,
    body: AgentEdit,
    tenant_id: str = Depends(get_current_tenant_id),
    actor: Actor = Depends(get_person),
    user=Depends(require_scopes([ADMIN])),
):
    """rename an agent or change its description."""
    try:
        return await get_proxy_service().agents.edit(
            tenant_id,
            agent_id,
            name=body.name,
            description=body.description,
            actor=actor,
        )
    except AgentNameError as e:
        raise InvalidAgentNameException(str(e))
    except AgentNameTakenError as e:
        raise AgentNameTakenException(str(e))
    except AgentNotFoundError as e:
        raise AgentNotFoundException(str(e))


@router.post(
    "/{agent_id}/owner",
    status_code=status.HTTP_200_OK,
    response_model=Agent,
    response_model_exclude_none=True,
)
async def change_agent_owner(
    agent_id: str,
    body: AgentOwner,
    tenant_id: str = Depends(get_current_tenant_id),
    actor: Actor = Depends(get_person),
    user=Depends(require_scopes([ADMIN])),
):
    """give an agent to another owner, an active member of the workspace."""
    try:
        return await get_proxy_service().agents.change_owner(
            tenant_id, agent_id, body.owner_id, actor=actor
        )
    except AgentOwnerError as e:
        raise InvalidAgentOwnerException(str(e))
    except AgentNotFoundError as e:
        raise AgentNotFoundException(str(e))


@router.delete("/{agent_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_agent(
    agent_id: str,
    tenant_id: str = Depends(get_current_tenant_id),
    actor: Actor = Depends(get_person),
    user=Depends(require_scopes([ADMIN])),
):
    """remove an agent. its row stays, so history keeps its name."""
    try:
        await get_proxy_service().agents.remove(tenant_id, agent_id, actor=actor)
    except AgentNotFoundError as e:
        raise AgentNotFoundException(str(e))


@router.get(
    "/{agent_id}/events",
    status_code=status.HTTP_200_OK,
    response_model=AgentEvents,
    response_model_exclude_none=True,
)
async def agent_events(
    agent_id: str,
    tenant_id: str = Depends(get_current_tenant_id),
    actor: Actor = Depends(get_person),
    user=Depends(require_scopes([ADMIN])),
):
    """what admins did to an agent, newest first."""
    try:
        return {"events": await get_proxy_service().agents.events(tenant_id, agent_id)}
    except AgentNotFoundError as e:
        raise AgentNotFoundException(str(e))
