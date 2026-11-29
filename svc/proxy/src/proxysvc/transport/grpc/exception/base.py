from __future__ import annotations

import grpc


class BaseGRPCException(Exception):
    """
    base exception for all grpc errors.

    subclasses should define:
        status_code: grpc.StatusCode - grpc status code
        detail: str - default error message

    instances can override detail with a custom message.
    """

    status_code: grpc.StatusCode = grpc.StatusCode.INTERNAL
    detail: str = "internal error"

    def __init__(self, detail: str | None = None):
        self.detail = detail or self.__class__.detail
        super().__init__(self.detail)


# generic category exceptions


class InvalidArgumentException(BaseGRPCException):
    """invalid_argument - client supplied invalid data."""

    status_code = grpc.StatusCode.INVALID_ARGUMENT
    detail = "invalid argument"


class UnauthenticatedException(BaseGRPCException):
    """unauthenticated - authentication required or credentials invalid."""

    status_code = grpc.StatusCode.UNAUTHENTICATED
    detail = "unauthenticated"


class PermissionDeniedException(BaseGRPCException):
    """permission_denied - authenticated but insufficient permissions."""

    status_code = grpc.StatusCode.PERMISSION_DENIED
    detail = "permission denied"


class NotFoundException(BaseGRPCException):
    """not_found - resource does not exist."""

    status_code = grpc.StatusCode.NOT_FOUND
    detail = "not found"


class AlreadyExistsException(BaseGRPCException):
    """already_exists - resource already exists."""

    status_code = grpc.StatusCode.ALREADY_EXISTS
    detail = "already exists"


class FailedPreconditionException(BaseGRPCException):
    """failed_precondition - system not in required state for operation."""

    status_code = grpc.StatusCode.FAILED_PRECONDITION
    detail = "failed precondition"


class ResourceExhaustedException(BaseGRPCException):
    """resource_exhausted - quota or rate limit exceeded."""

    status_code = grpc.StatusCode.RESOURCE_EXHAUSTED
    detail = "resource exhausted"


class DeadlineExceededException(BaseGRPCException):
    """deadline_exceeded - operation expired before completion."""

    status_code = grpc.StatusCode.DEADLINE_EXCEEDED
    detail = "deadline exceeded"


class InternalException(BaseGRPCException):
    """internal - unexpected server-side failure."""

    status_code = grpc.StatusCode.INTERNAL
    detail = "internal error"


class UnavailableException(BaseGRPCException):
    """unavailable - service temporarily unavailable."""

    status_code = grpc.StatusCode.UNAVAILABLE
    detail = "service unavailable"


# domain-specific exceptions


class ExperimentNotFoundException(NotFoundException):
    """experiment resource not found."""

    detail = "experiment not found"


class SignupClosedException(PermissionDeniedException):
    """public registration is closed by the deployment's signup mode."""

    detail = "public registration is closed - ask an administrator for an invite"


class InvalidIdentityException(InvalidArgumentException):
    """a user or workspace name or slug failed validation."""

    detail = "invalid name or slug"


class UsageLimitException(ResourceExhaustedException):
    """included selection quota exceeded for the current billing period."""

    detail = "usage limit exceeded"


class TokenExpiredException(DeadlineExceededException):
    """selection token has expired."""

    detail = "token expired"


class TokenInvalidException(InvalidArgumentException):
    """selection token is invalid or malformed."""

    detail = "invalid token"


class LoopNotFoundException(NotFoundException):
    """loop resource not found."""

    detail = "loop not found"


class InvalidDecisionContextException(InvalidArgumentException):
    """a select's context has no unit, or properties that aren't an object."""

    detail = "invalid context"


class InvalidOutcomeException(InvalidArgumentException):
    """an outcome's value, id or time breaks a rule of its decision."""

    detail = "invalid outcome"
