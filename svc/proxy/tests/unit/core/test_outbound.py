from __future__ import annotations

import pytest

from proxysvc.core.outbound import HostNotPublicError
from proxysvc.core.outbound import is_public
from proxysvc.core.outbound import public_address


@pytest.mark.unit
@pytest.mark.parametrize(
    "address",
    [
        "169.254.169.254",
        "10.0.0.1",
        "::1",
        "::",
        "fd00::1",
        "::ffff:169.254.169.254",
        "64:ff9b::a9fe:a9fe",
        "64:ff9b::a00:1",
        "64:ff9b:1::a9fe:a9fe",
        "::a9fe:a9fe",
        "2002:a9fe:a9fe::1",
        "2001:0:a9fe:a9fe::1",
    ],
)
def test_a_private_address_is_not_public_in_any_form(address):
    assert is_public(address) is False


@pytest.mark.unit
@pytest.mark.parametrize(
    "address",
    ["1.1.1.1", "2606:4700::1111", "::ffff:1.1.1.1", "64:ff9b::101:101"],
)
def test_a_public_address_is_public_in_any_form(address):
    assert is_public(address) is True


@pytest.mark.unit
async def test_a_host_with_one_translated_private_address_is_refused():
    async def resolver(host: str) -> list[str]:
        return ["1.1.1.1", "64:ff9b::a9fe:a9fe"]

    with pytest.raises(HostNotPublicError):
        await public_address("rebind.example.com", resolver)
