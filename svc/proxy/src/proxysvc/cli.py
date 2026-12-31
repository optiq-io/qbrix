import asyncio

import click
import grpc
import uvicorn
import uvloop

from qbrixlog import configure_logging
from qbrixlog import get_logger
from qbrixproto import loop_pb2
from qbrixproto import loop_pb2_grpc
from qbrixruntime.grpc import bind
from qbrixruntime.grpc import build_server
from qbrixruntime.grpc import enable_reflection
from qbrixruntime.grpc import serve_until_shutdown
from qbrixruntime.shutdown import shutdown_signal
from qbrixruntime.task import drain
from qbrixstore.postgres.session import init_db
from qbrixstore.redis.client import RedisClient

from proxysvc.config import ProxySettings
from proxysvc.core.entitlements import UnlimitedEntitlements
from proxysvc.core.error import MemberDeactivatedError
from proxysvc.core.error import ResetLinkUnavailableError
from proxysvc.mod.auth.operator import create_auth_service
from proxysvc.runtime import ProxyRuntime
from proxysvc.transport.grpc.auth.interceptor import AuthInterceptor
from proxysvc.transport.grpc.loop import LoopGRPCServicer
from proxysvc.transport.grpc.exception.interceptor import ExceptionInterceptor
from proxysvc.transport.grpc.select_timing import SelectTimingInterceptor

logger = get_logger(__name__)


def build_grpc_server(
    settings: ProxySettings, runtime: ProxyRuntime
) -> grpc.aio.Server:
    """assemble the grpc server and bind its listen address."""
    server = build_server(
        settings,
        interceptors=[
            ExceptionInterceptor(),
            SelectTimingInterceptor(runtime.proxy_service),
            AuthInterceptor(settings),
        ],
    )

    loop_pb2_grpc.add_LoopServiceServicer_to_server(
        LoopGRPCServicer(runtime.proxy_service), server
    )

    enable_reflection(
        server,
        loop_pb2.DESCRIPTOR.services_by_name["LoopService"].full_name,
    )

    bind(server, settings)
    return server


def build_http_server(settings: ProxySettings, runtime: ProxyRuntime) -> uvicorn.Server:
    """point the http routers at the runtime's services and build the server.

    the app is imported here rather than at module scope because importing it
    registers routers off the global settings, which the grpc-only path has no
    reason to pay for.
    """
    from proxysvc.transport.http.app import app
    from proxysvc.transport.http.router.alert import set_proxy_service as set_alert
    from proxysvc.transport.http.router.change import set_proxy_service as set_change
    from proxysvc.transport.http.router.connection import (
        set_proxy_service as set_connection,
    )
    from proxysvc.transport.http.router.loop import set_proxy_service as set_loop
    from proxysvc.transport.http.router.metric import set_proxy_service as set_metric
    from proxysvc.transport.http.router.milestone import (
        set_proxy_service as set_milestone,
    )
    from proxysvc.transport.http.router.oauth import set_proxy_service as set_oauth
    from proxysvc.transport.http.router.outcome import (
        set_proxy_service as set_outcome,
    )
    from proxysvc.transport.http.router.pin import set_proxy_service as set_pin
    from proxysvc.transport.http.router.runtime import set_proxy_service as set_runtime
    from proxysvc.transport.http.router.select import set_proxy_service as set_select
    from proxysvc.transport.http.router.inbox import set_proxy_service as set_inbox
    from proxysvc.transport.http.router.summary import set_proxy_service as set_summary
    from proxysvc.transport.http.router.track import set_proxy_service as set_track
    from proxysvc.transport.http.router.webhook import (
        set_proxy_service as set_webhook,
    )
    from proxysvc.transport.http.router.github import set_proxy_service as set_github
    from proxysvc.transport.http.router.key import set_proxy_service as set_key
    from proxysvc.transport.http.router.agent import set_proxy_service as set_agent
    from proxysvc.transport.mcp.server import set_proxy_service as set_mcp

    for wire in (
        set_runtime,
        set_metric,
        set_loop,
        set_change,
        set_milestone,
        set_alert,
        set_summary,
        set_inbox,
        set_select,
        set_outcome,
        set_track,
        set_connection,
        set_pin,
        set_webhook,
        set_github,
        set_key,
        set_agent,
        set_oauth,
        set_mcp,
    ):
        wire(runtime.proxy_service)

    return uvicorn.Server(
        uvicorn.Config(
            app,
            host=settings.http_host,
            port=settings.http_port,
            timeout_keep_alive=settings.http_keep_alive_sec,
            log_level="warning",
            timeout_graceful_shutdown=settings.shutdown_grace_sec,
        )
    )


