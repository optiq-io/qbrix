from __future__ import annotations

import os
import sys

import click


@click.command()
@click.option(
    "--web", is_flag=True, default=False, help="start the web UI (default: headless)"
)
@click.option("--host", "-h", default="localhost", help="proxy host")
@click.option("--port", "-p", default=8080, type=int, help="proxy HTTP port")
@click.option(
    "--scheme",
    type=click.Choice(["http", "https"]),
    default="http",
    help="proxy URL scheme",
)
@click.option("--users", "-u", default=10, type=int, help="concurrent users")
@click.option(
    "--spawn-rate", "-r", default=1, type=float, help="users spawned per second"
)
@click.option(
    "--run-time",
    "-t",
    default=None,
    type=str,
    help="run time, such as 3m; required headless",
)
@click.option("--web-host", default="localhost", help="web UI host")
@click.option("--web-port", default=8089, type=int, help="web UI port")
@click.option("--loops", "-n", default=1, type=int, help="loops to launch")
@click.option("--options", default=3, type=int, help="options per loop")
@click.option(
    "--engine",
    default="spinoza",
    help="the engine each loop runs, from /api/v1/engines",
)
@click.option("--window", default=60, type=int, help="the metric's window, in seconds")
@click.option(
    "--track-share",
    default=0.3,
    type=float,
    help="share of conversions sent with track instead of outcome",
)
@click.option(
    "--properties",
    default=3,
    type=int,
    help="random properties sent with each select, 0 to 5",
)
def run(
    web: bool,
    host: str,
    port: int,
    scheme: str,
    users: int,
    spawn_rate: float,
    run_time: str | None,
    web_host: str,
    web_port: int,
    loops: int,
    options: int,
    engine: str,
    window: int,
    track_share: float,
    properties: int,
) -> None:
    """
    run the qbrix load test with locust: launch loops, drive select,
    outcome and track, and report whether learning kept up.

    examples:

        # 1 loop, headless for 3 minutes
        make loadtest

        # 3 loops of 4 options, web UI
        uv run python -m loadtest.cli -n 3 --options 4 --web

        # a remote install
        LOADTEST_TOKEN=... LOADTEST_API_KEY=optiq_... \\
            uv run python -m loadtest.cli -h qbrix.example.com -p 443 --scheme https -t 5m
    """
    if not web and not run_time:
        click.echo("error: --run-time is required headless; use --web or -t", err=True)
        sys.exit(1)

    os.environ["LOADTEST_PROXY_HOST"] = host
    os.environ["LOADTEST_PROXY_PORT"] = str(port)
    os.environ["LOADTEST_PROXY_SCHEME"] = scheme
    os.environ["LOADTEST_LOOPS"] = str(loops)
    os.environ["LOADTEST_OPTIONS"] = str(options)
    os.environ["LOADTEST_ENGINE"] = engine
    os.environ["LOADTEST_WINDOW_SECONDS"] = str(window)
    os.environ["LOADTEST_TRACK_SHARE"] = str(track_share)
    os.environ["LOADTEST_PROPERTIES"] = str(properties)

    # locust patches the standard library with gevent, so it loads before
    # requests does; settings are read at import, so after the environment
    from locust.main import main as locust_main

    from loadtest.setup import SetupError
    from loadtest.setup import check_access

    try:
        access = check_access()
    except SetupError as e:
        click.echo(f"error: {e}", err=True)
        sys.exit(1)

    click.echo(f"target: {scheme}://{host}:{port}{' (dev mode)' if access.dev else ''}")
    click.echo(
        f"loops: {loops} of {options} options on {engine}, window {window}s, "
        f"track share {track_share:.0%}, properties {properties}"
    )

    locust_args = ["locust", "-f", "loadtest/plan.py"]
    if web:
        locust_args.extend(["--web-host", web_host, "--web-port", str(web_port)])
        click.echo(f"web UI at http://{web_host}:{web_port}")
    else:
        locust_args.extend(
            ["--headless", "-u", str(users), "-r", str(spawn_rate), "-t", run_time]
        )
        click.echo(f"users: {users}, spawn rate: {spawn_rate}/s, run time: {run_time}")

    sys.argv = locust_args
    locust_main()


if __name__ == "__main__":
    run()
