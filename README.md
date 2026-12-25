<p align="center">
  <img src="./asset/logo/svg/readme-banner.svg" alt="qbrix" width="100%">
</p>

<p align="center">
  <strong>The open-source decision engine. It decides on every request, and learns from what happens next.</strong>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="License: Apache-2.0"></a>
  <img src="https://img.shields.io/badge/python-3.14%2B-3776AB?logo=python&logoColor=white" alt="Python 3.14+">
</p>

---

qbrix decides product choices on every request and learns from what happens next.
You give it a place in your product where more than one thing could be shown: a
headline, a price, a ranking, a model. That place is a **loop**. qbrix picks an
option for every request and keeps learning which serves people best, for as long
as that choice exists in your product. There is no finished state and no winner to
call: a loop keeps deciding as people and your product change.

You run it yourself, and you and your agents set it up together. Claude Code, Cursor
or any MCP client works with qbrix the way you do in the console, and qbrix records every
change any of you makes, with who made it and why.

Deciding and learning run apart. `select` answers from what each loop has learned so
far, without waiting on anything else; qbrix writes every decision and outcome to a
ledger, and learns from it in the background.

## Features

- **Loops**: options with the config your app renders, who a loop decides for, and
  its fallback, from draft to live, paused, committed and retired.
- **Metrics and outcomes**: report a result with `track` wherever it happens, or
  with `outcome` for the decision you hold. qbrix handles windows, late outcomes and
  retries for you.
- **Engines**: Spinoza by default, Leibniz when a loop learns from context, Buridan
  for an even split. You pick one by name and set nothing else.
- **Agents as teammates**: a built-in MCP server. Your client signs in once and acts
  for you, and you choose what it may change on its own and what it asks you first.
- **A console**: your inbox, every loop with its share of decisions and lift, every
  change with undo, alerts when a loop needs a look, and roles (admin, member,
  viewer).
- **A ledger** of every decision and outcome in ClickHouse, which loops learn from
  and qbrix reads results from.
- **SDKs** for [Python](https://github.com/optiq-io/qbrix-python) and
  [JavaScript](https://github.com/optiq-io/qbrix-js) whose `select` returns your
  offline option, without throwing, when qbrix can't be reached.

## Quick start

You need Docker with Compose.

```bash
git clone https://github.com/optiq-io/qbrix.git && cd qbrix
bin/selfhost-init            # writes .env with generated secrets
docker compose up -d
```

Open <http://localhost:8000> and register. The first account creates the workspace
and becomes its admin; after that, people join by invite.

Then connect your agent. In Claude Code, from your project:

```bash
claude mcp add --transport http qbrix http://localhost:8000/mcp
```

Run `/mcp`, sign in, and ask it to set up a loop, or start the `start-loop` prompt:
it proposes the options, creates the loop as a draft, and opens a pull request that
wires it into your code. Create a key under **Settings → Keys**, and your app asks for
decisions with it through the [Python SDK](https://qbrix.io/docs/python-sdk):

```bash
pip install "qbrix[http]"
```

```python
import os

from qbrix import Qbrix

client = Qbrix(api_key=os.environ["QBRIX_API_KEY"], base_url="http://localhost:8000")

decision = client.select("checkout-headline", context={"unit": user_id})
headline = decision.option.config["headline"]

# where the result happens
client.track("purchase", 1, decisions=decision.request_id, id=f"order-{order_id}")
```

Launch the loop from the console, or from your agent once you approve it in your
inbox, and it starts deciding.
[Getting started](https://qbrix.io/docs/getting-started) walks the whole way.

### Kubernetes

```bash
curl -fsSL -o values.yaml https://raw.githubusercontent.com/optiq-io/qbrix/main/helm/qbrix/examples/values-selfhost.yaml
# set your host and TLS in values.yaml, then
helm install qbrix oci://ghcr.io/optiq-io/charts/qbrix -f values.yaml
```

See [`helm/README.md`](helm/README.md) for routing, secrets, external databases
and upgrades, and [self-hosting](https://qbrix.io/docs/self-hosting) for HTTPS,
email and backups.

## Architecture

| Service | Role |
|---------|------|
| **proxy** | REST and gRPC API, auth, loops, metrics and changes, the MCP server; publishes decisions and outcomes |
| **motor** | deciding: reads what each loop has learned from Redis and picks an option |
| **cortex** | learning: seals decisions from the ledger and trains each loop |
| **trace** | the ledger: writes decisions and outcomes from Redis Streams to ClickHouse |
| **console** | the web app |

Postgres holds loops, metrics, changes and users; Redis holds what loops have
learned and the event streams; ClickHouse holds the ledger. See
[how qbrix works](https://qbrix.io/docs/architecture).

## Editions

This repository is the whole product. Self-hosted, it has no usage limits, seat
caps or license keys.

If you'd rather not operate qbrix yourself, we host it for you: write to
[info@optiqio.com](mailto:info@optiqio.com) about managed hosting. Its billing and plan
code lives in the `ee` directories listed in [`bin/ee-paths.txt`](bin/ee-paths.txt).
That code is off unless `PROXY_EE_ENABLED` is set, and CI proves on every push that
the product runs with those directories deleted.

## Contributing

Issues and pull requests are welcome. [`CONTRIBUTING.md`](CONTRIBUTING.md) covers
the development setup, tests and conventions. Report security issues privately, as
described in [`SECURITY.md`](SECURITY.md).

## License

The core is licensed under [Apache-2.0](LICENSE). The content under the paths listed
in [`bin/ee-paths.txt`](bin/ee-paths.txt) is licensed under the
[qbrix Enterprise License](ee/LICENSE). The qbrix name and logo are trademarks of
Optiq B.V.; see [`TRADEMARKS.md`](TRADEMARKS.md).
