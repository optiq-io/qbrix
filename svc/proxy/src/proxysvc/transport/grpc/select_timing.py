from __future__ import annotations

import time

import grpc

from qbrixstore.redis import LoopSelectReason

from proxysvc.service import ProxyService
from proxysvc.transport.grpc.auth.context import get_grpc_auth_context

SELECT_METHOD = "/qbrix.loop.LoopService/Select"

_FAILED = frozenset({grpc.StatusCode.INTERNAL, grpc.StatusCode.UNAVAILABLE})


class SelectTimingInterceptor(grpc.aio.ServerInterceptor):
    """times a live loop's select over grpc, as SelectTimingMiddleware does over
    http. outermost, so sign-in and the rate limit are included."""

    def __init__(self, service: ProxyService):
        self._service = service

    async def intercept_service(self, continuation, handler_call_details):
        if handler_call_details.method != SELECT_METHOD:
            return await continuation(handler_call_details)

        started = time.perf_counter()
        handler = await continuation(handler_call_details)
        if handler is None:
            return handler

        async def timed(request, context):
            live = False
            try:
                response = await handler.unary_unary(request, context)
                live = response.reason == LoopSelectReason.LIVE.value
                return response
            finally:
                auth = get_grpc_auth_context()
                if auth is not None and (live or context.code() in _FAILED):
                    self._service.record_answer(
                        auth.tenant_id, time.perf_counter() - started
                    )

        return grpc.unary_unary_rpc_method_handler(
            timed,  # noqa
            request_deserializer=handler.request_deserializer,
            response_serializer=handler.response_serializer,
        )
