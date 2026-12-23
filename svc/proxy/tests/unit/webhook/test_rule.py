"""a self-hosted webhook may post to any http(s) address; the cloud only over
https to an address on the public internet, checked against every address
its host resolves to."""

from __future__ import annotations

import pytest

from proxysvc.core.error import WebhookURLError
from proxysvc.mod.webhook.rule import masked
from proxysvc.mod.webhook.rule import route

pytestmark = pytest.mark.unit

PUBLIC = "93.184.216.34"


def _resolving_to(*addresses: str):
    async def resolve(host: str) -> list[str]:
        return list(addresses)

    return resolve


async def _unresolvable(host: str) -> list[str]:
    raise OSError("no such host")


@pytest.mark.parametrize(
    "url",
    [
        "http://alerts.internal/hook",
        "https://10.0.0.5/",
        "http://localhost:9000/x",
        "https://hooks.slack.com/services/T/B/x",
    ],
)
async def test_self_hosted_accepts_any_http_address(url):
    where = await route(url, public_only=False, resolver=_unresolvable)

    assert where.target == url
    assert where.host is None


@pytest.mark.parametrize(
    "url, resolves, message",
    [
        ("http://hooks.example/x", (PUBLIC,), "https"),
        ("https://10.0.0.5/", ("10.0.0.5",), "10.0.0.5 is a private address"),
        (
            "https://inward.example/x",
            ("192.168.1.4",),
            "inward.example is a private address",
        ),
        ("https://mixed.example/x", (PUBLIC, "127.0.0.1"), "private address"),
        ("https://[::ffff:10.0.0.1]/", ("::ffff:10.0.0.1",), "private address"),
    ],
)
async def test_cloud_refuses_what_isnt_public_https(url, resolves, message):
    with pytest.raises(WebhookURLError, match=message):
        await route(url, public_only=True, resolver=_resolving_to(*resolves))


async def test_cloud_refuses_a_host_that_doesnt_resolve():
    with pytest.raises(WebhookURLError, match="doesn't resolve"):
        await route(
            "https://nowhere.example/x", public_only=True, resolver=_unresolvable
        )


async def test_cloud_pins_the_vetted_address():
    where = await route(
        "https://hooks.example:8443/p?q=1",
        public_only=True,
        resolver=_resolving_to(PUBLIC),
    )

    assert where.target == f"https://{PUBLIC}:8443/p?q=1"
    assert where.host == "hooks.example"


@pytest.mark.parametrize("public_only", [True, False])
@pytest.mark.parametrize(
    "url, message",
    [
        ("ftp://hooks.example/x", "address"),
        ("https://", "address"),
        ("https://user:pw@hooks.example/x", "user name or password"),
        ("https://hooks.example:99999/x", "isn't a valid address"),
        ("https://hooks.example/" + "a" * 2048, "2048"),
    ],
)
async def test_both_editions_refuse_a_malformed_address(public_only, url, message):
    with pytest.raises(WebhookURLError, match=message):
        await route(url, public_only=public_only, resolver=_resolving_to(PUBLIC))


@pytest.mark.parametrize(
    "url, shown",
    [
        ("https://hooks.slack.com/services/T0/B0/secret", "https://hooks.slack.com/…"),
        ("http://alerts.internal:9000/", "http://alerts.internal:9000"),
        ("https://hooks.example?token=x", "https://hooks.example/…"),
    ],
)
def test_masked_stops_at_the_host(url, shown):
    assert masked(url) == shown


async def test_an_address_literal_is_judged_as_written_not_resolved():
    with pytest.raises(WebhookURLError, match="private address"):
        await route(
            "https://10.0.0.5/", public_only=True, resolver=_resolving_to(PUBLIC)
        )


async def test_the_cloud_names_everything_wrong_with_an_address_at_once():
    with pytest.raises(WebhookURLError) as refused:
        await route(
            "http://10.0.4.12/hook", public_only=True, resolver=_resolving_to(PUBLIC)
        )

    assert str(refused.value) == (
        "qbrix's cloud only sends alerts to public https addresses."
        " This one is http, and 10.0.4.12 is a private address."
    )


async def test_the_cloud_names_a_wrong_scheme_alone():
    with pytest.raises(WebhookURLError) as refused:
        await route(
            "http://hooks.example/x", public_only=True, resolver=_resolving_to(PUBLIC)
        )

    assert str(refused.value).endswith(" This one is http.")


STORES = ("redis", "db.internal", "10.0.0.9")


def _table(**addresses):
    async def resolve(host: str) -> list[str]:
        found = addresses.get(host.replace(".", "_").replace("-", "_"))
        if found is None:
            raise OSError(host)
        return found

    return resolve


@pytest.mark.parametrize(
    "url",
    [
        "http://redis:6379/",
        "http://REDIS./",
        "http://db.internal/x",
        "http://10.0.0.9:8123/",
        "http://[::ffff:10.0.0.9]:8123/",
        "http://alias.example:8123/",
    ],
)
async def test_no_edition_posts_to_qbrixs_own_stores(url):
    resolver = _table(redis=["10.0.0.7"], alias_example=["10.0.0.7"])

    with pytest.raises(WebhookURLError, match="own database or cache"):
        await route(url, public_only=False, resolver=resolver, own_hosts=STORES)


async def test_the_cloud_refuses_a_store_on_a_public_address():
    with pytest.raises(WebhookURLError, match="own database or cache"):
        await route(
            "https://alias.example/",
            public_only=True,
            resolver=_table(alias_example=[PUBLIC], db_internal=[PUBLIC]),
            own_hosts=STORES,
        )


async def test_every_name_of_the_loopback_is_the_same_store():
    with pytest.raises(WebhookURLError, match="own database or cache"):
        await route(
            "http://[::1]:8123/",
            public_only=False,
            resolver=_table(localhost=["127.0.0.1"]),
            own_hosts=("localhost",),
        )


async def test_a_self_hosted_name_is_connected_to_as_checked():
    where = await route(
        "https://hooks.internal:9000/x",
        public_only=False,
        resolver=_table(hooks_internal=["10.0.0.20", "10.0.0.21"]),
        own_hosts=STORES,
    )

    assert where.target == "https://10.0.0.20:9000/x"
    assert where.fallbacks == ("https://10.0.0.21:9000/x",)
    assert where.host == "hooks.internal:9000"
    assert where.server_name == "hooks.internal"


async def test_a_name_with_no_address_saves_but_has_nowhere_to_connect():
    where = await route(
        "http://later.example/x",
        public_only=False,
        resolver=_table(),
        own_hosts=STORES,
    )

    assert where.target is None
