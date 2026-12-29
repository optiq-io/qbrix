import logging
from typing import Optional

from fastapi import APIRouter
from fastapi import status
from fastapi import Depends
from fastapi import Query
from pydantic import BaseModel

from qbrixstore.redis import LATENCY_MAX_WINDOW_MINUTES

from proxysvc.transport.http.auth.dependencies import get_current_user_id
from proxysvc.transport.http.auth.dependencies import get_current_tenant_id
from proxysvc.transport.http.auth.dependencies import require_scopes
from proxysvc.service import ProxyService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/runtime", tags=["runtime"])
status_router = APIRouter(prefix="/runtime", tags=["runtime"])


# module-level proxy service instance, set via set_proxy_service()
_proxy_service: Optional[ProxyService] = None


def set_proxy_service(service: ProxyService) -> None:
    """set the proxy service instance for this router."""
    global _proxy_service
    _proxy_service = service


def get_proxy_service() -> ProxyService:
    """get the proxy service instance."""
    if _proxy_service is None:
        raise RuntimeError("proxy service not initialized")
    return _proxy_service


class StreamHealthResponse(BaseModel):
    healthy: bool


class ServiceHealthResponse(BaseModel):
    service: str
    status: str


class ServicesResponse(BaseModel):
    storage: bool
    deciding: bool
    learning: bool


class LearningResponse(BaseModel):
    lag_ms: Optional[int]
    checked_at: Optional[str]
    behind: bool


class WorkspaceStatusResponse(BaseModel):
    version: str
    services: ServicesResponse
    learning: LearningResponse


@status_router.get(
    "/status",
    status_code=status.HTTP_200_OK,
    response_model=WorkspaceStatusResponse,
)
async def get_workspace_status(
    _user=Depends(require_scopes(["runtime:read"])),
) -> WorkspaceStatusResponse:
    """the install's version, whether its services answer, and how far
    learning trails the ledger, in one read."""
    current = await get_proxy_service().status()
    return WorkspaceStatusResponse.model_validate(current, from_attributes=True)


class TimingResponse(BaseModel):
    count: int
    p50_ms: Optional[float]
    p95_ms: Optional[float]
    p99_ms: Optional[float]


class DecidingResponse(BaseModel):
    without_context: TimingResponse
    with_context: TimingResponse


class WorkspaceLatencyResponse(BaseModel):
    minutes: int
    answering: TimingResponse
    deciding: DecidingResponse


@router.get(
    "/latency",
    status_code=status.HTTP_200_OK,
    response_model=WorkspaceLatencyResponse,
)
async def get_workspace_latency(
    minutes: int = Query(default=5, ge=1, le=LATENCY_MAX_WINDOW_MINUTES),
    tenant_id: str = Depends(get_current_tenant_id),
    _user=Depends(require_scopes(["runtime:read"])),
) -> WorkspaceLatencyResponse:
    """how long the workspace's selects on live loops took inside qbrix over
    the last minutes, across every replica."""
    current = await get_proxy_service().latency(tenant_id, minutes)
    return WorkspaceLatencyResponse.model_validate(current, from_attributes=True)


@router.get(
    "/redis/health",
    status_code=status.HTTP_200_OK,
    response_model=ServiceHealthResponse,
)
async def get_redis_health(
    tenant_id: str = Depends(get_current_tenant_id),  # noqa
    user_id: str = Depends(get_current_user_id),  # noqa
    _user=Depends(require_scopes(["runtime:read"])),
) -> ServiceHealthResponse:
    """redis health check endpoint."""
    svc = get_proxy_service()
    healthy = await svc.health()
    return ServiceHealthResponse(
        service="redis",
        status="healthy" if healthy else "unhealthy",
    )


@router.get(
    "/motor/health",
    status_code=status.HTTP_200_OK,
    response_model=ServiceHealthResponse,
)
async def get_motor_health(
    tenant_id: str = Depends(get_current_tenant_id),  # noqa
    user_id: str = Depends(get_current_user_id),  # noqa
    _user=Depends(require_scopes(["runtime:read"])),
) -> ServiceHealthResponse:
    """motorsvc health check via grpc."""
    svc = get_proxy_service()
    healthy = await svc.motor_health()
    return ServiceHealthResponse(
        service="motorsvc",
        status="healthy" if healthy else "unhealthy",
    )


@router.get(
    "/cortex/health",
    status_code=status.HTTP_200_OK,
    response_model=ServiceHealthResponse,
)
async def get_cortex_health(
    tenant_id: str = Depends(get_current_tenant_id),  # noqa
    user_id: str = Depends(get_current_user_id),  # noqa
    _user=Depends(require_scopes(["runtime:read"])),
) -> ServiceHealthResponse:
    """cortexsvc health check via grpc."""
    svc = get_proxy_service()
    healthy = await svc.cortex_health()
    return ServiceHealthResponse(
        service="cortexsvc",
        status="healthy" if healthy else "unhealthy",
    )
