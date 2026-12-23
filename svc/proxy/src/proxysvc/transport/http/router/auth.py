import logging
from typing import List
from typing import Literal
from typing import Optional

from fastapi import APIRouter
from fastapi import status
from fastapi import Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from proxysvc.core.address import EmailAddress
from proxysvc.core.error import AlreadyMemberError
from proxysvc.core.error import EmailTakenError
from proxysvc.core.error import IncorrectPasswordError
from proxysvc.core.error import InvalidIdentityError
from proxysvc.core.error import InviteLimitError
from proxysvc.core.error import InvitePendingError
from proxysvc.core.error import LastAdminError
from proxysvc.core.error import MemberDeactivatedError
from proxysvc.core.error import ResetLinkUnavailableError
from proxysvc.core.error import SeatLimitError
from proxysvc.core.error import SignupClosedError
from proxysvc.mod.auth import operator
from proxysvc.config import settings
from proxysvc.transport.http.auth import constant
from proxysvc.transport.http.auth.dependencies import get_current_user
from proxysvc.transport.http.auth.dependencies import get_current_active_user
from proxysvc.transport.http.auth.dependencies import require_admin_user
from proxysvc.transport.http.auth.dependencies import require_feature
from proxysvc.transport.http.exception import InvalidIdentityException
from proxysvc.transport.http.exception import InviteLimitException
from proxysvc.transport.http.exception import SignupClosedException
from proxysvc.transport.http.exception import UserAlreadyExistsException
from proxysvc.transport.http.exception import UnauthorizedException
from proxysvc.transport.http.exception import EmailNotVerifiedException
from proxysvc.transport.http.exception import RateLimitedException
from proxysvc.transport.http.exception import InternalServerException
from proxysvc.transport.http.exception import InvalidTokenException
from proxysvc.transport.http.exception import BadRequestException
from proxysvc.transport.http.exception import NotFoundException
from proxysvc.transport.http.exception import UserNotFoundException
from proxysvc.transport.http.exception import OwnMembershipException
from proxysvc.transport.http.exception import LastAdminException
from proxysvc.transport.http.exception import MemberDeactivatedException
from proxysvc.transport.http.exception import ResetLinkUnavailableException
from proxysvc.transport.http.exception import EmailChangeUnavailableException
from proxysvc.transport.http.exception import IncorrectPasswordException
from proxysvc.transport.http.exception import AlreadyMemberException
from proxysvc.transport.http.exception import InvitePendingException
from proxysvc.transport.http.exception import SeatLimitException

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["authentication"])

RoleType = Literal["admin", "member", "viewer"]


async def _throttle_email(scope: str, email: str, limit: int) -> None:
    """per-email rate limit for unauthenticated auth endpoints.

    complements the per-ip limit in the auth middleware so a single account
    cannot be targeted across many ips (e.g. reset-email bombing). bypassed in
    dev, consistent with the middleware's auth bypass.
    """
    if settings.runenv == "dev":
        return
    allowed, retry_after = await operator.auth_operator.check_auth_endpoint_rate_limit(
        f"{scope}:email", email.lower(), limit
    )
    if not allowed:
        raise RateLimitedException(
            "too many requests for this account - please try again shortly",
            headers={"Retry-After": str(retry_after)},
        )


class UserRegisterRequest(BaseModel):
    """public registration payload — no plan_tier or role by design.

    this endpoint is unauthenticated, so any tier or role it accepted would be
    self-assigned. tiers come from the billing webhook, roles from invites.
    """

    email: EmailAddress
    password: str
    name: str | None = None
    workspace_name: str | None = None
    workspace_slug: str | None = None
    redirect: str | None = None


class UserLoginRequest(BaseModel):
    email: EmailAddress
    password: str


class PlanLimitsResponse(BaseModel):
    """the caller's tenant's limits. -1 = unlimited."""

    included_selections_per_month: int
    max_api_keys: int
    max_seats: int


