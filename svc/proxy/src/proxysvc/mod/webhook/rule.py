from __future__ import annotations

from dataclasses import dataclass
from urllib.parse import urlsplit

from proxysvc.core.error import WebhookURLError
from proxysvc.core.outbound import HostNotPublicError
from proxysvc.core.outbound import HostUnresolvedError
from proxysvc.core.outbound import Resolver
from proxysvc.core.outbound import addresses_of
from proxysvc.core.outbound import pinned_target
from proxysvc.core.outbound import public_address
from proxysvc.core.outbound import shares_address

MAX_URL_LENGTH = 2048
PUBLIC_ONLY = "qbrix's cloud only sends alerts to public https addresses."
OWN_STORE = "qbrix doesn't send alerts to its own database or cache."


@dataclass(frozen=True, slots=True)
class Route:
    """where a delivery connects: the url itself, or the vetted address, with
    the host carried in the Host header and tls server name.

    no target means the host has no address to connect to.
    """

    target: str | None
    host: str | None = None
    server_name: str | None = None
    fallbacks: tuple[str, ...] = ()


async def route(
    url: str,
    *,
    public_only: bool,
    resolver: Resolver,
    own_hosts: tuple[str, ...] = (),
) -> Route:
    """check a webhook url against the edition's rule and say where to send.

    a self-hosted install may post to any http(s) address, its own network
    included. the cloud posts only over https to public addresses, so one
    workspace can't make qbrix reach into the network it runs in. neither
    posts to `own_hosts`, the stores qbrix itself runs on.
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
    host = parts.hostname
    if not public_only:
        if not own_hosts:
            return Route(target=url)
        addresses = await addresses_of(host, resolver)
        if await shares_address(host, addresses, own_hosts, resolver):
            raise WebhookURLError(OWN_STORE)
        if addresses == [host]:
            return Route(target=url)
        # connect to what was just checked: a second lookup could answer
        # with a store's address
        targets = [pinned_target(parts, a) for a in addresses]
        return Route(
            target=targets[0] if targets else None,
            host=parts.netloc,
            server_name=host,
            fallbacks=tuple(targets[1:]),
        )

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
    if await shares_address(host, [address], own_hosts, resolver):
        raise WebhookURLError(OWN_STORE)
    return Route(target=pinned_target(parts, address), host=host, server_name=host)


def masked(url: str) -> str:
    """the url up to its host: a Slack link's path is its credential."""
    parts = urlsplit(url)
    origin = f"{parts.scheme}://{parts.netloc.rpartition('@')[2]}"
    return f"{origin}/…" if (parts.path not in ("", "/") or parts.query) else origin
