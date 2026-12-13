from __future__ import annotations

from proxysvc.core.error import AgentNameError

MAX_NAME_LENGTH = 64


def name_of(value: str) -> str:
    """an agent's name, trimmed, between 1 and 64 characters."""
    cleaned = value.strip()
    if not cleaned:
        raise AgentNameError("an agent's name can't be empty")
    if len(cleaned) > MAX_NAME_LENGTH:
        raise AgentNameError(f"an agent's name is at most {MAX_NAME_LENGTH} characters")
    return cleaned
