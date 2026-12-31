from __future__ import annotations

import asyncio

import pytest
import uvloop
from click.testing import CliRunner

from proxysvc import cli


@pytest.mark.parametrize(
    "command,serve",
    [
        ("serve", "_serve_both"),
        ("serve-http", "_serve_http"),
        ("serve-grpc", "_serve_grpc"),
    ],
)
def test_serving_runs_on_uvloop(monkeypatch, command, serve):
    loops = []

    async def fake(settings):
        loops.append(asyncio.get_running_loop())

    monkeypatch.setattr(cli, serve, fake)
    monkeypatch.setattr(cli, "configure_logging", lambda name: None)

    result = CliRunner().invoke(cli.cli, [command])

    assert result.exit_code == 0, result.output
    assert isinstance(loops[0], uvloop.Loop)
