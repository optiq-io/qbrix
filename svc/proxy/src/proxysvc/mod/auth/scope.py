"""unified scope configuration for all protocols.

single source of truth for role scopes and protocol-specific
endpoint-to-scope mappings.
"""

# role scopes mapping - uses string keys for Postgres compatibility
ROLE_SCOPES = {
    "admin": [
        "system:admin",
        "user:read",
        "user:write",
        "user:delete",
        "agent:read",
        "agent:write",
        "agent:delete",
        "metric:read",
        "metric:write",
        "loop:read",
        "loop:write",
        "trace:read",
        "runtime:read",
    ],
    "member": [
        "agent:read",
        "agent:write",
        "agent:delete",
        "metric:read",
        "metric:write",
        "loop:read",
        "loop:write",
        "trace:read",
        "runtime:read",
    ],
    "viewer": [
        "agent:read",
        "metric:read",
        "loop:read",
        "trace:read",
        "runtime:read",
    ],
}


# abuse-protection rate limit, decoupled from plan tier (selections are the
# billed metric, metered separately). -1 disables it.
ABUSE_RATE_LIMIT_PER_MINUTE = 6000

# invite emails a tenant may send per utc day, whatever its seats.
INVITES_PER_TENANT_PER_DAY = 25


# with next on, everything a key reaches. a key's scopes are not consulted.
KEY_ROUTES: frozenset[tuple[str, str]] = frozenset(
    {
        ("POST", "/api/v1/select"),
        ("POST", "/api/v1/outcome"),
        ("POST", "/api/v1/track"),
    }
)
KEY_METHODS: frozenset[str] = frozenset(
    {
        "/qbrix.loop.LoopService/Select",
        "/qbrix.loop.LoopService/Outcome",
    }
)
KEY_REFUSED = "an api key can only ask for decisions and send outcomes"


# http endpoint to scope mapping for authorisation
ENDPOINT_SCOPES = {
    # decisions and outcomes
    ("POST", "/api/v1/select"): "agent:read",
    ("POST", "/api/v1/outcome"): "agent:write",
    ("POST", "/api/v1/track"): "agent:write",
    # metrics
    ("POST", "/api/v1/metrics"): "metric:write",
    ("PATCH", "/api/v1/metrics/*"): "metric:write",
    ("DELETE", "/api/v1/metrics/*"): "metric:write",
    ("GET", "/api/v1/metrics*"): "metric:read",
    # loops
    ("GET", "/api/v1/loops*"): "loop:read",
    ("POST", "/api/v1/loops/*/preview"): "loop:read",
    ("POST", "/api/v1/loops*"): "loop:write",
    ("PATCH", "/api/v1/loops/*"): "loop:write",
    ("PUT", "/api/v1/loops/*"): "loop:write",
    # changes: undoing also takes what writing to the change's target takes
    ("GET", "/api/v1/changes*"): "loop:read",
    ("POST", "/api/v1/changes/*"): "loop:write",
    ("GET", "/api/v1/summary"): "loop:read",
    ("GET", "/api/v1/alerts"): "loop:read",
    ("GET", "/api/v1/engines"): "loop:read",
    ("GET", "/api/v1/webhook*"): "loop:read",
    ("GET", "/api/v1/github"): "loop:read",
    # runtime
    ("GET", "/api/v1/runtime/*"): "runtime:read",
}


# grpc method to required scope mapping
RPC_SCOPES: dict[str, str] = {
    # decisions and outcomes
    "/qbrix.loop.LoopService/Select": "agent:read",
    "/qbrix.loop.LoopService/Outcome": "agent:write",
}
