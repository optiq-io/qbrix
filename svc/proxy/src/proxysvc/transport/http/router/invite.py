from __future__ import annotations

from fastapi import APIRouter
from fastapi import Depends
from fastapi import status

from proxysvc.core.error import InviteLimitError
from proxysvc.mod.auth import operator
from proxysvc.transport.http.auth.dependencies import require_admin_user
from proxysvc.transport.http.exception import BadRequestException
from proxysvc.transport.http.exception import InviteLimitException
from proxysvc.transport.http.exception import NotFoundException
from proxysvc.transport.http.router.auth import InviteResponse

router = APIRouter(prefix="/auth/workspace/invites", tags=["authentication"])


@router.post(
    "/{invite_id}/resend",
    status_code=status.HTTP_201_CREATED,
    response_model=InviteResponse,
)
async def resend_invite(
    invite_id: str,
    admin_user=Depends(require_admin_user),
) -> InviteResponse:
    """replace a pending invite with a fresh link. admin only."""
    try:
        invite = await operator.auth_operator.resend_invite(
            invite_id, admin_user.tenant_id, admin_user.id
        )
    except InviteLimitError as e:
        raise InviteLimitException(str(e), headers={"Retry-After": str(e.retry_after)})
    except ValueError as e:
        raise BadRequestException(str(e))
    if invite is None:
        raise NotFoundException("invite not found or already used")
    return InviteResponse(**invite)
