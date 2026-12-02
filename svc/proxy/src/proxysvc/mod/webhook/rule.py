from __future__ import annotations

from dataclasses import dataclass
from urllib.parse import urlsplit

from proxysvc.core.error import WebhookURLError
from proxysvc.core.outbound import HostNotPublicError
from proxysvc.core.outbound import HostUnresolvedError
from proxysvc.core.outbound import Resolver
from proxysvc.core.outbound import pinned_target
from proxysvc.core.outbound import public_address

MAX_URL_LENGTH = 2048
PUBLIC_ONLY = "qbrix's cloud only sends alerts to public https addresses."


@dataclass(frozen=True, slots=True)
class Route:
    """where a delivery connects: the url itself, or in the cloud the vetted
    address, with the host carried in the Host header and tls server name."""

    target: str
    host: str | None = None


async def route(url: str, *, public_only: bool, resolver: Resolver) -> Route:
    """check a webhook url against the edition's rule and say where to send.

    a self-hosted install may post to any http(s) address, its own network
    included. the cloud posts only over https to public addresses, so one
    workspace can't make qbrix reach into the network it runs in.
    """
    if len(url) > MAX_URL_LENGTH:
        raise WebhookURLError("This address is longer than 2048 characters.")
    try:
        parts = urlsplit(url)
        parts.port  # raises on a malformed port
    except ValueError as e:
        raise WebhookURLError("This isn't a valid address.") from e
    if not parts.hostname or (
        not public_only and parts.scheme not in ("http", "https")
    ):
        raise WebhookURLError(
            PUBLIC_ONLY
            if public_only
            else "qbrix sends alerts to an http or https address."
        )
    if parts.username or parts.password:
        raise WebhookURLError("The address can't carry a user name or password.")
    if not public_only:
        return Route(target=url)

    host = parts.hostname
    wrong = [] if parts.scheme == "https" else [f"This one is {parts.scheme}"]
    address = None
    try:
        address = await public_address(host, resolver)
    except HostUnresolvedError:
        wrong.append(f"{host} doesn't resolve")
    except HostNotPublicError:
        wrong.append(f"{host} is a private address")
    if wrong:
        raise WebhookURLError(f"{PUBLIC_ONLY} {', and '.join(wrong)}.")
    return Route(target=pinned_target(parts, address), host=host)


def masked(url: str) -> str:
    """the url up to its host: a Slack link's path is its credential."""
    parts = urlsplit(url)
    origin = f"{parts.scheme}://{parts.netloc.rpartition('@')[2]}"
    return f"{origin}/…" if (parts.path not in ("", "/") or parts.query) else origin
