# AGENTS.md

Guidance for anyone, human or coding agent, working in this repository: the
architecture, where things live, the conventions, and the commands.
[`CONTRIBUTING.md`](CONTRIBUTING.md) covers the contribution process.

## Project overview

qbrix is a distributed system for multi-armed bandit optimization. It separates the
hot path (selection) from the learning path (training), so decisions stay
low-latency while parameter updates are eventually consistent.

## Architecture

```
                              ┌─────────────────────────────────────┐
                              │               proxy                 │
                              │  - REST + gRPC API, auth, RBAC      │
                              │  - loops, metrics, changes, MCP     │
                              │  - cloud edition plugin (ee)        │
                              └──────────┬──────────────────────────┘
                                         │ gRPC
                    ┌────────────────────┼────────────────────┐
                    ▼                    ▼                    ▼
            ┌───────────────┐    ┌───────────────┐    ┌───────────────┐
            │     motor     │    │     motor     │    │     motor     │
            │  (selection)  │    │  (selection)  │    │  (selection)  │
            └───────┬───────┘    └───────┬───────┘    └───────┬───────┘
                    └────────────────────┼────────────────────┘
                                         │ read (TTL cache via cachebox)
                                         ▼
                              ┌─────────────────────┐
                              │  Redis (params)     │
                              └─────────────────────┘
                                         ▲ write (batch)
                              ┌─────────────────────┐
                              │  cortex (sealer)    │
                              └──────────┬──────────┘
                                         │ read the ledger
                              ┌─────────────────────┐
                              │ ClickHouse (ledger) │
                              └─────────────────────┘
                                         ▲ trace writes
                              ┌─────────────────────┐
                              │   Redis Streams     │
                              │ selection, event,   │
                              │ milestone           │
                              └─────────────────────┘
                                         ▲ publish
                                       proxy ──► Postgres (loops, metrics,
                                                 tenants, users, billing)
```

### Services

**proxy** (`svc/proxy`): gRPC 50050, HTTP 8080
- Entry point for every client request: gRPC internally, REST (FastAPI) externally.
- Owns loops, metrics and their changes in Postgres; routes selection to motor.
- Publishes selection, metric (`qbrix:event`) and milestone events to Redis Streams.
- Auth: JWT tokens and API keys (prefix `optiq_`). Roles: admin, member, viewer.
- Multi-tenant: the tenant is resolved from the authenticated principal, never from
  a header.
- Every loop and metric write records a `Change` (`mod/change/`) on its own
  session, before commit, so the object and its record commit together. Write
  methods take a required `actor: Actor` (`core/actor.py`), built once per request:
  `get_actor` on HTTP, `_get_actor()` from `GRPCAuthContext` on gRPC. A change holds
  before and after. Every request has an id
  (`X-Request-ID` / `x-request-id`, kept when safe, otherwise minted), in the logs
  and on the change.
- `ProxyRuntime` (`proxysvc/runtime.py`) is the composition root: it owns Redis,
  `ProxyService`, `AuthService`, the invalidation bus and, in the cloud edition,
  `BillingService`, and starts and stops them in one place. `cli.py` only parses
  arguments and builds transports on a started runtime, so `serve-grpc`,
  `serve-http` and `serve` share one wiring and one teardown.
- Entitlement invalidation: a tier change publishes the tenant id on the Redis
  pub/sub channel `qbrix:invalidate:tenant` (`qbrixstore/channel.py`), and every
  replica evicts its principal, tier and usage caches. Delivery is best-effort; the
  caches' TTLs are the backstop. Anything else caching per-tenant entitlements
  should subscribe to this channel through `BroadcastBus`
  (`qbrixstore/redis/pubsub.py`) rather than add a second mechanism.
- `PROXY_RUNENV=dev` bypasses auth and seeds a dev user. That user is synthetic,
  so nothing that depends on a real tenant can be tested in dev mode.