class TenantUsageResponse(BaseModel):
    """workspace-wide counts."""

    api_keys: int
    seats: int
    selections_this_period: Optional[int] = None
    period_start: Optional[float] = None
    period_end: Optional[float] = None


class UserResponse(BaseModel):
    id: str
    email: str
    name: Optional[str] = None
    # null outside the cloud edition, where no tier is sold
    plan_tier: Optional[str] = None
    role: str
    created_at: float
    is_active: bool
    email_verified: bool = False
    # the console derives its gates from these rather than from the tier:
    # granted in features, locked (upgradeable) in locked_features, absent in
    # neither
    edition: str
    features: List[str] = []
    locked_features: List[str] = []
    limits: Optional[PlanLimitsResponse] = None
    # only on register/login/profile: it costs four counts and a redis read,
    # which on a member list would multiply by the number of members
    usage: Optional[TenantUsageResponse] = None


def _user_response(user, *, usage: TenantUsageResponse | None = None) -> UserResponse:
    entitlements = operator.auth_operator.entitlements
    return UserResponse(
        id=user.id,
        email=user.email,
        name=user.name,
        plan_tier=user.plan_tier if entitlements.edition == "cloud" else None,
        role=user.role,
        created_at=user.created_at,
        is_active=user.is_active,
        email_verified=user.email_verified,
        edition=entitlements.edition,
        features=sorted(entitlements.features(user.plan_tier)),
        locked_features=sorted(entitlements.locked_features(user.plan_tier)),
        limits=PlanLimitsResponse(**entitlements.limits(user.plan_tier)),
        usage=usage,
    )


async def _tenant_usage(tenant_id: str) -> TenantUsageResponse | None:
    """usage for a session response — a readout, so a failure here must not
    cost the caller their login."""
    try:
        return TenantUsageResponse(
            **await operator.auth_operator.get_tenant_usage(tenant_id)
        )
    except Exception as e:
        logger.warning(f"could not resolve tenant usage for {tenant_id}: {e}")
        return None


class LoginResponse(BaseModel):
    user: UserResponse
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class RefreshTokenRequest(BaseModel):
    refresh_token: str


class RefreshTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UpdateProfileRequest(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


class ChangePasswordResponse(BaseModel):
    message: str
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class DeleteAccountRequest(BaseModel):
    password: str


class ForgotPasswordRequest(BaseModel):
    email: EmailAddress


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


class VerifyEmailRequest(BaseModel):
    token: str
    password: str


class ResendVerificationRequest(BaseModel):
    email: EmailAddress
    redirect: str | None = None


class UpdateWorkspaceRequest(BaseModel):
    name: Optional[str] = None
    slug: Optional[str] = None


class UpdateUserStatusRequest(BaseModel):
    is_active: bool


class WorkspaceResponse(BaseModel):
    id: str
    name: str
    slug: str
    created_at: float
    member_count: int


class UserStatsResponse(BaseModel):
    admin: int
    member: int
    viewer: int


class AuthConfigResponse(BaseModel):
    """what the console needs before anyone is signed in.

    deliberately the whole of it: this is the only unauthenticated view of the
    deployment, so every field here is public by definition.
    """

    signup_open: bool
    first_user: bool
    edition: str
    email_enabled: bool


@router.get(
    "/config", status_code=status.HTTP_200_OK, response_model=AuthConfigResponse
)
async def auth_config():
    return AuthConfigResponse(
        signup_open=await operator.auth_operator.signup_open(),
        first_user=await operator.auth_operator.first_user(),
        edition=operator.auth_operator.entitlements.edition,
        email_enabled=operator.auth_operator.email_enabled,
    )


_CHECK_INBOX = {"message": "check your email to finish signing up"}


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    response_model=UserResponse,
    responses={202: {"description": "open sign-up with email: check the inbox"}},
)
async def register_user(body: UserRegisterRequest):
    # where anyone may register, the answer must not say whether the address
    # already has an account
    private = settings.signup_mode == "open" and operator.auth_operator.email_enabled
    if private:
        await _throttle_email("register", body.email, constant.REGISTER_EMAIL_PER_MIN)
    try:
        user = await operator.auth_operator.create_user(
            email=body.email,  # noqa
            password=body.password,
            name=body.name,
            workspace_name=body.workspace_name,
            workspace_slug=body.workspace_slug,
            redirect=body.redirect,
        )

        logger.info(f"user registered successfully: {user.email}")
        if private:
            return JSONResponse(_CHECK_INBOX, status_code=status.HTTP_202_ACCEPTED)
        return _user_response(user, usage=await _tenant_usage(user.tenant_id))
    except SignupClosedError as e:
        raise SignupClosedException(str(e))
    except InvalidIdentityError as e:
        raise InvalidIdentityException(str(e))
    except EmailTakenError as e:
        if not private:
            raise UserAlreadyExistsException(str(e))
        try:
            await operator.auth_operator.send_already_registered(body.email)
        except Exception as e:
            logger.error(f"registration notice error: {str(e)}")
            raise InternalServerException("registration failed")
        return JSONResponse(_CHECK_INBOX, status_code=status.HTTP_202_ACCEPTED)
    except ValueError as e:
        raise UserAlreadyExistsException(str(e))
    except UserAlreadyExistsException:
        raise
    except Exception as e:
        logger.error(f"registration error: {str(e)}")
        raise InternalServerException("registration failed")