async def _serve_http_until(server: uvicorn.Server, shutdown: asyncio.Event) -> None:
    """run the http server until it stops on its own or shutdown is requested."""
    serving = asyncio.ensure_future(server.serve())
    stopping = asyncio.ensure_future(shutdown.wait())
    try:
        await asyncio.wait({serving, stopping}, return_when=asyncio.FIRST_COMPLETED)
        server.should_exit = True
        await serving
    finally:
        await drain(stopping)


async def _serve_grpc(settings: ProxySettings) -> None:
    async with shutdown_signal() as shutdown, ProxyRuntime(settings) as runtime:
        server = build_grpc_server(settings, runtime)
        logger.info(
            "starting proxy grpc server on %s:%s",
            settings.grpc_host,
            settings.grpc_port,
        )
        await server.start()
        await serve_until_shutdown(server, shutdown, grace=settings.shutdown_grace_sec)


async def _serve_http(settings: ProxySettings) -> None:
    async with shutdown_signal() as shutdown, ProxyRuntime(settings) as runtime:
        server = build_http_server(settings, runtime)
        logger.info(
            "starting proxy http server on %s:%s",
            settings.http_host,
            settings.http_port,
        )
        await _serve_http_until(server, shutdown)


async def _serve_both(settings: ProxySettings) -> None:
    async with shutdown_signal() as shutdown, ProxyRuntime(settings) as runtime:
        grpc_server = build_grpc_server(settings, runtime)
        http_server = build_http_server(settings, runtime)

        logger.info(
            "starting proxy grpc server on %s:%s",
            settings.grpc_host,
            settings.grpc_port,
        )
        logger.info(
            "starting proxy http server on %s:%s",
            settings.http_host,
            settings.http_port,
        )

        await grpc_server.start()
        try:
            await _serve_http_until(http_server, shutdown)
        finally:
            await grpc_server.stop(grace=settings.shutdown_grace_sec)


async def _reset_link(settings: ProxySettings, email: str) -> dict | None:
    init_db(settings.postgres_settings())
    redis = RedisClient(settings.redis_settings())
    await redis.connect()
    try:
        auth = create_auth_service(redis, UnlimitedEntitlements())
        return await auth.make_operator_reset_link(email)
    finally:
        await redis.close()


@click.group()
def cli():
    """proxy service cli."""
    configure_logging("proxy")


@cli.command()
@click.option("--host", default=None, help="grpc server host")
@click.option("--port", default=None, type=int, help="grpc server port")
def serve_grpc(host: str | None, port: int | None) -> None:
    """run grpc server only."""
    svc_settings = ProxySettings()
    if host:
        svc_settings.grpc_host = host
    if port:
        svc_settings.grpc_port = port
    uvloop.run(_serve_grpc(svc_settings))


@cli.command()
@click.option("--host", default=None, help="http server host")
@click.option("--port", default=None, type=int, help="http server port")
def serve_http(host: str | None, port: int | None) -> None:
    """run http server only."""
    svc_settings = ProxySettings()
    if host:
        svc_settings.http_host = host
    if port:
        svc_settings.http_port = port
    uvloop.run(_serve_http(svc_settings))


@cli.command()
@click.option("--grpc-host", default=None, help="grpc server host")
@click.option("--grpc-port", default=None, type=int, help="grpc server port")
@click.option("--http-host", default=None, help="http server host")
@click.option("--http-port", default=None, type=int, help="http server port")
def serve(
    grpc_host: str | None,
    grpc_port: int | None,
    http_host: str | None,
    http_port: int | None,
) -> None:
    """run both grpc and http servers."""
    svc_settings = ProxySettings()
    if grpc_host:
        svc_settings.grpc_host = grpc_host
    if grpc_port:
        svc_settings.grpc_port = grpc_port
    if http_host:
        svc_settings.http_host = http_host
    if http_port:
        svc_settings.http_port = http_port
    uvloop.run(_serve_both(svc_settings))


@cli.command("reset-link")
@click.argument("email")
def reset_link(email: str) -> None:
    """print a password reset link, on an install that sends no email."""
    try:
        link = asyncio.run(_reset_link(ProxySettings(), email))
    except (MemberDeactivatedError, ResetLinkUnavailableError) as e:
        raise click.ClickException(str(e)) from e
    if link is None:
        raise click.ClickException(f"no account with the email {email}")
    click.echo(link["reset_url"])


if __name__ == "__main__":
    cli()
