from proxysvc.transport.http.exception.base import BaseAPIException
from proxysvc.transport.http.exception.base import BadRequestException
from proxysvc.transport.http.exception.base import UnauthorizedException
from proxysvc.transport.http.exception.base import ForbiddenException
from proxysvc.transport.http.exception.base import NotFoundException
from proxysvc.transport.http.exception.base import ConflictException
from proxysvc.transport.http.exception.base import UnprocessableEntityException
from proxysvc.transport.http.exception.base import MethodNotAllowedException
from proxysvc.transport.http.exception.base import RateLimitedException
from proxysvc.transport.http.exception.base import UsageLimitException
from proxysvc.transport.http.exception.base import InternalServerException
from proxysvc.transport.http.exception.base import ServiceUnavailableException
from proxysvc.transport.http.exception.base import UserNotFoundException
from proxysvc.transport.http.exception.base import InvalidTokenException
from proxysvc.transport.http.exception.base import InvalidAPIKeyException
from proxysvc.transport.http.exception.base import InsufficientScopesException
from proxysvc.transport.http.exception.base import PlanTierRequiredException
from proxysvc.transport.http.exception.base import EmailNotVerifiedException
from proxysvc.transport.http.exception.base import SignupClosedException
from proxysvc.transport.http.exception.base import InvalidIdentityException
from proxysvc.transport.http.exception.base import InvalidRequestException
from proxysvc.transport.http.exception.base import InviteLimitException
from proxysvc.transport.http.exception.base import UserAlreadyExistsException
from proxysvc.transport.http.exception.base import APIKeyLimitException
from proxysvc.transport.http.exception.base import OwnMembershipException
from proxysvc.transport.http.exception.base import LastAdminException
from proxysvc.transport.http.exception.base import ResetLinkUnavailableException
from proxysvc.transport.http.exception.base import MemberDeactivatedException
from proxysvc.transport.http.exception.base import EmailChangeUnavailableException
from proxysvc.transport.http.exception.base import IncorrectPasswordException
from proxysvc.transport.http.exception.base import AlreadyMemberException
from proxysvc.transport.http.exception.base import InvitePendingException
from proxysvc.transport.http.exception.base import SeatLimitException
from proxysvc.transport.http.exception.base import UnknownPriceException
from proxysvc.transport.http.exception.base import SelectionException
from proxysvc.transport.http.exception.base import MetricNotFoundException
from proxysvc.transport.http.exception.base import InvalidMetricException
from proxysvc.transport.http.exception.base import MetricNameTakenException
from proxysvc.transport.http.exception.base import MetricInUseException
from proxysvc.transport.http.exception.base import ChangeNotFoundException
from proxysvc.transport.http.exception.base import ChangeNotUndoableException
from proxysvc.transport.http.exception.base import ChangeAnsweredException
from proxysvc.transport.http.exception.base import ChangeAnswerForbiddenException
from proxysvc.transport.http.exception.base import ChangeNoLongerAppliesException
from proxysvc.transport.http.exception.base import LoopNotFoundException
from proxysvc.transport.http.exception.base import CycleNotFoundException
from proxysvc.transport.http.exception.base import InvalidLoopException
from proxysvc.transport.http.exception.base import LoopKeyTakenException
from proxysvc.transport.http.exception.base import LoopNotDraftException
from proxysvc.transport.http.exception.base import LoopNotCommittedException
from proxysvc.transport.http.exception.base import LoopNotLiveException
from proxysvc.transport.http.exception.base import LoopNotPausableException
from proxysvc.transport.http.exception.base import LoopNotPausedException
from proxysvc.transport.http.exception.base import LoopNotRetirableException
from proxysvc.transport.http.exception.base import LoopNotCyclableException
from proxysvc.transport.http.exception.base import LoopRetiredException
from proxysvc.transport.http.exception.base import InvalidDecisionContextException
from proxysvc.transport.http.exception.base import InvalidDecisionsException
from proxysvc.transport.http.exception.base import InvalidOutcomeException
from proxysvc.transport.http.exception.base import InvalidRequestIdException
from proxysvc.transport.http.exception.base import InvalidCursorException
from proxysvc.transport.http.exception.base import SummaryRangeException
from proxysvc.transport.http.exception.base import ConnectionLevelsForbiddenException
from proxysvc.transport.http.exception.base import ConnectionNotFoundException
from proxysvc.transport.http.exception.base import OAuthRequestNotFoundException
from proxysvc.transport.http.exception.base import WebhookNotFoundException
from proxysvc.transport.http.exception.base import InvalidWebhookURLException
from proxysvc.transport.http.exception.base import KeyNotFoundException
from proxysvc.transport.http.exception.base import InvalidKeyLabelException
from proxysvc.transport.http.exception.base import AgentNotFoundException
from proxysvc.transport.http.exception.base import InvalidAgentNameException
from proxysvc.transport.http.exception.base import AgentNameTakenException
from proxysvc.transport.http.exception.base import InvalidAgentOwnerException
from proxysvc.transport.http.exception.base import GitHubNotConnectedException
from proxysvc.transport.http.exception.base import GitHubAlreadyConnectedException
from proxysvc.transport.http.exception.base import GitHubUnavailableException
from proxysvc.transport.http.exception.base import GitHubSignatureException
from proxysvc.transport.http.exception.base import PinTargetNotFoundException

