from __future__ import annotations

from datetime import timezone

from google.protobuf import struct_pb2
from google.protobuf import timestamp_pb2
from google.protobuf.json_format import MessageToDict

from qbrixproto import loop_pb2
from qbrixproto import loop_pb2_grpc

from proxysvc.service import ProxyService
from proxysvc.transport.grpc.auth.context import get_grpc_auth_context
from proxysvc.transport.grpc.exception.base import UnauthenticatedException


def unstruct(value):
    """undo Struct's one number type, so a property arrives as it would over
    http: Struct stores every number as a double, json.loads gives an int."""
    if isinstance(value, float) and value.is_integer():
        return int(value)
    if isinstance(value, dict):
        return {k: unstruct(v) for k, v in value.items()}
    if isinstance(value, list):
        return [unstruct(v) for v in value]
    return value


def _struct(value: dict) -> struct_pb2.Struct:
    struct = struct_pb2.Struct()
    struct.update(value)
    return struct


class LoopGRPCServicer(loop_pb2_grpc.LoopServiceServicer):
    """select(loop, context) and outcome(request_id, value) over grpc,
    answering as the http routes do."""

    def __init__(self, service: ProxyService):
        self._service = service

    async def Select(self, request, context):
        auth_ctx = get_grpc_auth_context()
        if auth_ctx is None:
            raise UnauthenticatedException("authentication context not available")
        properties = (
            unstruct(MessageToDict(request.context.properties))
            if request.context.HasField("properties")
            else None
        )
        answer = await self._service.select_loop(
            auth_ctx.tenant_id,
            request.loop,
            request.context.unit,
            properties,
            source=auth_ctx.source or None,
        )
        option = answer["option"]
        return loop_pb2.SelectResponse(
            option=loop_pb2.Option(
                key=option["key"],
                name=option["name"],
                config=_struct(option["config"]),
            ),
            request_id=answer["request_id"] or "",
            reason=answer["reason"],
            metric=answer["metric"] or "",
            window_seconds=answer["window_seconds"],
        )

    async def Outcome(self, request, context):
        auth_ctx = get_grpc_auth_context()
        if auth_ctx is None:
            raise UnauthenticatedException("authentication context not available")
        at = (
            request.at.ToDatetime(tzinfo=timezone.utc)
            if request.HasField("at")
            else None
        )
        answer = await self._service.outcome(
            auth_ctx.tenant_id,
            request.request_id,
            request.value if request.HasField("value") else None,
            request.id or None,
            at,
        )
        recorded_at = timestamp_pb2.Timestamp()
        recorded_at.FromMilliseconds(answer["at_ms"])
        return loop_pb2.OutcomeResponse(id=answer["id"], at=recorded_at)
