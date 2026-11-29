from __future__ import annotations

# select, outcome and track: the only paths that take hot-path traffic from a
# customer's own frontend, which is why both the abuse rate limiter and the
# permissive cors policy key off them.
SELECT_PATH = "/api/v1/select"
OUTCOME_PATH = "/api/v1/outcome"
TRACK_PATH = "/api/v1/track"