**motor** (`svc/motor`): gRPC 50051
- The hot path: arm selection only. Stateless and horizontally scalable.
- Reads parameters from Redis through a TTL cache (cachebox), so allocation moves
  on cache refresh, not per request.
- Select latency is counted in memory and added to Redis every few seconds
  (`LatencyRecorder`, `qbrixstore/redis/latency.py`), never per request: motor
  times its decision, the proxy its whole answer (`select_timing.py`, outermost
  on both transports).

**cortex** (`svc/cortex`): gRPC 50052
- Runs the **sealer** (`sealer.py`, rules in `seal.py`), how loops learn, and
  writes parameters back to Redis. Off the hot path. Every `CORTEX_SEAL_INTERVAL_SEC` it seals loop decisions from the
  ClickHouse ledger up to "complete up to" (the `trace` group's oldest unfinished
  entry on `qbrix:selection` and `qbrix:event`), records them in
  `sealed_decisions`, then trains each cycle through `apply_learning`; the
  cycle's `sealed_up_to` moves in that transaction, so a repeated pass never
  learns twice. Rows are judged by `ledger_ms`, the stream entry's time, which
  trace stamps. Its `start()` never waits for ClickHouse, and the ledger's lag
  is in the Redis key `qbrix:ledger:progress`. Every 5 minutes of ledger time it
  also checks each cycle's milestones (`milestone.py`): its first window sealing,
  and a new leader after an hour's hold. A failed check never holds back learning.
- **One instance by design**: two sealers would race on the same parameters.

**trace** (`svc/trace`): gRPC 50053
- Consumes every stream and writes it to ClickHouse: `qbrix:selection` (decisions)
  to `selection_events` and `qbrix:event` (outcomes) to `metric_events`, the
  ledger the sealer reads, and `qbrix:milestone` to `milestones`, which has no TTL.
- Its `start()` never waits for ClickHouse: it retries the connection and the
  table migrations with backoff in the background, and no worker reads a stream
  until the tables exist.
- Scales horizontally: writes are append-only, and the `trace` consumer group
  delivers each entry to one replica. `TRACE_CONSUMER_NAME` must differ per replica.
- Batches live in memory until flushed, and once every other group has acked an
  entry it may already be trimmed from the stream, so the drain on `stop()` is
  the last copy.

**meter** (`ee/svc/meter`): gRPC 50054, cloud edition only
- Consumes `qbrix:selection` under its own `metering` group, sums selections per
  `(tenant, time bucket)`, and emits one Stripe meter event per bucket.
- **One instance by design**: replicas would split a bucket and each emit a partial
  sum under the same idempotency key, which Stripe dedups into an undercount.
- Acks only after Stripe accepts, so a crash or outage drains on recovery without
  double counting.

### Editions

One switch. The ledger is not behind it: trace and ClickHouse are part of every
install, and the proxy refuses to boot without `PROXY_CLICKHOUSE_HOST`.

- **`PROXY_EE_ENABLED`** loads the cloud plugin `proxysvc/ee/`: billing, plan tiers
  (`ee/plans.py`), the selection quota (`ee/metering/`), `PlanEntitlements`. Core
  reads plans only through `core/entitlements.Entitlements`; self-hosted gets
  `UnlimitedEntitlements` (no caps, no quota).

The proxy's route table and gRPC services are frozen in
`tests/integration/test_oss_boot.py`: anything mounted without editing it fails CI.

`proxysvc/edition.py` is the only core module that may name `proxysvc.ee`. It
imports nothing from it when EE is off, and fails at boot if EE is on but the
package is absent. In the console, `src/lib/edition.ts` is the only core file that
may import `src/ee` or `src/app/(ee)`; the gate vocabulary (`useEntitlements`,
granted / locked / absent) is in `src/lib/entitlements.ts`. Every cloud-only path
is listed in `bin/ee-paths.txt`, and CI deletes them all (`bin/strip-ee`) and runs
the Python suite and the console's checks, tests and build. The console reaches its
cloud modules only through `@edition/*`, which tsconfig resolves to `src/ee/edition`
or, with the plugin deleted, to `src/lib/edition-core`.