@router.post("/login", status_code=status.HTTP_200_OK, response_model=LoginResponse)
async def login_user(body: UserLoginRequest):
    await _throttle_email("login", body.email, constant.LOGIN_EMAIL_PER_MIN)

    user = await operator.auth_operator.authenticate_user(
        body.email, body.password
    )  # noqa

    if not user:
        raise UnauthorizedException("invalid email or password")

    if not user.email_verified:
        raise EmailNotVerifiedException()

    access_token = operator.token_operator.create_access_token(user)
    refresh_token = operator.token_operator.create_refresh_token(user)

    logger.info(f"user logged in successfully: {user.email}")
    return LoginResponse(
        user=_user_response(user, usage=await _tenant_usage(user.tenant_id)),
        access_token=access_token,
        refresh_token=refresh_token,
    )


@router.post(
    "/refresh", status_code=status.HTTP_200_OK, response_model=RefreshTokenResponse
)
async def refresh_access_token(body: RefreshTokenRequest):
    access_token = await operator.token_operator.refresh_access_token(
        body.refresh_token
    )
    if not access_token:
        raise InvalidTokenException("invalid or expired refresh token")
    return RefreshTokenResponse(access_token=access_token)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(user=Depends(get_current_user)) -> None:
    """end every session the user holds: their refresh tokens stop working, in
    every browser. access tokens already issued run out on their own."""
    await operator.auth_operator.revoke_sessions(user.id)


@router.get("/profile", status_code=status.HTTP_200_OK, response_model=UserResponse)
async def get_user_profile(user=Depends(get_current_user)):
    return _user_response(user, usage=await _tenant_usage(user.tenant_id))


class AssignRoleRequest(BaseModel):
    role: RoleType


@router.put(
    "/users/{user_id}/role",
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_feature("rbac"))],
)
async def assign_role_to_user(
    user_id: str,
    body: AssignRoleRequest,
    admin_user=Depends(require_admin_user),
):
    if user_id == admin_user.id:
        raise OwnMembershipException("cannot change your own role")

    success = await operator.auth_operator.assign_role_to_user(
        user_id, body.role, tenant_id=admin_user.tenant_id
    )
    if not success:
        raise UserNotFoundException(f"user not found: {user_id}")

    logger.info(f"role {body.role} assigned to user {user_id}")
    return {"message": f"role {body.role} assigned successfully"}


