from __future__ import annotations

import asyncio
import ipaddress
import socket
from collections.abc import Awaitable
from collections.abc import Callable
from urllib.parse import SplitResult
from urllib.parse import urlunsplit

Resolver = Callable[[str], Awaitable[list[str]]]

# prefixes whose last 32 bits are an ipv4 address: a mapped one, a compatible
# one, and one a nat64 gateway translates to. python calls the last two global
# whatever that address is.
_IPV4_IN_IPV6 = tuple(
    ipaddress.IPv6Network(network)
    for network in ("::ffff:0:0/96", "::/96", "64:ff9b::/96")
)


class HostUnresolvedError(Exception):
    """the host has no address."""


class HostNotPublicError(Exception):
    """at least one of the host's addresses isn't on the public internet."""


async def resolve(host: str) -> list[str]:
    infos = await asyncio.get_running_loop().getaddrinfo(
        host, 443, type=socket.SOCK_STREAM
    )
    return list(dict.fromkeys(info[4][0] for info in infos))


def _unwrapped(address: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address:
    ip = ipaddress.ip_address(address)
    if isinstance(ip, ipaddress.IPv6Address) and any(
        ip in network for network in _IPV4_IN_IPV6
    ):
        return ipaddress.IPv4Address(int(ip) & 0xFFFFFFFF)
    return ip


def is_public(address: str) -> bool:
    return _unwrapped(address).is_global


def _reaches(address: str) -> str:
    """one name for every way of writing the same destination."""
    for ip in (ipaddress.ip_address(address), _unwrapped(address)):
        if ip.is_loopback or ip.is_unspecified:
            return "loopback"
    return str(_unwrapped(address))


async def addresses_of(host: str, resolver: Resolver) -> list[str]:
    """the host's addresses, or none when it has none."""
    try:
        return [str(ipaddress.ip_address(host))]
    except ValueError:
        pass
    try:
        return await resolver(host)
    except OSError:
        return []


async def shares_address(
    host: str, addresses: list[str], others: tuple[str, ...], resolver: Resolver
) -> bool:
    """whether the host is one of the others, by name or by address."""
    name = host.lower().rstrip(".")
    reached = {_reaches(a) for a in addresses}
    for other in others:
        if name == other.lower().rstrip("."):
            return True
        if reached & {_reaches(a) for a in await addresses_of(other, resolver)}:
            return True
    return False


async def public_address(host: str, resolver: Resolver) -> str:
    """resolve the host once and vouch for every address it has, so a request
    sent to the returned address can't be turned inward by a second answer."""
    try:
        addresses = [str(ipaddress.ip_address(host))]
    except ValueError:
        try:
            addresses = await resolver(host)
        except OSError as e:
            raise HostUnresolvedError(host) from e
    if not addresses:
        raise HostUnresolvedError(host)
    if not all(is_public(a) for a in addresses):
        raise HostNotPublicError(host)
    return addresses[0]


def pinned_target(parts: SplitResult, address: str) -> str:
    """the url with its host replaced by the vetted address; the host itself
    goes in the Host header and the tls server name."""
    netloc = f"[{address}]" if ":" in address else address
    if parts.port is not None:
        netloc = f"{netloc}:{parts.port}"
    return urlunsplit((parts.scheme, netloc, parts.path or "/", parts.query, ""))
