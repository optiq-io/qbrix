from __future__ import annotations

import asyncio
import time

import grpc

from qbrixstore.redis import LoopSelectReason
from qbrixstore.redis import SelectOutcome

from proxysvc.mod.loop.select import classify
from proxysvc.service import ProxyService
from proxysvc.transport.grpc.auth.context import get_grpc_auth_context

SELECT_METHOD = "/qbrix.loop.LoopService/Select"


class SelectTimingInterceptor(grpc.aio.ServerInterceptor):
    """times a live loop's select over grpc, as SelectTimingMiddleware does over
    http. outside sign-in, so that is included, and inside the exception
    interceptor, whose status codes no longer say whose failure it was. a
    call the client stopped waiting for counts with the time it had taken."""

    def __init__(self, service: ProxyService):
        self._service = service

    async def intercept_service(self, continuation, handler_call_details):
        if handler_call_details.method != SELECT_METHOD:
            return await continuation(handler_call_details)

        arrived = time.perf_counter()
        handler = await continuation(handler_call_details)
        if handler is None:
            return handler
        # the message is read after this returns, at the caller's pace.
        signing_in = time.perf_counter() - arrived

        async def timed(request, context):
            started = time.perf_counter()
            counted = False
            try:
                response = await handler.unary_unary(request, context)
                counted = response.reason == LoopSelectReason.LIVE.value
                return response
            except asyncio.CancelledError:
                counted = True
                raise
            except Exception as e:
                counted = classify(e)[0] is SelectOutcome.ERROR
                raise
            finally:
                auth = get_grpc_auth_context()
                if counted and auth is not None:
                    self._service.record_answer(
                        auth.tenant_id, signing_in + time.perf_counter() - started
                    )

        return grpc.unary_unary_rpc_method_handler(
            timed,  # noqa
            request_deserializer=handler.request_deserializer,
            response_serializer=handler.response_serializer,
        )