### HTTP API (`/api`)

| Prefix | Description |
|--------|-------------|
| `/api/auth` | login, register, profile, API keys, workspace, invites, roles, `/config` (unauthenticated) |
| `/api/v1/runtime` | service health, `/status`, `/latency` |
| `/api/v1/metrics`, `/api/v1/engines` | metrics, and the engines a loop can run |
| `/api/v1/loops` | loop CRUD, lifecycle, cycles, edits, history, results |
| `/api/v1/select`, `/api/v1/outcome`, `/api/v1/track` | the request path |
| `/api/v1/changes`, `/api/v1/summary`, `/api/v1/alerts`, `/api/v1/milestones`, `/api/v1/inbox`, `/api/v1/pins` | what happened and what needs an answer |
| `/api/v1/keys`, `/api/v1/connections`, `/api/v1/webhook`, `/api/v1/github`, `/oauth`, `/mcp` | keys, agent connections and integrations |
| `/api/v1/ee/billing` | Stripe billing (cloud edition) |

### Request flow

1. **Create and launch a loop**: proxy → Postgres, and the cycle's record → Redis
2. **Select**: client → proxy (auth) → motor → Redis (cached params); the decision
   → `qbrix:selection`
3. **Outcome / track**: client → proxy → `qbrix:event`
4. **Learn**: trace writes both streams to the ClickHouse ledger → cortex's sealer
   seals decisions and trains each cycle → Redis
5. **Results**: proxy reads the ledger → loop results, summary, milestones

## Frontend

`web/` is a pnpm workspace: the console, a Next.js 15 app (App Router, TypeScript), and
a shared UI package.

- **console** (`web/apps/console`, port 3001): the app. `output: standalone`. Calls
  the proxy same-origin at `/api` by default (`NEXT_PUBLIC_API_URL` overrides it at
  build time, for `next dev`). Uses @tanstack/react-query, recharts, date-fns,
  lucide-react.
- **@qbrix/ui** (`web/packages/ui`): the console's component set in `src/components/`
  (imported as `@qbrix/ui/components/*`: button, field, notice, toast, the mark, page
  errors, skeletons and the rest), its tokens in `src/styles/console.css` (Tailwind v4,
  CSS-first, no `tailwind.config.ts`; every role is `--n-*`, light and dark through
  `light-dark()`), scoped to `[data-console]`, which `ConsoleRoot` renders. Geist Sans
  and Geist Mono are in `src/fonts.ts`. A page outside `ConsoleRoot` gets none of the
  tokens; the parked cloud pages still use the old `@theme` in `globals.css`.

`docs/*.mdx` is the user documentation, rendered at qbrix.io/docs by the marketing
site. The site lives in its own repository and reads `docs/` from `main` at build
time, so a docs merge redeploys it (`docs.yml`). Run `pnpm check-docs` in `web/`
before pushing a docs change: CI runs it, and it catches a page that won't compile,
bad frontmatter, or a `/docs/...` link or anchor that doesn't resolve.

### Console routes

| Route | Description |
|-------|-------------|
| `/` | loops, the home page; `/loops` redirects here |
| `/loops/new`, `/loops/[loop]` | creating a loop, and a loop's page (brief, delivery, cycles, history) |
| `/inbox` | what waits on you, and what your connections and qbrix did |
| `/metrics`, `/metrics/[metric]` | metrics |
| `/changes`, `/changes/[id]` | every change in the workspace |
| `/settings/you/*`, `/settings/workspace/*` | your settings, and the workspace's (members, keys, connections, alerts, GitHub) |
| `/authorize` | approving an agent's connection |
| `/invite` | invite acceptance |
| `/checkout`, `/billing/*`, `/onboarding/billing` | cloud edition only, in `src/app/(ee)` |

