from __future__ import annotations

from collections.abc import Awaitable
from collections.abc import Callable
from typing import Any

from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ResourceError
from mcp_types import CallToolResult
from mcp_types import Resource

from proxysvc.mod.auth.scope import ROLE_SCOPES
from proxysvc.mod.docs.index import DOCS_URL
from proxysvc.mod.docs.index import DocsIndex
from proxysvc.mod.docs.page import Page
from proxysvc.mod.metric.serialize import window_label
from proxysvc.service import ProxyService
from proxysvc.transport.mcp import error
from proxysvc.transport.mcp.tool import _arrival
from proxysvc.transport.mcp.tool import _moment
from proxysvc.transport.mcp.verifier import current_principal

LOOP_URI = "qbrix://loops/{loop}"
METRIC_URI = "qbrix://metrics/{metric}"
DOCS_URI = "qbrix://docs/{page}"
LOOPS_LISTED = 100
TEXT = "text/plain"
MARKDOWN = "text/markdown"

Listing = Callable[[], Awaitable[list[Resource]]]


class QbrixServer(MCPServer):
    """an mcp server whose resource list is the caller's own: the install's
    docs pages, then the workspace's loops and metrics."""

    def __init__(self, *args: Any, listing: Listing, **kwargs: Any):
        super().__init__(*args, **kwargs)
        self._listing = listing

    async def list_resources(self) -> list[Resource]:
        return [*await super().list_resources(), *await self._listing()]


def _can(scope: str) -> bool:
    return scope in ROLE_SCOPES.get(current_principal().role, ())


def _page_text(page: Page) -> str:
    lines = [f"# {page.title}", f"{DOCS_URL}/{page.slug}"]
    if page.description:
        lines += ["", page.description]
    shown: tuple[str, ...] = ()
    for section in page.sections:
        for depth, heading in enumerate(section.path):
            if shown[: depth + 1] != section.path[: depth + 1]:
                lines += ["", f"{'#' * (depth + 2)} {heading}"]
        shown = section.path
        lines += ["", section.text]
    return "\n".join(lines)


def _metric_text(found: dict, listed: dict | None) -> str:
    score = found["range"]
    kind = (
        f"{found['type']} from {score['lo']:g} to {score['hi']:g}"
        if score
        else found["type"]
    )
    loops = (listed or {}).get("loops") or []
    lines = [
        f"{found['name']} · {kind} · window {window_label(found['window_seconds'])}"
        f" · version {found['version']}",
        found["semantic"],
        (
            "Used by "
            + ", ".join(f"{loop['key']} ({loop['state']})" for loop in loops)
            + "."
            if loops
            else "No loop uses it yet."
        ),
    ]
    if listed is not None:
        lines.append(f"Now: {_arrival(listed['health'])}.")
    counts = found["health"]["counts"]
    lines.append("Last 7 days: " + ", ".join(f"{counts[k]} {k}" for k in counts) + ".")
    lines += ["", "Versions, newest first:"]
    for version in found["versions"]:
        line = (
            f"- {version['version']} · window {window_label(version['window_seconds'])}"
            f" · {version['semantic']} · by {version['created_by']['name'] or 'someone'}"
        )
        if version["created_at"]:
            line += f" on {_moment(version['created_at'])}"
        if version["reason"]:
            line += f" · {version['reason']}"
        lines.append(line)
    return "\n".join(lines)


def listing(service: Callable[[], ProxyService], docs: DocsIndex) -> Listing:
    """what resources/list shows a connection: every docs page, and the loops
    and metrics its role may read."""

    async def listed() -> list[Resource]:
        principal = current_principal()
        resources = [
            Resource(
                uri=DOCS_URI.format(page=page.slug),
                name=f"docs/{page.slug}",
                title=page.title,
                description=page.description or None,
                mime_type=MARKDOWN,
            )
            for page in docs.pages
        ]
        if _can("loop:read"):
            page = await service().list_loops(principal.tenant_id, limit=LOOPS_LISTED)
            resources += [
                Resource(
                    uri=LOOP_URI.format(loop=loop["key"]),
                    name=f"loops/{loop['key']}",
                    title=loop["name"],
                    description=f"A {loop['state']} loop.",
                    mime_type=TEXT,
                )
                for loop in page["loops"]
            ]
        if _can("metric:read"):
            resources += [
                Resource(
                    uri=METRIC_URI.format(metric=metric["name"]),
                    name=f"metrics/{metric['name']}",
                    title=metric["name"],
                    description=metric["semantic"],
                    mime_type=TEXT,
                )
                for metric in await service().list_metrics(principal.tenant_id)
            ]
        return resources

    return listed


def register(
    server: MCPServer,
    service: Callable[[], ProxyService],
    docs: DocsIndex,
    loop_get: Callable[..., Awaitable[CallToolResult]],
) -> None:
    """a loop, a metric and a docs page, each readable by its uri, so a person
    can attach one to a conversation. everything else stays a tool."""

    @server.resource(
        LOOP_URI,
        name="loop",
        title="A loop",
        description="What loop_get says about a loop, with each option's config.",
        mime_type=TEXT,
    )
    async def loop(loop: str) -> str:
        result = await loop_get(loop=loop, detail="full")
        text = result.content[0].text
        if result.is_error:
            raise ResourceError(text)
        return text

    @server.resource(
        METRIC_URI,
        name="metric",
        title="A metric",
        description="A metric: what it stands for, its type and window, the "
        "loops that use it, how its outcomes arrive and its versions.",
        mime_type=TEXT,
    )
    async def metric(metric: str) -> str:
        principal = current_principal()
        if not _can("metric:read"):
            raise ResourceError(str(error.role("read metrics")))
        found = await service().metric_detail(principal.tenant_id, metric)
        if found is None:
            names = [
                m["name"] for m in await service().list_metrics(principal.tenant_id)
            ]
            raise ResourceError(str(error.unknown_metric(metric, names)))
        listed = next(
            (
                m
                for m in await service().metrics_with_health(principal.tenant_id)
                if m["id"] == found["id"]
            ),
            None,
        )
        return _metric_text(found, listed)

    @server.resource(
        DOCS_URI,
        name="docs",
        title="A docs page",
        description="A page of this install's docs, whole.",
        mime_type=MARKDOWN,
    )
    async def page(page: str) -> str:
        found = next((p for p in docs.pages if p.slug == page), None)
        if found is None:
            raise ResourceError(
                str(error.unknown_docs_page(page, [p.slug for p in docs.pages]))
            )
        return _page_text(found)