__all__ = [
    "BaseAPIException",
    "BadRequestException",
    "UnauthorizedException",
    "ForbiddenException",
    "NotFoundException",
    "ConflictException",
    "UnprocessableEntityException",
    "MethodNotAllowedException",
    "RateLimitedException",
    "UsageLimitException",
    "InternalServerException",
    "ServiceUnavailableException",
    "UserNotFoundException",
    "InvalidTokenException",
    "InvalidAPIKeyException",
    "InsufficientScopesException",
    "PlanTierRequiredException",
    "EmailNotVerifiedException",
    "SignupClosedException",
    "InvalidIdentityException",
    "InvalidRequestException",
    "InviteLimitException",
    "UserAlreadyExistsException",
    "APIKeyLimitException",
    "OwnMembershipException",
    "LastAdminException",
    "ResetLinkUnavailableException",
    "MemberDeactivatedException",
    "EmailChangeUnavailableException",
    "IncorrectPasswordException",
    "AlreadyMemberException",
    "InvitePendingException",
    "SeatLimitException",
    "UnknownPriceException",
    "SelectionException",
    "MetricNotFoundException",
    "InvalidMetricException",
    "MetricNameTakenException",
    "MetricInUseException",
    "ChangeNotFoundException",
    "ChangeNotUndoableException",
    "ChangeAnsweredException",
    "ChangeAnswerForbiddenException",
    "ChangeNoLongerAppliesException",
    "LoopNotFoundException",
    "CycleNotFoundException",
    "InvalidLoopException",
    "LoopKeyTakenException",
    "LoopNotDraftException",
    "LoopNotCommittedException",
    "LoopNotLiveException",
    "LoopNotPausableException",
    "LoopNotPausedException",
    "LoopNotRetirableException",
    "LoopNotCyclableException",
    "LoopRetiredException",
    "InvalidDecisionContextException",
    "InvalidDecisionsException",
    "InvalidOutcomeException",
    "InvalidRequestIdException",
    "InvalidCursorException",
    "SummaryRangeException",
    "ConnectionLevelsForbiddenException",
    "ConnectionNotFoundException",
    "OAuthRequestNotFoundException",
    "PinTargetNotFoundException",
    "WebhookNotFoundException",
    "InvalidWebhookURLException",
    "KeyNotFoundException",
    "InvalidKeyLabelException",
    "AgentNotFoundException",
    "InvalidAgentNameException",
    "AgentNameTakenException",
    "InvalidAgentOwnerException",
    "GitHubNotConnectedException",
    "GitHubAlreadyConnectedException",
    "GitHubUnavailableException",
    "GitHubSignatureException",
]