## Libraries

### qbrixcore (`lib/core`)

The bandit algorithms.

- **Stochastic:** BetaTS, DiscountedTS, GaussianTS, DirichletTS, UCB1Tuned, KLUCB,
  KLUCBPlus, Epsilon, MOSS, MOSSAnyTime, Random
- **Contextual:** LinUCB, GLMUCB, LinTS, LogisticTS
- **Adversarial:** EXP3, EXP3IX, FPL
- **Meta:** MetaBanditPolicy, which selects among learners

Key abstractions:
- `BasePolicy`: `name`, `select()`, `train()`, `init_params()`, `user_params()`, with
  `category` (`stochastic`, `contextual`, `adversarial`, `meta`) and
  `reward_types` (`RewardType.BINARY`, `BOUNDED`, `CONTINUOUS`).
- `PolicyParam`: metadata for user-configurable parameters.
- `BaseParamState` (pydantic) and `BaseParamBackend` (`InMemoryParamBackend`,
  `RedisParamBackend`).
- `Agent`, `Pool` / `Arm`, `Context`.
- `ContextSchema` / `ContextProperty`: the declared context shape (categorical,
  numeric, boolean). `encode()` turns named properties into the vector; `dim` is
  derived and capped at `MAX_CONTEXT_DIM`.

Policies register in `qbrixcore/policy/__init__.py` (`POLICIES`).

### qbrixstore (`lib/store`)

Postgres, Redis and ClickHouse.

**Postgres** (SQLAlchemy 2.0, asyncpg): `Tenant`, `User`, `APIKey`, `Invite`,
`Metric`, `Loop`, `Cycle`, `Change`, connections, webhooks, and the billing tables
(`StripeCustomer`, `Subscription`, `Invoice`), which stay in the one migration
chain and are unused outside the cloud edition. The schema is owned by Alembic
(`qbrixstore/migrations/`); services never create tables.

**Redis:** `RedisClient` for params and each cycle's record;
`RedisStreamPublisher` / `RedisStreamConsumer` for the event streams. The consumer
is transport only, returning raw `(id, dict)` entries. `RedisSettings` carries the
connection only; which stream a publisher or consumer uses is passed explicitly.

**Stream topology** (`qbrixstore/stream/topology.py`):
- `StreamSpec` declares one stream: name, event type, consumer groups, `max_len`,
  per-group start ids. The registry (`SELECTION`, `EVENT`, `MILESTONE`) is the
  complete set.
- `delete_on_ack` is derived, never passed. `XDEL` on ack removes the entry for
  every group, so it is only safe with exactly one group; adding a group turns it
  off for all consumers.
- A fanned-out stream is trimmed instead: every worker periodically runs
  `XTRIM MINID` to the oldest entry any existing group still needs (its oldest
  pending, else its last delivered). `max_len` on `XADD` stays as the memory
  ceiling and binds only when a group lags that far, dropping entries it hasn't
  read. Each worker logs its own group's backlog against the cap: a warning past
  half, an error at the cap. Raising a cap means raising `TestMemoryBudget`
  with it.
- Joining a group not declared on the spec fails at construction.
- Stream names, groups and start positions are not configurable, because a
  publisher and consumer configured separately drift into silence rather than
  fail. Only `*_CONSUMER_NAME` (replica identity) and the caps
  (`*_STREAM_MAX_LEN`, one variable every service shares) are.

**Consumer loop** (`qbrixstore/stream/worker.py`): `StreamWorker` is the one loop
(create the group → reclaim the PEL → read → batch → handler → ack) that trace
and meter run on. Import it from `qbrixstore.stream.worker`; it is not
re-exported from `qbrixstore.stream`, to avoid an import cycle.
- The handler's return value decides the ack: return the ids to ack now, or `[]` to
  defer it (meter until Stripe accepts).
