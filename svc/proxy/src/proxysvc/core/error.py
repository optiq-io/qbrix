from __future__ import annotations


class BaseAPIError(Exception):
    """raised when a base error occurs."""

    pass


class CycleNotFoundError(BaseAPIError):
    """raised when motor has no cycle to select for."""

    pass


class LastAdminError(BaseAPIError):
    """raised when deleting the account of a workspace's only active admin."""


class ResetLinkUnavailableError(BaseAPIError):
    """raised when an admin makes a reset link on an install that sends email."""


class MemberDeactivatedError(BaseAPIError):
    """raised when making a reset link for a deactivated person."""


class IncorrectPasswordError(BaseAPIError):
    """raised when a signed-in person confirms an action with the wrong password."""


class AlreadyMemberError(BaseAPIError):
    """raised when inviting an email that already belongs to the workspace."""


class InvitePendingError(BaseAPIError):
    """raised when inviting an email that already has a pending invite."""


class SeatLimitError(BaseAPIError):
    """raised when an invite would take the workspace past its plan's seats."""


class UsageLimitError(BaseAPIError):
    """raised when a tenant exceeds its included selection quota for the period."""

    pass


class ChangeNotUndoableError(BaseAPIError):
    """raised when undoing a kind of change that cannot be undone."""


class ChangeConflictError(BaseAPIError):
    """raised when an undo would not restore what the change recorded: it was
    already undone, a later change exists, or its target is gone."""


class ChangeMovedError(ChangeConflictError):
    """raised when a later change moved what an undo would restore."""

    def __init__(self, message: str, later_change_id: str):
        super().__init__(message)
        self.later_change_id = later_change_id


class ChangeNoLongerAppliesError(ChangeConflictError):
    """raised when approving a waiting change whose write the target refuses
    now; later_change_id is the newest change since it was asked, if any."""

    def __init__(self, message: str, later_change_id: str | None):
        super().__init__(message)
        self.later_change_id = later_change_id


class ChangeWaitingError(ChangeConflictError):
    """raised when a change of the same kind already waits on the target."""

    def __init__(self, message: str, waiting_change_id: str):
        super().__init__(message)
        self.waiting_change_id = waiting_change_id


class ChangeAnsweredError(ChangeConflictError):
    """raised when answering a change that isn't waiting."""


class ChangeAnswerForbiddenError(BaseAPIError):
    """raised when someone other than the connection's own person answers its
    waiting change."""


class MetricInvalidError(BaseAPIError):
    """raised when a metric's name, type, range, window or semantic is refused."""


class MetricNotFoundError(BaseAPIError):
    """raised when a request names a metric the workspace doesn't have."""


class MetricNameTakenError(BaseAPIError):
    """raised when the workspace already has a metric with that name."""


class MetricInUseError(ChangeConflictError):
    """raised when deleting a metric a loop has used, or renaming one a
    decision has used."""


class LoopInvalidError(BaseAPIError):
    """raised when a loop's name, key, metric, engine, options or fallback is refused."""


class LoopKeyTakenError(BaseAPIError):
    """raised when the workspace already has a loop with that key."""


class LoopStateError(BaseAPIError):
    """raised when a change needs the loop in a state it isn't in."""


class LoopRetiredError(LoopStateError):
    """raised when a change that any other state allows meets a retired loop."""


class LoopNotFoundError(BaseAPIError):
    """raised when a request names a loop the workspace doesn't have."""


class CycleNotFoundError(BaseAPIError):
    """raised when a read names a cycle number the loop never had."""


class DecisionContextError(BaseAPIError):
    """raised when a select's context has no unit, or properties that aren't an object."""


class InvalidOutcomeError(BaseAPIError):
    """raised when an outcome's value, id or time breaks a rule of its decision."""


class EventPublishError(BaseAPIError):
    """raised when an outcome or event could not be queued for the ledger, so
    the caller retries it rather than believe it recorded."""


class InvalidCursorError(BaseAPIError):
    """raised when a page cursor isn't one a previous page returned."""


class SummaryRangeError(BaseAPIError):
    """raised when a summary's since is in the future or further back than it reaches."""