@router.get("/roles", status_code=status.HTTP_200_OK)
async def list_roles(_user=Depends(get_current_active_user)):
    return {
        "roles": [
            {
                "name": "admin",
                "description": "full system access",
                "scopes": operator.auth_operator.get_scopes_for_role("admin"),
            },
            {
                "name": "member",
                "description": "standard user access",
                "scopes": operator.auth_operator.get_scopes_for_role("member"),
            },
            {
                "name": "viewer",
                "description": "read-only access",
                "scopes": operator.auth_operator.get_scopes_for_role("viewer"),
            },
        ]
    }


class UserListResponse(BaseModel):
    users: List[UserResponse]
    limit: int
    offset: int


@router.get(
    "/users",
    status_code=status.HTTP_200_OK,
    response_model=UserListResponse,
)
async def list_users(
    limit: int = 100,
    offset: int = 0,
    search: Optional[str] = None,
    role: Optional[str] = None,
    status_filter: Optional[str] = None,
    admin_user=Depends(require_admin_user),
):
    """list all users with pagination and filters. admin only."""
    try:
        users = await operator.auth_operator.list_users(
            tenant_id=admin_user.tenant_id,
            search=search,
            role=role,
            status=status_filter,
            limit=limit,
            offset=offset,
        )

        return UserListResponse(
            users=[_user_response(user) for user in users],
            limit=limit,
            offset=offset,
        )
    except Exception as e:
        logger.error(f"user listing error: {str(e)}")
        raise InternalServerException("failed to retrieve users")


@router.patch("/profile", status_code=status.HTTP_200_OK, response_model=UserResponse)
async def update_profile(
    body: UpdateProfileRequest,
    user=Depends(get_current_active_user),
):
    """update current user profile."""
    if body.email is not None:
        raise EmailChangeUnavailableException()

    try:
        updated_user = await operator.auth_operator.update_profile(
            user_id=user.id,
            name=body.name,
        )
        if not updated_user:
            raise UserNotFoundException()

        logger.info(f"profile updated for user {user.id}")
        return _user_response(updated_user)
    except InvalidIdentityError as e:
        raise InvalidIdentityException(str(e))
    except UserNotFoundException:
        raise
    except Exception as e:
        logger.error(f"profile update error: {str(e)}")
        raise InternalServerException("failed to update profile")


@router.post(
    "/change-password",
    status_code=status.HTTP_200_OK,
    response_model=ChangePasswordResponse,
)
async def change_password(
    body: ChangePasswordRequest,
    user=Depends(get_current_active_user),
):
    """change current user password. every other session ends; the caller gets
    new tokens so this one carries on."""
    try:
        updated = await operator.auth_operator.change_password(
            user_id=user.id,
            current_password=body.current_password,
            new_password=body.new_password,
        )
        if updated is None:
            raise UnauthorizedException("invalid current password")

        logger.info(f"password changed for user {user.id}")
        return ChangePasswordResponse(
            message="password updated",
            access_token=operator.token_operator.create_access_token(updated),
            refresh_token=operator.token_operator.create_refresh_token(updated),
        )
    except IncorrectPasswordError as e:
        raise IncorrectPasswordException(str(e))
    except UnauthorizedException:
        raise
    except Exception as e:
        logger.error(f"password change error: {str(e)}")
        raise InternalServerException("failed to change password")


@router.post("/forgot-password", status_code=status.HTTP_200_OK)
async def forgot_password(body: ForgotPasswordRequest):
    """initiate password reset — always returns 200 to prevent email enumeration."""
    await _throttle_email("forgot", body.email, constant.FORGOT_EMAIL_PER_MIN)
    try:
        await operator.auth_operator.forgot_password(
            body.email, settings.console_origin
        )
    except Exception as e:
        logger.error(f"forgot password error: {str(e)}")
    return {
        "message": "if an account with that email exists, a reset link has been sent"
    }