- `flush_interval_sec <= 0` hands over every non-empty read. `> 0` buffers to
  `batch_size` or the interval and then calls the handler even with an empty batch,
  so time-driven work can live there. Write-only handlers must guard on empty.
- A decode failure quarantines that entry (acked, logged with its payload,
  counted), not the batch. Only `EventDecodeError` is quarantined; anything else is
  a bug and goes to the retry loop.
- `stop()` drains the buffer through the handler and is the only way to stop a
  worker; never cancel its task.
- PEL recovery stops when it stops seeing new ids, not when `XAUTOCLAIM`'s cursor
  resets, since deferred acks keep entries pending.
- The worker, not the service, creates the group (`ensure_group()`), and retries
  that and PEL recovery with backoff until Redis answers. `consumer.connect()`
  touches no network, so a service's `start()` must not need Redis to be up. A
  `NOGROUP` read recreates the group at the registry's start id. A retried
  recovery never hands the same entry over twice.

**Events** (`qbrixstore/event/`): `SelectionEvent`, `MetricEvent`,
`MilestoneEvent`.
The `Event` base derives encode and decode from the dataclass fields. Decoding is
tolerant (unknown keys ignored, absent optional fields defaulted) because publishers
and consumers deploy separately; an absent required field raises `EventDecodeError`.

**ClickHouse** (the `clickhouse` extra): client, event read/write, migrations. Not
re-exported from the package root, so motor and meter never load the driver; trace
writes the ledger and cortex reads it.

### qbrixproto (`lib/proto`)

Generated gRPC stubs (`common`, `loop`, `motor`, `cortex`). Sources are in
`proto/`; regenerate with `make proto`. Never edit or format the stubs.

### qbrixlog (`lib/log`)

```python
from qbrixlog import configure_logging, get_logger, request_context

configure_logging("motorsvc")      # once, at startup
logger = get_logger(__name__)

with request_context("req-12345"):
    logger.info("processing request")
```

JSON output with `LOG_FORMAT=json`, text otherwise. Request ids propagate through
contextvars.

### qbrixruntime (`lib/runtime`)

How a service process starts, serves and stops, shared by all of them.

| Module | Provides |
|--------|----------|
| `shutdown.py` | `shutdown_signal()`: SIGTERM/SIGINT as an `asyncio.Event` |
| `grpc.py` | `build_server()`, `add_health()`, `enable_reflection()`, `bind()`, `serve_until_shutdown()` |
| `config.py` | `GrpcSettings`, inherited by every service's settings |
| `task.py` | `drain()`: cancel helper tasks and absorb their cancellation |

`serve_until_shutdown()` encodes constraints that are easy to break:
- The grpc server is stopped **before** its termination waiter is cancelled;
  cancelling `wait_for_termination()` on a running server kills teardown with a
  `CancelledError`.
- Signal handlers are installed **before** any library that manages its own.
  uvicorn restores whatever handler it displaced and re-raises the signal; with no
  handler of ours that is `SIG_DFL`, which kills the process mid-teardown.
- The health servicer's overall (`""`) entry goes to `NOT_SERVING` before draining,
  because that is the entry Kubernetes `grpc:` probes check.

Every service bounds its drain with `{SERVICE}_SHUTDOWN_GRACE_SEC` (default `20`).

## Roles and plans

| Role | Access |
|------|--------|
| admin | everything, including members, workspace settings and billing |
| member | all resource operations |
| viewer | read-only |

Plans exist only in the cloud edition, defined in
`svc/proxy/src/proxysvc/ee/plans.py` (`PLAN_LIMITS`, `FEATURE_MIN_TIER`). Request
rate is not tiered: a flat per-principal abuse guard (`ABUSE_RATE_LIMIT_PER_MINUTE`)
covers select, outcome and track on both transports. Invite emails are capped per
workspace per UTC day (`INVITES_PER_TENANT_PER_DAY`), counted on send, so
revoking and re-inviting cannot exceed it.

