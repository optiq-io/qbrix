from __future__ import annotations

from typing import Any
from typing import ClassVar


class BaseAPIException(Exception):
    """
    base exception for all api errors.

    subclasses should define:
        status_code: int - http status code
        detail: str - default error message
        code: str - stable upper-snake identifier for frontend mapping

    instances can override detail with a custom message.
    """

    status_code: int = 500
    detail: str = "internal server error"
    code: ClassVar[str] = "INTERNAL_ERROR"

    def __init__(
        self,
        detail: str | None = None,
        context: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ):
        self.detail = detail or self.__class__.detail
        self.context = context or {}
        self.headers = headers or {}
        super().__init__(self.detail)

    def to_dict(self) -> dict[str, Any]:
        """convert exception to response dict."""
        response: dict[str, Any] = {"code": self.code, "detail": self.detail}
        if self.context:
            response["context"] = self.context
        return response


# 4xx client errors


class BadRequestException(BaseAPIException):
    """400 bad request - invalid input or malformed request."""

    status_code = 400
    detail = "bad request"
    code = "BAD_REQUEST"


class UnauthorizedException(BaseAPIException):
    """401 unauthorized - authentication required or invalid credentials."""

    status_code = 401
    detail = "unauthorized"
    code = "UNAUTHORIZED"


class ForbiddenException(BaseAPIException):
    """403 forbidden - authenticated but insufficient permissions."""

    status_code = 403
    detail = "forbidden"
    code = "FORBIDDEN"


class NotFoundException(BaseAPIException):
    """404 not found - resource does not exist."""

    status_code = 404
    detail = "resource not found"
    code = "NOT_FOUND"


class ConflictException(BaseAPIException):
    """409 conflict - resource already exists or state conflict."""

    status_code = 409
    detail = "resource conflict"
    code = "CONFLICT"


class UnprocessableEntityException(BaseAPIException):
    """422 unprocessable entity - well-formed input that fails a domain rule."""

    status_code = 422
    detail = "unprocessable entity"
    code = "UNPROCESSABLE_ENTITY"


class MethodNotAllowedException(BaseAPIException):
    """405 method not allowed - the path exists, but not for this method."""

    status_code = 405
    detail = "method not allowed"
    code = "METHOD_NOT_ALLOWED"


class RateLimitedException(BaseAPIException):
    """429 too many requests - rate limit exceeded."""

    status_code = 429
    detail = "rate limit exceeded"
    code = "RATE_LIMITED"


class UsageLimitException(BaseAPIException):
    """429 too many requests - included selection quota exceeded for the period."""

    status_code = 429
    detail = "usage limit exceeded"
    code = "USAGE_LIMIT_EXCEEDED"


# 5xx server errors


class InternalServerException(BaseAPIException):
    """500 internal server error - unexpected server-side failure."""

    status_code = 500
    detail = "internal server error"
    code = "INTERNAL_ERROR"


class ServiceUnavailableException(BaseAPIException):
    """503 service unavailable - downstream service failure."""

    status_code = 503
    detail = "service unavailable"
    code = "SERVICE_UNAVAILABLE"


# domain-specific exceptions


class UserNotFoundException(NotFoundException):
    """user resource not found."""

    detail = "user not found"
    code = "USER_NOT_FOUND"


class InvalidTokenException(UnauthorizedException):
    """invalid or expired token."""

    detail = "invalid or expired token"
    code = "INVALID_TOKEN"


class InvalidAPIKeyException(UnauthorizedException):
    """invalid or inactive api key."""

    detail = "invalid or inactive api key"
    code = "INVALID_API_KEY"


class InsufficientScopesException(ForbiddenException):
    """insufficient scopes for this operation."""

    detail = "insufficient permissions for this operation"
    code = "INSUFFICIENT_SCOPES"


class PlanTierRequiredException(ForbiddenException):
    """plan tier insufficient for this feature."""

    detail = "this feature requires a pro or enterprise plan"
    code = "PLAN_TIER_REQUIRED"


class EmailNotVerifiedException(ForbiddenException):
    """email address has not been verified yet."""

    detail = "email not verified - check your inbox or request a new verification link"
    code = "EMAIL_NOT_VERIFIED"


class SignupClosedException(ForbiddenException):
    """public registration is closed by the deployment's signup mode."""

    detail = "public registration is closed - ask an administrator for an invite"
    code = "SIGNUP_CLOSED"


class InvalidIdentityException(UnprocessableEntityException):
    """a user or workspace name or slug failed validation."""

    detail = "invalid name or slug"
    code = "INVALID_IDENTITY"


class InvalidRequestException(UnprocessableEntityException):
    """a body, query or path that doesn't parse. context lists what failed."""

    detail = "invalid request"
    code = "INVALID_REQUEST"


class InviteLimitException(RateLimitedException):
    """the workspace has sent its daily allowance of invites."""

    detail = "daily invite limit reached"
    code = "INVITE_LIMIT_EXCEEDED"


class UserAlreadyExistsException(ConflictException):
    """user with this email already exists."""

    detail = "user with this email already exists"
    code = "USER_ALREADY_EXISTS"


