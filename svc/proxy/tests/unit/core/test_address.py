import pytest
from pydantic import BaseModel
from pydantic import ValidationError

from proxysvc.core.address import EmailAddress


class Body(BaseModel):
    email: EmailAddress


def refusal(value: str) -> str:
    with pytest.raises(ValidationError) as caught:
        Body(email=value)
    return caught.value.errors()[0]["msg"]


@pytest.mark.parametrize(
    "value",
    [
        "a@corp.local",
        "a@corp.home.arpa",
        "a@example.test",
        "a@corp.internal",
        "a@corp.lan",
        "a@example.com",
    ],
)
def test_accepts_public_and_private_network_domains(value: str) -> None:
    assert Body(email=value).email == value


def test_normalizes_the_domain_and_keeps_the_private_suffix() -> None:
    assert Body(email=" Admin@Corp.LOCAL ").email == "Admin@corp.local"
    assert Body(email="a@Corp.Home.Arpa").email == "a@corp.home.arpa"


@pytest.mark.parametrize(
    ("value", "suffix"),
    [
        ("a@localhost", "localhost"),
        ("a@box.localhost", "localhost"),
        ("a@x.invalid", "invalid"),
        ("a@x.onion", "onion"),
        ("a@1.168.192.in-addr.arpa", "arpa"),
    ],
)
def test_refuses_domains_that_can_never_hold_a_mailbox(value: str, suffix: str) -> None:
    assert refusal(value) == f"qbrix can't use addresses at .{suffix}"


@pytest.mark.parametrize(
    "value",
    [
        "",
        "admin",
        "a@",
        "@corp.local",
        "a@@corp.local",
        "a b@corp.local",
        "a@local",
        "a@test",
        "a@corp..local",
    ],
)
def test_refuses_what_is_not_an_address_in_plain_words(value: str) -> None:
    assert refusal(value) == "this doesn't look like an email address"


def test_schema_still_says_email() -> None:
    assert Body.model_json_schema()["properties"]["email"]["format"] == "email"