The unauthenticated auth endpoints (`login`, `register`, `refresh`,
`forgot-password`, `reset-password`) have their own Redis-backed pre-auth limiter,
per IP and, for login and forgot-password, per email, returning `429` with
`Retry-After`. The client IP is the `X-Forwarded-For` entry
`PROXY_TRUSTED_PROXY_HOPS` from the right (default `1`), or
`CloudFront-Viewer-Address` when `PROXY_TRUST_CLOUDFRONT_HEADER` is set
(`transport/http/auth/util.py`). The limits are constants in
`transport/http/auth/constant.py`, and are bypassed in dev mode.

## Tech stack

Python 3.14+ with uv workspaces; Postgres; Redis (params cache and streams);
cachebox; gRPC; FastAPI; ClickHouse (analytics); Stripe (cloud edition); Docker
Compose and Helm. Frontend: Next.js 15, TypeScript, Tailwind CSS v4, pnpm.

## Commands

```bash
make install                        # uv sync --all-packages
uv run pre-commit install           # black on commit, once per clone

uv run pytest                       # all tests (cloud edition on)
uv run pytest lib/core/tests        # one package
uv run pytest -k test_name          # one test
uv run pytest -m unit               # by marker: unit, integration, slow, performance
PROXY_EE_ENABLED=false uv run pytest svc/proxy   # self-hosted edition

make infra                          # postgres, redis and clickhouse (docker-compose.dev.yml)
make dev                            # infra, migrations, then all services locally
make dev-proxy                      # or one service: dev-motor, dev-cortex, dev-trace, dev-meter
make dev-tunnel                     # dev-proxy behind a cloudflared quick tunnel

make docker                         # full stack in containers, built from source
make docker-ee                      # plus the cloud edition (meter)

make proto                          # regenerate gRPC stubs
make lint                           # black --check
make fmt                            # black
make migrate                        # alembic upgrade head against localhost
make db-reset                       # reset postgres and re-apply migrations
make loadtest                       # headless load test (60s)
```

Frontend, from `web/` (what CI runs on the console):

```bash
pnpm install
pnpm dev:console                                  # next dev on 3001
pnpm --filter @qbrix/console check-boundary       # core must not import src/ee or (ee)
pnpm --filter @qbrix/console type-check
pnpm --filter @qbrix/console build
pnpm check-docs
```

Test config: `asyncio_mode = "auto"`, `--import-mode=importlib`,
`--strict-markers`. Tests substitute aiosqlite for Postgres, and the suite
conftest turns the cloud edition on unless the environment sets it.

**Migrations:** after changing `lib/store/qbrixstore/postgres/models.py`:

```bash
cd lib/store && POSTGRES_HOST=localhost uv run alembic revision --autogenerate -m "describe change"
# review the file in qbrixstore/migrations/versions/, then
make migrate
```

The runner ships in the qbrixstore wheel (`python -m qbrixstore.migrate upgrade
head`), and the Helm chart runs it as a hook Job. A migration that drops a column
still being written must be split across two releases, because the hook runs
before the new code rolls out.

**Compose files:** `docker-compose.yml` is the self-host quickstart (published
images behind an nginx gateway on port 8000, secrets from `bin/selfhost-init`).
`docker-compose.dev.yml` builds from source and is what every `make docker*` and
`make infra*` target uses; its settings are in `.env.dev.example`, with profiles
`cloud` and `mail` (Mailpit).

**Helm:** `helm/qbrix` defaults to the self-host shape (GHCR images, in-cluster
Postgres, Redis and ClickHouse, EE off, generated secrets). `bin/check-chart`
lints and renders it the way CI does. See `helm/README.md`.

## Conventions

### Writing

Docs, READMEs, release notes, changelog lines, pull request text and web copy
follow [`WRITING.md`](WRITING.md).