@router.post("/reset-password", status_code=status.HTTP_200_OK)
async def reset_password(body: ResetPasswordRequest):
    """complete password reset using a valid token."""
    try:
        success = await operator.auth_operator.reset_password(
            body.token, body.new_password
        )
        if not success:
            raise BadRequestException("invalid or expired reset token")
        return {"message": "password updated"}
    except BadRequestException:
        raise
    except Exception as e:
        logger.error(f"reset password error: {str(e)}")
        raise InternalServerException("failed to reset password")


@router.post("/verify-email", status_code=status.HTTP_200_OK)
async def verify_email(body: VerifyEmailRequest):
    """confirm an email address using a verification token."""
    try:
        success = await operator.auth_operator.verify_email(body.token, body.password)
        if not success:
            raise BadRequestException("invalid or expired verification token")
        return {"message": "email verified"}
    except IncorrectPasswordError as e:
        raise IncorrectPasswordException(str(e))
    except BadRequestException:
        raise
    except Exception as e:
        logger.error(f"email verification error: {str(e)}")
        raise InternalServerException("failed to verify email")


@router.post("/resend-verification", status_code=status.HTTP_200_OK)
async def resend_verification(body: ResendVerificationRequest):
    """re-issue a verification email — always returns 200 to prevent enumeration."""
    await _throttle_email(
        "resend_verification", body.email, constant.RESEND_VERIFICATION_EMAIL_PER_MIN
    )
    try:
        await operator.auth_operator.resend_verification(body.email, body.redirect)
    except Exception as e:
        logger.error(f"resend verification error: {str(e)}")
    return {
        "message": "if an account with that email exists and is unverified, "
        "a verification link has been sent"
    }


@router.delete("/account", status_code=status.HTTP_200_OK)
async def delete_account(
    body: DeleteAccountRequest,
    user=Depends(get_current_active_user),
):
    """delete current user account."""
    try:
        success = await operator.auth_operator.delete_account(
            user_id=user.id,
            password=body.password,
        )
        if not success:
            raise UnauthorizedException("invalid password")

        logger.info(f"account deleted for user {user.id}")
        return {"message": "account deleted"}
    except LastAdminError as e:
        raise LastAdminException(str(e))
    except IncorrectPasswordError as e:
        raise IncorrectPasswordException(str(e))
    except UnauthorizedException, LastAdminException:
        raise
    except Exception as e:
        logger.error(f"account deletion error: {str(e)}")
        raise InternalServerException("failed to delete account")


@router.get(
    "/workspace",
    status_code=status.HTTP_200_OK,
    response_model=WorkspaceResponse,
)
async def get_workspace(user=Depends(get_current_active_user)):
    """get current workspace details."""
    try:
        workspace = await operator.auth_operator.get_workspace(user.tenant_id)
        if not workspace:
            raise NotFoundException("workspace not found")

        return WorkspaceResponse(**workspace)
    except NotFoundException:
        raise
    except Exception as e:
        logger.error(f"workspace retrieval error: {str(e)}")
        raise InternalServerException("failed to retrieve workspace")


@router.patch(
    "/workspace",
    status_code=status.HTTP_200_OK,
    response_model=WorkspaceResponse,
)
async def update_workspace(
    body: UpdateWorkspaceRequest,
    user=Depends(require_admin_user),
):
    """update workspace details. admin only."""
    try:
        workspace = await operator.auth_operator.update_workspace(
            tenant_id=user.tenant_id,
            name=body.name,
            slug=body.slug,
        )
        if not workspace:
            raise NotFoundException("workspace not found")

        logger.info(f"workspace {user.tenant_id} updated by user {user.id}")
        return WorkspaceResponse(
            id=workspace["id"],
            name=workspace["name"],
            slug=workspace["slug"],
            created_at=workspace["created_at"],
            member_count=0,
        )
    except InvalidIdentityError as e:
        raise InvalidIdentityException(str(e))
    except ValueError as e:
        raise BadRequestException(str(e))
    except NotFoundException, BadRequestException:
        raise
    except Exception as e:
        logger.error(f"workspace update error: {str(e)}")
        raise InternalServerException("failed to update workspace")


