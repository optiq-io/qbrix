from __future__ import annotations

import time

from starlette.types import ASGIApp
from starlette.types import Message
from starlette.types import Receive
from starlette.types import Scope
from starlette.types import Send

from qbrixstore.redis import LoopSelectReason

from proxysvc.transport.http.constant import SELECT_PATH
from proxysvc.transport.http.router.select import get_proxy_service


class SelectTimingMiddleware:
    """times a live loop's select from its arrival to the last byte of its
    answer, sign-in and rate limit included, so it goes outermost. waiting
    for the caller to send the body is left out. a select qbrix failed counts
    too, because a timeout is the slowest answer there is; the caller's own
    errors don't."""

    def __init__(self, app: ASGIApp) -> None:
        self._app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope["path"] != SELECT_PATH
            or scope["method"] != "POST"
        ):
            await self._app(scope, receive, send)
            return

        started = time.perf_counter()
        state = scope.setdefault("state", {})
        status = 0
        uploading = True
        waited = 0.0

        async def timed_receive() -> Message:
            nonlocal uploading, waited
            if not uploading:
                return await receive()
            asked = time.perf_counter()
            message = await receive()
            waited += time.perf_counter() - asked
            uploading = message.get("more_body", False)
            return message

        async def timed_send(message: Message) -> None:
            nonlocal status
            await send(message)
            if message["type"] == "http.response.start":
                status = message["status"]
            elif message["type"] == "http.response.body" and not message.get(
                "more_body", False
            ):
                tenant_id = state.get("tenant_id")
                live = state.get("select_reason") == LoopSelectReason.LIVE.value
                if tenant_id and (live or status >= 500):
                    get_proxy_service().record_answer(
                        tenant_id, time.perf_counter() - started - waited
                    )

        await self._app(scope, timed_receive, timed_send)