### Logging

Log messages are lowercase.

```python
logger.info("starting motor service on port 50051")   # good
logger.info("Starting motor service on port 50051")   # bad
```

### Comments

Rare, lowercase, and never stating the obvious. A comment explains a constraint
the code cannot show; rationale for a change belongs in the commit message.

### Imports

One imported name per line; standard library, third party, then local; absolute
imports for local modules.

```python
from qbrixcore.policy.ts import BetaTSPolicy
from qbrixcore.policy.ucb import UCB1TunedPolicy
from qbrixcore.agent import Agent
```

### Types and async

Type hints on every signature, with `from __future__ import annotations` for
forward references. Prefer async I/O, use `asyncio.gather` for concurrency, and
never block the event loop.

### Versions and releases

The product has one version, written in every `pyproject.toml`, `Chart.yaml` and
web `package.json`. release-please bumps all of them in its release PR
(`.github/workflows/release.yml`); never edit them by hand. PR titles are
conventional commits, enforced by `pr-title.yml`, because the squashed title is the
release-note line. Base images, compose and chart infrastructure images are pinned
by digest and actions by commit SHA; Dependabot keeps both current with minor and
patch updates. `bin/check-chart` holds the chart's infrastructure images equal to
compose's, since Dependabot cannot update the chart.

### Dependencies

Always uv, never pip:

```bash
uv add <package> --package <package-name>
uv add --dev <package>
uv sync --all-packages
```

## Configuration

Every service reads `{SERVICE}_*` environment variables (`PROXY_`, `MOTOR_`,
`CORTEX_`, `TRACE_`, `METER_`); the settings classes in each service's `config.py`
are the reference. The ones that change behaviour most:

| Variable | Effect |
|----------|--------|
| `PROXY_RUNENV` | `dev` bypasses auth (default `dev`) |
| `PROXY_EE_ENABLED` | cloud edition (default `false`) |
| `PROXY_CLICKHOUSE_HOST` | required; the proxy refuses to boot without it |
| `PROXY_SIGNUP_MODE` | `open`, `first-user` (default) or `invite-only` |
| `PROXY_EMAIL_PROVIDER` | `auto` (default), `resend`, `smtp` or `none`; with no provider, new accounts are auto-verified |
| `PROXY_CONSOLE_URL` | the console origin used in email links |
| `PROXY_CORS_ORIGINS` | browser origins beyond the localhost defaults |
| `{SERVICE}_POSTGRES_SSLMODE`, `{SERVICE}_REDIS_SSL`, `{SERVICE}_REDIS_USERNAME`, `{SERVICE}_CLICKHOUSE_SECURE` | TLS and ACL for managed stores, with a `*_CA_FILE` / `*_CA_CERT` each; the service settings inherit them from `qbrixstore.config` (`PostgresConnection`, `RedisConnection`, `ClickHouseConnection`), and the migrate runner reads the unprefixed `POSTGRES_*` |
| `PROXY_TRUSTED_PROXY_HOPS`, `PROXY_TRUST_CLOUDFRONT_HEADER` | how the pre-auth limiter finds the client IP |
| `{SERVICE}_SHUTDOWN_GRACE_SEC` | drain budget on shutdown (default `20`) |
| `*_CONSUMER_NAME` | stream consumer identity; must differ per replica |
| `SELECTION_STREAM_MAX_LEN`, `EVENT_STREAM_MAX_LEN`, `MILESTONE_STREAM_MAX_LEN` | stream caps, shared by every service; all three full must fit Redis (`TestMemoryBudget`) |
| `PROXY_CONTEXT_PROPERTIES_MAX_*`, `PROXY_CONTEXT_PROPERTY_NAME_MAX_LENGTH` | how big a select's `context.properties` may be; raising them grows every selection entry |
| `LOG_FORMAT`, `{SERVICE}_LOG_LEVEL`, `LOG_LEVEL` | logging |