@router.get(
    "/workspace/members",
    status_code=status.HTTP_200_OK,
    response_model=UserListResponse,
)
async def list_workspace_members(
    limit: int = 100,
    offset: int = 0,
    user=Depends(get_current_active_user),
):
    """list workspace members."""
    try:
        members = await operator.auth_operator.list_workspace_members(
            tenant_id=user.tenant_id,
            limit=limit,
            offset=offset,
        )

        return UserListResponse(
            users=[_user_response(member) for member in members],
            limit=limit,
            offset=offset,
        )
    except Exception as e:
        logger.error(f"workspace members listing error: {str(e)}")
        raise InternalServerException("failed to retrieve workspace members")


@router.patch(
    "/users/{user_id}/status",
    status_code=status.HTTP_200_OK,
    response_model=UserResponse,
)
async def update_user_status(
    user_id: str,
    body: UpdateUserStatusRequest,
    admin_user=Depends(require_admin_user),
):
    """update user active status. admin only."""
    if user_id == admin_user.id:
        raise OwnMembershipException("cannot deactivate your own account")

    try:
        updated_user = await operator.auth_operator.update_user_status(
            user_id=user_id,
            is_active=body.is_active,
            tenant_id=admin_user.tenant_id,
        )
        if not updated_user:
            raise UserNotFoundException(f"user not found: {user_id}")

        status_str = "activated" if body.is_active else "deactivated"
        logger.info(f"user {user_id} {status_str} by admin {admin_user.id}")
        return _user_response(updated_user)
    except UserNotFoundException, BadRequestException:
        raise
    except Exception as e:
        logger.error(f"user status update error: {str(e)}")
        raise InternalServerException("failed to update user status")


class ResetLinkResponse(BaseModel):
    reset_url: str
    expires_at: float


@router.post(
    "/users/{user_id}/reset-link",
    status_code=status.HTTP_201_CREATED,
    response_model=ResetLinkResponse,
)
async def make_reset_link(user_id: str, admin_user=Depends(require_admin_user)):
    """a one-time password reset link for a person, which the admin sends them
    on an install that sends no email. admin only."""
    if user_id == admin_user.id:
        raise OwnMembershipException("change your own password in your profile")

    try:
        link = await operator.auth_operator.make_reset_link(
            user_id, tenant_id=admin_user.tenant_id, admin_id=admin_user.id
        )
    except ResetLinkUnavailableError:
        raise ResetLinkUnavailableException()
    except MemberDeactivatedError:
        raise MemberDeactivatedException()
    if link is None:
        raise UserNotFoundException(f"user not found: {user_id}")
    return ResetLinkResponse(**link)


@router.get(
    "/users/stats",
    status_code=status.HTTP_200_OK,
    response_model=UserStatsResponse,
)
async def get_user_stats(admin_user=Depends(require_admin_user)):
    """get user statistics by role. admin only."""
    try:
        stats = await operator.auth_operator.get_user_stats(admin_user.tenant_id)
        return UserStatsResponse(**stats)
    except Exception as e:
        logger.error(f"user stats error: {str(e)}")
        raise InternalServerException("failed to retrieve user stats")


# invite models


class InviteCreateRequest(BaseModel):
    email: EmailAddress
    role: RoleType = "member"


class InviteResponse(BaseModel):
    id: str
    email: str
    role: str
    status: str
    token: Optional[str] = None
    invite_url: Optional[str] = None
    invited_by: Optional[str]
    expires_at: float
    created_at: float


class InviteListResponse(BaseModel):
    invites: List[InviteResponse]
    limit: int
    offset: int


class InviteAcceptRequest(BaseModel):
    name: str
    password: str


class InviteValidationResponse(BaseModel):
    email: str
    role: str
    workspace_name: str
    expires_at: float


# invite endpoints


