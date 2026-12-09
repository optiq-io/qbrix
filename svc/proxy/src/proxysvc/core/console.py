from __future__ import annotations

from typing import Literal
from urllib.parse import quote


def loop_url(console_origin: str, key: str) -> str:
    """a loop's page in the console."""
    return f"{console_origin}/loops/{quote(key, safe='')}"


def change_url(
    console_origin: str,
    target: Literal["loop", "metric"],
    ref: str,
    change_id: str,
) -> str:
    """where a person reads a change in the console: the loop's history, or
    the metric's page, opened at that change."""
    ref = quote(ref, safe="")
    if target == "loop":
        return f"{console_origin}/loops/{ref}/history?change={change_id}"
    return f"{console_origin}/metrics/{ref}?change={change_id}"


def history_url(console_origin: str, loop: str) -> str:
    """a loop's whole history in the console."""
    return f"{console_origin}/loops/{quote(loop, safe='')}/history"


def change_page_url(console_origin: str, change_id: str) -> str:
    """a change on its own page, where its person approves or declines it."""
    return f"{console_origin}/changes/{quote(change_id, safe='')}"


def github_settings_url(console_origin: str) -> str:
    """the workspace's GitHub settings in the console."""
    return f"{console_origin}/settings/workspace/github"
