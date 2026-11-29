from __future__ import annotations

import base64
import hmac
import json

from proxysvc.core.error import TokenInvalidError


def sign(secret: bytes, payload: dict) -> str:
    """a payload as compact json, signed and base64url-encoded."""
    data = json.dumps(payload, separators=(",", ":")).encode()
    sig = hmac.new(secret, data, "sha256").digest()[:16]
    return base64.urlsafe_b64encode(data + sig).decode()


def verify(secret: bytes, token: str) -> dict:
    """the payload of a token signed with secret; raises TokenInvalidError."""
    try:
        raw = base64.urlsafe_b64decode(token)
    except Exception as e:
        raise TokenInvalidError(f"failed to decode token: {e}")

    if len(raw) < 17:
        raise TokenInvalidError("token too short")

    data, sig = raw[:-16], raw[-16:]
    expected_sig = hmac.new(secret, data, "sha256").digest()[:16]

    if not hmac.compare_digest(sig, expected_sig):
        raise TokenInvalidError("invalid token signature")

    try:
        return json.loads(data)
    except json.JSONDecodeError as e:
        raise TokenInvalidError(f"failed to parse token payload: {e}")