@router.post(
    "/workspace/invites",
    status_code=status.HTTP_201_CREATED,
    response_model=InviteResponse,
)
async def create_invite(
    body: InviteCreateRequest,
    admin_user=Depends(require_admin_user),
):
    """create an invite to the workspace. admin only."""
    try:
        invite = await operator.auth_operator.create_invite(
            tenant_id=admin_user.tenant_id,
            email=body.email,  # noqa
            role=body.role,
            invited_by=admin_user.id,
        )
        return InviteResponse(
            id=invite["id"],
            email=invite["email"],
            role=invite["role"],
            status=invite["status"],
            token=invite["token"],
            invite_url=invite["invite_url"],
            invited_by=invite["invited_by"],
            expires_at=invite["expires_at"],
            created_at=invite["created_at"],
        )
    except InviteLimitError as e:
        raise InviteLimitException(str(e), headers={"Retry-After": str(e.retry_after)})
    except AlreadyMemberError as e:
        raise AlreadyMemberException(str(e))
    except InvitePendingError as e:
        raise InvitePendingException(str(e))
    except SeatLimitError as e:
        raise SeatLimitException(str(e))
    except ValueError as e:
        raise BadRequestException(str(e))
    except BadRequestException:
        raise
    except Exception as e:
        logger.error(f"invite creation error: {str(e)}")
        raise InternalServerException("failed to create invite")


@router.get(
    "/workspace/invites",
    status_code=status.HTTP_200_OK,
    response_model=InviteListResponse,
)
async def list_invites(
    limit: int = 100,
    offset: int = 0,
    invite_status: Optional[str] = None,
    admin_user=Depends(require_admin_user),
):
    """list invites for the workspace. admin only."""
    try:
        invites = await operator.auth_operator.list_invites(
            tenant_id=admin_user.tenant_id,
            status=invite_status,
            limit=limit,
            offset=offset,
        )
        return InviteListResponse(
            invites=[
                InviteResponse(
                    id=inv["id"],
                    email=inv["email"],
                    role=inv["role"],
                    status=inv["status"],
                    invited_by=inv["invited_by"],
                    expires_at=inv["expires_at"],
                    created_at=inv["created_at"],
                )
                for inv in invites
            ],
            limit=limit,
            offset=offset,
        )
    except Exception as e:
        logger.error(f"invite listing error: {str(e)}")
        raise InternalServerException("failed to retrieve invites")


@router.delete(
    "/workspace/invites/{invite_id}",
    status_code=status.HTTP_200_OK,
)
async def revoke_invite(
    invite_id: str,
    admin_user=Depends(require_admin_user),
):
    """revoke a pending invite. admin only."""
    success = await operator.auth_operator.revoke_invite(
        invite_id, admin_user.tenant_id
    )
    if not success:
        raise NotFoundException("invite not found or already used")
    return {"message": "invite revoked"}


@router.get(
    "/invites/{token}",
    status_code=status.HTTP_200_OK,
    response_model=InviteValidationResponse,
)
async def validate_invite(token: str):
    """validate an invite token. public endpoint."""
    invite = await operator.auth_operator.get_invite_by_token(token)
    if not invite:
        raise NotFoundException("invite not found, expired, or already used")
    return InviteValidationResponse(**invite)


@router.post(
    "/invites/{token}/accept",
    status_code=status.HTTP_201_CREATED,
    response_model=UserResponse,
)
async def accept_invite(token: str, body: InviteAcceptRequest):
    """accept an invite and create a user account. public endpoint."""
    try:
        user = await operator.auth_operator.accept_invite(
            token=token,
            password=body.password,
            name=body.name,
        )
        return _user_response(user)
    except InvalidIdentityError as e:
        raise InvalidIdentityException(str(e))
    except ValueError as e:
        raise BadRequestException(str(e))
    except BadRequestException:
        raise
    except Exception as e:
        logger.error(f"invite accept error: {str(e)}")
        raise InternalServerException("failed to accept invite")