class OwnMembershipException(BadRequestException):
    """an admin changing their own role or status."""

    detail = "cannot change your own membership"
    code = "OWN_MEMBERSHIP_UNCHANGEABLE"


class LastAdminException(ConflictException):
    """the workspace's only active admin deleting their account."""

    detail = "the workspace's only admin cannot delete their account"
    code = "LAST_ADMIN"


class ResetLinkUnavailableException(ConflictException):
    """an admin making a reset link on an install that sends email."""

    detail = "this install sends email, so people reset their own password"
    code = "RESET_LINK_UNAVAILABLE"


class MemberDeactivatedException(ConflictException):
    """a reset link for a deactivated person."""

    detail = "this person is deactivated"
    code = "MEMBER_DEACTIVATED"


class EmailChangeUnavailableException(BadRequestException):
    """an email in a profile update."""

    detail = "changing email isn't available"
    code = "EMAIL_CHANGE_UNAVAILABLE"


class IncorrectPasswordException(BadRequestException):
    """the password confirming a signed-in action is wrong; not a 401, since
    the session itself is valid."""

    detail = "password is incorrect"
    code = "INCORRECT_PASSWORD"


class AlreadyMemberException(ConflictException):
    """an invite to an email already in the workspace."""

    detail = "already a member"
    code = "ALREADY_MEMBER"


class InvitePendingException(ConflictException):
    """an invite to an email that already has one waiting."""

    detail = "an invite is already waiting"
    code = "INVITE_PENDING"


class SeatLimitException(ConflictException):
    """an invite past the plan's seats."""

    detail = "seat limit reached"
    code = "SEAT_LIMIT_REACHED"


class APIKeyLimitException(ConflictException):
    """api key limit reached for plan."""

    detail = "api key limit reached for your plan"
    code = "API_KEY_LIMIT_REACHED"


class UnknownPriceException(BadRequestException):
    """checkout requested a price id matching no configured plan tier."""

    detail = "that plan is not available for checkout"
    code = "UNKNOWN_PRICE_ID"


class SelectionException(InternalServerException):
    """arm selection failed."""

    detail = "selection failed"
    code = "SELECTION_FAILED"


class MetricNotFoundException(NotFoundException):
    """metric resource not found."""

    detail = "metric not found"
    code = "METRIC_NOT_FOUND"


class InvalidMetricException(BadRequestException):
    """a metric's name, type, range, window or semantic is refused."""

    detail = "invalid metric"
    code = "INVALID_METRIC"


class MetricNameTakenException(ConflictException):
    """the workspace already has a metric with that name."""

    detail = "a metric with that name already exists"
    code = "METRIC_NAME_TAKEN"


class MetricInUseException(ConflictException):
    """a loop has used the metric, so it can't be deleted or renamed."""

    detail = "a loop has used this metric"
    code = "METRIC_IN_USE"


class LoopNotFoundException(NotFoundException):
    """loop resource not found."""

    detail = "loop not found"
    code = "LOOP_NOT_FOUND"


class CycleNotFoundException(NotFoundException):
    """the loop has no cycle with that number."""

    detail = "cycle not found"
    code = "CYCLE_NOT_FOUND"


class InvalidLoopException(BadRequestException):
    """a loop's name, key, metric, engine, options or fallback is refused."""

    detail = "invalid loop"
    code = "INVALID_LOOP"


class LoopKeyTakenException(ConflictException):
    """the workspace already has a loop with that key."""

    detail = "a loop with that key already exists"
    code = "LOOP_KEY_TAKEN"


class LoopNotDraftException(ConflictException):
    """the change needs a draft loop."""

    detail = "the loop is no longer a draft"
    code = "LOOP_NOT_DRAFT"


class LoopNotPausedException(ConflictException):
    """the change needs a paused loop."""

    detail = "the loop is not paused"
    code = "LOOP_NOT_PAUSED"


class LoopNotLiveException(ConflictException):
    """the change needs a live loop."""

    detail = "the loop is not live"
    code = "LOOP_NOT_LIVE"


class LoopNotCommittedException(ConflictException):
    """the change needs a committed loop."""

    detail = "the loop is not committed"
    code = "LOOP_NOT_COMMITTED"


class LoopNotPausableException(ConflictException):
    """pausing needs a live or committed loop."""

    detail = "the loop is not live or committed"
    code = "LOOP_NOT_PAUSABLE"


class LoopNotRetirableException(ConflictException):
    """retiring needs a live, committed or paused loop."""

    detail = "the loop is not live, committed or paused"
    code = "LOOP_NOT_RETIRABLE"


class LoopNotCyclableException(ConflictException):
    """a new cycle needs a live loop, or one paused from live."""

    detail = "the loop is not live or paused"
    code = "LOOP_NOT_CYCLABLE"


class LoopRetiredException(ConflictException):
    """a retired loop's choice has left the product, so it can't change."""

    detail = "the loop is retired"
    code = "LOOP_RETIRED"


class ChangeNotFoundException(NotFoundException):
    """change not found in this workspace."""

    detail = "change not found"
    code = "CHANGE_NOT_FOUND"


