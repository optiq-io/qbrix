from __future__ import annotations

from typing import Annotated

from email_validator import EmailNotValidError
from email_validator import validate_email
from pydantic import AfterValidator
from pydantic import WithJsonSchema
from pydantic_core import PydanticCustomError

PRIVATE_DOMAINS = ("local", "home.arpa", "test")
REFUSED_DOMAINS = ("localhost", "invalid", "onion", "arpa")

NOT_AN_ADDRESS = "this doesn't look like an email address"


def _refuse(message: str) -> PydanticCustomError:
    return PydanticCustomError("value_error", message)


def _suffix(domain: str, suffixes: tuple[str, ...], bare: bool) -> str | None:
    for suffix in suffixes:
        if domain.endswith("." + suffix) or (bare and domain == suffix):
            return suffix
    return None


def normalize_email(value: str) -> str:
    """the address qbrix stores, or a plain-worded refusal.

    accepts the private-network domains a self-hosted directory runs on, which
    email-validator refuses as special-use.
    """
    local, _, domain = value.strip().rpartition("@")
    domain = domain.lower()
    if domain in PRIVATE_DOMAINS:
        raise _refuse(NOT_AN_ADDRESS)
    private = _suffix(domain, PRIVATE_DOMAINS, bare=False)
    if private is None:
        refused = _suffix(domain, REFUSED_DOMAINS, bare=True)
        if refused is not None:
            raise _refuse(f"qbrix can't use addresses at .{refused}")
    # email-validator only lets .test through its special-use list, so a
    # private domain is checked as its .test twin and given back afterwards
    stand_in = domain[: len(domain) - len(private)] + "test" if private else domain
    try:
        parts = validate_email(
            f"{local}@{stand_in}", check_deliverability=False, test_environment=True
        )
    except EmailNotValidError as e:
        raise _refuse(NOT_AN_ADDRESS) from e
    checked = parts.domain
    if private:
        checked = checked[: len(checked) - len("test")] + private
    return f"{parts.local_part}@{checked}"


EmailAddress = Annotated[
    str,
    AfterValidator(normalize_email),
    WithJsonSchema({"type": "string", "format": "email"}),
]
