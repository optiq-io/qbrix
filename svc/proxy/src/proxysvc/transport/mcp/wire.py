from __future__ import annotations

import json
from typing import Any

from proxysvc.transport.mcp.sdk import JAVASCRIPT_INSTALL
from proxysvc.transport.mcp.sdk import PYTHON_INSTALL

SERVER_TO_BROWSER = (
    "When select runs on your server and the result happens in the browser, as in a "
    "server-rendered page: put decision.requestId in the page with the option, create "
    'the browser client with storage: "none", and track there with { decisions: token }. '
    'Several loops on one page join their requestIds with "." into one token. '
    'docs_search, page sdks, "Where to report the result", has the full case.'
)


def _offline(loop: dict) -> dict[str, Any]:
    fallback = next(
        (option for option in loop["options"] if option["key"] == loop["fallback"]),
        None,
    )
    return {
        "key": loop["fallback"],
        "config": (fallback or {}).get("config") or {},
    }


def _value(loop: dict) -> tuple[str, str]:
    if loop["metric"]["type"] == "conversion":
        return "1", "1 when the user converted"
    return "value", "the value it measured"


def server_python(loop: dict, base_url: str) -> str:
    offline = repr(_offline(loop))
    value, note = _value(loop)
    return f"""# {PYTHON_INSTALL}
import os

from qbrix import Qbrix

client = Qbrix(api_key=os.environ["QBRIX_API_KEY"], base_url="{base_url}")

# where select runs: during a render, in an API route
decision = client.select(
    "{loop["key"]}",
    context={{"unit": user_id}},
    settings={{"offline": {offline}, "timeout": 0.3}},
)
config = decision.option.config  # render this option
decisions = decision.request_id  # carry this token to where the result happens

# where the result happens, {note}; the id makes a retry count once
client.track("{loop["metric"]["name"]}", {value}, decisions=decisions, id=f"order-{{order_id}}")

# or, when the result happens in the code that called select:
# client.outcome(decision.request_id, {value})
"""


def server_javascript(loop: dict, base_url: str) -> str:
    offline = json.dumps(_offline(loop))
    value, note = _value(loop)
    return f"""// {JAVASCRIPT_INSTALL}
import {{ Qbrix }} from "@optiqio/qbrix";

const qbrix = new Qbrix({{ apiKey: process.env.QBRIX_API_KEY, baseUrl: "{base_url}" }});

// where select runs: during a render, in an API route
const decision = await qbrix.select(
  "{loop["key"]}",
  {{ unit: userId }},
  {{ offline: {offline}, timeout: 300 }},
);
const config = decision.option?.config; // render this option
const decisions = decision.requestId; // carry this token to where the result happens

// where the result happens, {note}; the id makes a retry count once
await qbrix.track("{loop["metric"]["name"]}", {value}, {{ decisions, id: `order-${{orderId}}` }});

// or, when the result happens in the code that called select:
// await qbrix.outcome(decision.requestId, {value});
"""


def browser_javascript(loop: dict, base_url: str) -> str:
    offline = json.dumps(_offline(loop))
    value, note = _value(loop)
    metric = loop["metric"]["name"]
    return f"""// {JAVASCRIPT_INSTALL}
import {{ Qbrix }} from "@optiqio/qbrix";

const qbrix = new Qbrix({{ apiKey: "optiq_...", baseUrl: "{base_url}" }});

// select runs in the browser, which remembers the decision until its window closes
const decision = await qbrix.select(
  "{loop["key"]}",
  {{ unit: visitorId }},
  {{ offline: {offline} }},
);
const config = decision.option?.config; // render this option

// later, on any page of this site, {note}
qbrix.track("{metric}", {value});

// or, when the result happens on your server: send qbrix.decisions("{metric}") with it,
// and track there with {{ decisions }}
"""


def wiring(loop: dict, base_url: str) -> dict[str, dict[str, str]]:
    """this loop's calls, by where select runs: track with its decisions, or
    outcome in the code that called select."""
    return {
        "server": {
            "python": server_python(loop, base_url),
            "javascript": server_javascript(loop, base_url),
        },
        "browser": {"javascript": browser_javascript(loop, base_url)},
    }