class ChangeNotUndoableException(ConflictException):
    """the change can't be undone. context names the later change that moved
    its target, when one did."""

    detail = "the change can't be undone"
    code = "CHANGE_NOT_UNDOABLE"


class ChangeAnsweredException(ConflictException):
    """the change isn't waiting: it was already approved or declined."""

    detail = "the change was already answered"
    code = "CHANGE_ANSWERED"


class ChangeNoLongerAppliesException(ConflictException):
    """approving a change its target no longer takes. it keeps waiting; context
    names the change that moved the target since it was asked, when one did."""

    detail = "the change no longer applies"
    code = "CHANGE_NO_LONGER_APPLIES"


class ChangeAnswerForbiddenException(ForbiddenException):
    """answering a change asked by someone else's connection."""

    detail = "only the person a connection acts for answers its changes"
    code = "CHANGE_ANSWER_FORBIDDEN"


class InvalidDecisionContextException(BadRequestException):
    """a select's context has no unit, or properties that aren't an object."""

    detail = "invalid context"
    code = "INVALID_CONTEXT"


class InvalidOutcomeException(BadRequestException):
    """an outcome's value, id or time breaks a rule of its decision."""

    detail = "invalid outcome"
    code = "INVALID_OUTCOME"


class InvalidRequestIdException(BadRequestException):
    """a request_id that doesn't verify in this workspace."""

    detail = "invalid request_id"
    code = "INVALID_REQUEST_ID"


class InvalidDecisionsException(BadRequestException):
    """a decisions token with no decision that verifies in this workspace."""

    detail = "invalid decisions"
    code = "INVALID_DECISIONS"


class InvalidCursorException(BadRequestException):
    """a page cursor that no previous page returned."""

    detail = "invalid cursor"
    code = "INVALID_CURSOR"


class SummaryRangeException(BadRequestException):
    """a summary's since that is in the future or further back than it reaches."""

    detail = "invalid summary range"
    code = "INVALID_SUMMARY_RANGE"


class ConnectionNotFoundException(NotFoundException):
    """a connection that doesn't exist or isn't the caller's to see."""

    detail = "connection not found"
    code = "CONNECTION_NOT_FOUND"


class ConnectionLevelsForbiddenException(ForbiddenException):
    """setting the levels of a connection that isn't the caller's own."""

    detail = "only a connection's own person can set its levels"
    code = "CONNECTION_LEVELS_FORBIDDEN"


class PinTargetNotFoundException(NotFoundException):
    """a pin naming a loop or metric the workspace doesn't have."""

    detail = "nothing to pin"
    code = "PIN_TARGET_NOT_FOUND"


class OAuthRequestNotFoundException(NotFoundException):
    """a sign-in request that expired or was already answered."""

    detail = "sign-in request not found"
    code = "OAUTH_REQUEST_NOT_FOUND"


class WebhookNotFoundException(NotFoundException):
    """the workspace has no webhook."""

    detail = "the workspace has no webhook"
    code = "WEBHOOK_NOT_FOUND"


class InvalidWebhookURLException(UnprocessableEntityException):
    """a webhook url the edition's rule refuses."""

    detail = "invalid webhook url"
    code = "INVALID_WEBHOOK_URL"


class KeyNotFoundException(NotFoundException):
    """the workspace has no active key with that id."""

    detail = "key not found"
    code = "KEY_NOT_FOUND"


class InvalidKeyLabelException(UnprocessableEntityException):
    """a key label the rule refuses."""

    detail = "invalid key label"
    code = "INVALID_KEY_LABEL"


class AgentNotFoundException(NotFoundException):
    """the workspace has no agent with that id."""

    detail = "agent not found"
    code = "AGENT_NOT_FOUND"


class InvalidAgentNameException(UnprocessableEntityException):
    """an agent name the rule refuses."""

    detail = "invalid agent name"
    code = "INVALID_AGENT_NAME"


class AgentNameTakenException(ConflictException):
    """another agent in the workspace has that name."""

    detail = "an agent with that name exists"
    code = "AGENT_NAME_TAKEN"


class InvalidAgentOwnerException(UnprocessableEntityException):
    """an owner who isn't an active member of the workspace."""

    detail = "the owner must be an active member of the workspace"
    code = "INVALID_AGENT_OWNER"


class GitHubNotConnectedException(NotFoundException):
    """the workspace has no github app."""

    detail = "the workspace hasn't connected github"
    code = "GITHUB_NOT_CONNECTED"


class GitHubAlreadyConnectedException(ConflictException):
    """the workspace's github app is already installed."""

    detail = "github is already connected; disconnect it first"
    code = "GITHUB_ALREADY_CONNECTED"


class GitHubUnavailableException(ServiceUnavailableException):
    """github didn't answer."""

    detail = "github didn't answer; try again"
    code = "GITHUB_UNAVAILABLE"


class GitHubSignatureException(UnauthorizedException):
    """an event github didn't sign."""

    detail = "the event isn't signed by the workspace's github app"
    code = "GITHUB_SIGNATURE_INVALID"