class EmailTakenError(ValueError):
    """raised when registering an address that already has an account."""


class SignupClosedError(BaseAPIError):
    """raised when public registration is closed by the deployment's signup mode."""

    pass


class InvalidIdentityError(BaseAPIError):
    """raised when a user or workspace name or slug fails validation."""

    pass


class InviteLimitError(BaseAPIError):
    """raised when a tenant has sent its daily allowance of invites."""

    def __init__(self, message: str, retry_after: int):
        super().__init__(message)
        self.retry_after = retry_after


class TokenError(BaseAPIError):
    """raised when token validation fails."""

    pass


class TokenExpiredError(TokenError):
    """raised when token has expired. its signature verified, so it names the
    tenant and the experiment the caller selected from."""

    def __init__(self, message: str, tenant_id: str, experiment_id: str):
        super().__init__(message)
        self.tenant_id = tenant_id
        self.experiment_id = experiment_id


class TokenInvalidError(TokenError):
    """raised when token signature is invalid."""

    pass


class OAuthError(BaseAPIError):
    """raised when an oauth request fails. error is the rfc 6749 code the
    client reads, description the sentence a person reads."""

    def __init__(self, error: str, description: str):
        super().__init__(description)
        self.error = error
        self.description = description


class OAuthRedirectError(OAuthError):
    """raised when an authorization request fails after its redirect_uri is
    trusted, so the error goes back to the client rather than to the person."""

    def __init__(self, error: str, description: str, redirect_uri: str, state: str):
        super().__init__(error, description)
        self.redirect_uri = redirect_uri
        self.state = state


class OAuthRequestNotFoundError(BaseAPIError):
    """raised when an authorization request is unknown, expired or decided."""


class ConnectionNotFoundError(BaseAPIError):
    """raised when a connection doesn't exist or isn't the caller's to see."""


class ConnectionLevelsForbiddenError(BaseAPIError):
    """raised when anyone but a connection's own person sets its levels,
    the connection itself included."""


class PinTargetNotFoundError(BaseAPIError):
    """raised when a pin names a loop or metric the workspace doesn't have."""


class ConnectionTokenInvalidError(BaseAPIError):
    """raised when a connection's token is unknown, expired, revoked or meant
    for another resource."""


class ConnectionRateLimitedError(BaseAPIError):
    """raised when a connection has used its calls or changes for this minute."""

    def __init__(self, message: str, *, limit: int, retry_after: int):
        super().__init__(message)
        self.limit = limit
        self.retry_after = retry_after


class WebhookNotFoundError(BaseAPIError):
    """raised when the workspace has no webhook to act on."""


class WebhookURLError(BaseAPIError):
    """raised when a webhook url breaks the edition's rule."""


class KeyNotFoundError(BaseAPIError):
    """raised when the workspace has no active key with that id."""


class KeyLabelError(BaseAPIError):
    """raised when a key's app or environment breaks the label rule."""


class KeyLimitError(BaseAPIError):
    """raised when the workspace's plan allows no more keys."""


class GitHubNotConnectedError(BaseAPIError):
    """raised when the workspace has no github app to act on, or an event
    names an app qbrix doesn't know."""


class GitHubAlreadyConnectedError(BaseAPIError):
    """raised when connecting a workspace whose app is already installed."""


class GitHubUnavailableError(BaseAPIError):
    """raised when github didn't answer, or answered with an error."""


class GitHubStateError(BaseAPIError):
    """raised when a callback's state is forged, expired or for another step."""


class GitHubSignatureError(BaseAPIError):
    """raised when an event isn't signed with the app's webhook secret."""


class AgentNotFoundError(BaseAPIError):
    """raised when the workspace has no agent, not removed, with that id."""


class AgentNameError(BaseAPIError):
    """raised when an agent's name is empty or too long."""


class AgentNameTakenError(BaseAPIError):
    """raised when another agent in the workspace has that name."""


class AgentOwnerError(BaseAPIError):
    """raised when an agent's owner isn't an active member of the workspace."""


class AgentUnavailableError(BaseAPIError):
    """raised when an agent can't act: it was removed, or its owner is
    deactivated."""
