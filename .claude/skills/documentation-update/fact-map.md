# Docs Fact Map

Every checkable, user-facing claim in the public docs (`docs/*.mdx`), mapped to its **source of
truth**. When the source changes, the doc may become inaccurate. This is the reference for the
`documentation-update` skill (both CHECK and UPDATE modes).

Path shorthands used below:

| Short | Path |
|---|---|
| `P/` | `svc/proxy/src/proxysvc/` |
| `CORE/` | `lib/core/qbrixcore/` |
| `STORE/` | `lib/store/qbrixstore/` |
| `CON/` | `web/apps/console/src/` |
| `PY/` | `../qbrix-python/` (external) |
| `JS/` | `../qbrix-js/` (external) |
| `WWW/` | `../qbrix-www/apps/www/src/` (private, external) |

Cite sources by **file + grep anchor** (a constant name or a literal), never by line number:
line numbers drift.

## How docs reach readers

The 19 pages in `docs/` reach readers two ways:

1. **qbrix.io/docs.** The marketing site in the private `../qbrix-www` reads `docs/` from this
   repo's `main` at build time; a docs merge redeploys it (`.github/workflows/docs.yml`).
   - Loader: `WWW/lib/docs.ts` (`DOCS_DIR`, default `../qbrix/docs`). Every `.mdx` in `docs/`
     renders at `/docs/<slug>`.
   - Sidebar: `WWW/config/docs.ts` → `docSections`, in the pages' frontmatter `order`.
   - Removed pages: `WWW/config/docs.ts` → `retiredDocs` maps each old slug (`policies`,
     `pools-and-experiments`, `feature-gates`, …) to the page it bounces to. A slug that has a
     page again wins over its entry, so the entry should then go.
   - MDX components a page may use: `WWW/components/docs/mdx-components.tsx` → `mdxComponents`.
     The docs use `Callout`, `CodeTabs`/`CodeTab`, `Endpoint`, `Flow`/`Step`, `Steps`.
   - The local `../qbrix-www` checkout is often behind: read these files with
     `git -C ../qbrix-www show origin/main:<path>` after a fetch, not from the working tree.
2. **Agents, through MCP.** The proxy image ships `docs/` (`svc/proxy/Dockerfile`: `COPY docs`),
   and the `docs_search` tool serves it: `P/mod/docs/index.py` (`DOCS_FOLDER`, `DOCS_URL`,
   `ANSWER_CAP_CHARS`), folder from `P/config.py` `docs_path`.

**Structural invariants** (check first; they break the build, the nav or agents' answers):

| # | Invariant | How to check |
|---|-----------|--------------|
| S1 | Every slug in `docSections` has a `docs/<slug>.mdx` | `WWW/config/docs.ts` ↔ `ls docs`. A missing file breaks the sidebar link |
| S2 | Every `docs/<slug>.mdx` is in `docSections`, and none is in `retiredDocs` | an unlisted page renders but has no way in |
| S3 | Every `/docs/<slug>` link resolves | `cd web && pnpm check-docs` |
| S4 | Every `/docs/<slug>#<id>` anchor resolves to a heading | `pnpm check-docs` (github-slugger ids from heading text, as `rehype-slug` assigns) |
| S5 | A page uses only components in `mdxComponents` | `grep -ohE '<[A-Z][A-Za-z]+' docs/*.mdx \| sort -u` against the export. Only the site build catches a miss |
| S6 | Frontmatter `order` is 0–18 with no gaps or repeats, and matches the sidebar's reading order | `grep -m1 '^order:' docs/*.mdx` |

`pnpm check-docs` (`web/scripts/check-docs.mjs`, run in CI) also compiles every page and checks
the frontmatter the site reads (`title`, `description`, `order`).

---

## High-drift facts

Numbers and lists the docs quote verbatim, several of them on more than one page. Verify each
against its anchor first.

| # | Fact in docs | Pages | Source (anchor) |
|---|---|---|---|
| D1 | A self-hosted install has no usage limits: no cap on decisions, loops, metrics, members or keys | `roles-and-limits.mdx` "Limits", `self-hosting.mdx` | `P/core/entitlements.py` → `UnlimitedEntitlements` |
| D2 | What admins, members and viewers may do, row by row | `roles-and-limits.mdx` "Roles", `console.mdx` "What each role sees", `api-reference.mdx` "Roles" | `P/mod/auth/scope.py` → `ROLE_SCOPES`, `ENDPOINT_SCOPES`; admin-only routes `require_scopes([ADMIN])` in `P/transport/http/router/{key,webhook,github}.py`, `require_admin_user` in `router/invite.py` |
| D3 | A key reaches only `select`, `outcome` and `track`; anything else is `403 FORBIDDEN` | `roles-and-limits.mdx` "Keys", `sdks.mdx`, `api-reference.mdx` | `P/mod/auth/scope.py` → `KEY_ROUTES` (HTTP), `KEY_METHODS` (gRPC: select and outcome only, no track) |
| D4 | 6000 requests a minute per key, and the same per person, on select, outcome and track | `roles-and-limits.mdx`, `api-reference.mdx` "Limits" | `P/mod/auth/scope.py` → `ABUSE_RATE_LIMIT_PER_MINUTE` |
| D5 | A connection: 120 calls a minute, at most 30 changes; both ≥ 1 or the API won't start | `connections-and-autonomy.mdx`, `mcp-server.mdx`, `roles-and-limits.mdx`, `api-reference.mdx`, `configuration.mdx` | `P/config.py` → `mcp_calls_per_minute`, `mcp_changes_per_minute` (`ge=1`) |
| D6 | Invites: 25 a day per workspace (UTC, counted on send); an invite lasts 72 hours; an admin's reset link lasts 24 hours and works once | `roles-and-limits.mdx`, `api-reference.mdx` "Limits", "Invites", `console.mdx` "Settings" | `scope.py` → `INVITES_PER_TENANT_PER_DAY`; `P/mod/auth/service.py` → `_INVITE_TTL_HOURS`, `ADMIN_RESET_TTL_SEC` |
| D7 | A change to a loop (launch, pause, commit, delivery, a new cycle) is served within 30 seconds; `serving_within_seconds` | `architecture.mdx` "Timings", `loops.mdx` "Changing a delivery", "Pause and resume" | `P/config.py` → `experiment_cache_ttl`. Motor's own caches (`agent_cache_ttl` 300 s) are keyed by **cycle id** (`P/mod/loop/select.py`: `experiment_id=cycle_id`), so a new cycle is a fresh key and doesn't wait them out |
| D8 | An outcome reaches decisions about a minute after it seals; a sealing pass runs every few seconds | `introduction.mdx`, `architecture.mdx` "The ledger", "Timings" | `svc/motor/src/motorsvc/config.py` → `param_cache_ttl` (60); `svc/cortex/src/cortexsvc/config.py` → `seal_interval_sec` (10) |
| D9 | Ledger lag: `qbrix:ledger:progress` with `complete_up_to_ms`, `lag_ms`, `checked_ms`; expires after 5 minutes; "behind" past 2 minutes; `CORTEX_LEDGER_STALL_SEC` 60 s | `handling-outages.mdx` "How far learning is behind", `architecture.mdx`, `alerts.mdx` | `STORE/redis/client.py` → `LEDGER_PROGRESS_KEY`; `STORE/redis/health.py` → `LedgerProgress`, `LEDGER_PROGRESS_TTL_SEC`; `P/mod/status.py` → `LEARNING_BEHIND_MS`; cortex `config.py` → `ledger_stall_sec`; console words `CON/lib/workspace/status.ts` (`Learning is`) |
| D10 | Alert thresholds: decision errors over 5 % across 10 minutes with ≥ 100 calls (the safety pause); outcomes stopped (100 decisions, 30 minutes, 10×, active in the last hour); outcomes not learned (over 10 %, last hour, ≥ 100 outcomes, not judged with the ledger over 5 minutes behind); calls stopped (≥ 60 calls); a warning clears after 10 minutes | `alerts.mdx`, `handling-outages.mdx` | `STORE/redis/health.py` → `DECISION_ERROR_*`, `OUTCOMES_STOPPED_*`, `NOT_LEARNED_*`, `CALLS_STOPPED_MIN_CALLS`, `ALERT_CLEAR_HOLD_MINUTES` |
| D11 | Seven days: recovered alerts and told-you changes stay in the inbox | `alerts.mdx`, `connections-and-autonomy.mdx` | `P/mod/safety/read.py` → `RECOVERED_SHOWN`; `P/mod/inbox/source.py` → `NOTIFIED_WITHIN` |
| D12 | Default levels: a new connection asks first to launch a loop, start a cycle or retire one; creates drafts, metrics and notes on its own; tells you for the rest. Levels are never set over MCP | `connections-and-autonomy.mdx`, `getting-started.mdx`, `mcp-server.mdx` | `P/core/autonomy.py` → `KINDS`, `Level`, `NOT_BY_CONNECTIONS` |
| D13 | Connection lifetimes: access 8 hours; revoked after 90 days unused; a refresh used twice revokes it | `connections-and-autonomy.mdx` "How long a connection lasts" | `P/mod/connection/token.py` → `ACCESS_TTL`, `UNUSED_LIMIT`, `REFRESH_TTL` ("no maximum lifetime" holds only while the last two agree); `P/mod/connection/service.py` → `refresh token reused` |
| D14 | Paging: `limit` 50 by default, 200 at most (lists, history, alerts) | `loops.mdx`, `alerts.mdx`, `api-reference.mdx` "Pages" | `P/transport/http/router/loop.py` → `PAGE_LIMIT`, `PAGE_LIMIT_MAX` |
| D15 | Outcome limits: `track` takes 1–500 events; a decisions token holds 50; `id` and `unit` at most 256 characters; `at` at most 5 minutes ahead | `metrics-and-outcomes.mdx`, `sdks.mdx`, `api-reference.mdx`, SDK pages | `P/mod/loop/track.py` → `BATCH_MAX`; `P/mod/loop/token.py` → `DECISIONS_MAX`; `P/mod/loop/outcome.py` → `EVENT_ID_MAX_LENGTH`, `MAX_CLOCK_AHEAD_MS`; `P/mod/loop/select.py` → `UNIT_MAX_LENGTH`. SDK batching: `PY/qbrix/resource/decision.py` `TRACK_BATCH_MAX`, `JS/src/queue.ts` `BATCH_MAX` |
| D16 | API key prefix `optiq_`; header `X-API-Key` or a bearer | `api-reference.mdx`, `sdks.mdx`, SDK pages | `P/mod/auth/service.py` → `API_KEY_PREFIX`; `P/transport/http/app.py` → `"X-API-Key"` |
| D17 | Base URL: the install's address, `http://localhost:8000` on Compose (`QBRIX_PORT`); prefix `/api/v1`; SDK env vars `QBRIX_BASE_URL`, `QBRIX_API_KEY` | `getting-started.mdx`, `api-reference.mdx`, `self-hosting.mdx`, SDK pages | `docker-compose.yml` → `${QBRIX_PORT:-8000}:80`; `PY/qbrix/_config.py` `base_url`; `JS/src/config.ts` `DEFAULTS` |
| D18 | The ledger keeps 90 days; its queue is bounded | `self-hosting.mdx` "The ledger", `architecture.mdx` "Guarantees", `handling-outages.mdx` | `STORE/config.py` → `ttl_days`; `STORE/clickhouse/migrations.py` → `INTERVAL {ttl_days} DAY`; `STORE/stream/topology.py` → `max_len=` per stream (sized against the 1 GB Redis in compose and Helm) |

Don't document what is internal on purpose: the engine behind each engine name (see
`engines.mdx` below), cortex's batch sizes and worker counts, gRPC thread pools.

---

## Per-page fact map

### `introduction.mdx`
- The words (loop, option, decision, metric, outcome, engine, cycle, delivery, change, connection,
  key) must agree with the pages they link to; there is no code source for the prose.
- Loop lifecycle draft → live → committed / paused → retired → `P/transport/http/router/loop.py`
  `LoopState`.
- Engines Spinoza (default), Leibniz (context), Buridan (even split) → `CORE/engine/registry.py`
  `DEFAULT`.
- "Within about a minute of the seal" → D8. SDK offline behaviour → external (SDK section).

### `getting-started.mdx`
- `bin/selfhost-init` writes `.env` and takes `--url` (also `--port`, `--force`); Compose on
  `localhost:8000` → `bin/selfhost-init`, D17. Helm example → `helm/qbrix/examples/values-selfhost.yaml`.
- HTTPS required except on localhost → `bin/selfhost-init` (`over plain http`), and OAuth (see
  `connections-and-autonomy.mdx`).
- The first account becomes admin and registration closes → `P/mod/auth/service.py`
  (`public registration is closed`); `PROXY_SIGNUP_MODE` default `first-user`.
- What the agent does on its own and asks first → D12. Prompts `start-loop`, `explain-loop` →
  `P/transport/mcp/prompt.py`.
- Seal rule → `svc/cortex/src/cortexsvc/seal.py` (`MetricType.CONVERSION`).
- SDK snippets (`select(loop, context, settings={offline, timeout})`, `track`, `outcome`; JS
  timeout in ms, `requestId`) → external, see the SDK pages.

### `architecture.mdx` ("How qbrix works")
- Services table (API `proxy`, selection `motor`, analytics writer `trace`, learning `cortex`,
  console) and the three stores → `AGENTS.md` "Services". Unlike the old page, this one names
  services and stores on purpose; keep them in step with `AGENTS.md`.
- Deciding steps: a draft, paused or retired loop, or a request outside delivery, gets the
  fallback without motor → `P/mod/loop/select.py` (`_DECIDING`, `without asking motor`).
- Ledger steps and "never seals past complete" → `svc/cortex/src/cortexsvc/sealer.py`, `seal.py`
  (`SEALED_BY_OUTCOME`, `SEALED_BY_WINDOW`). Stall log → D9 (`the ledger is %.1fs behind`).
- Timings → D7, D8.
- Guarantees: an outcome refused by Redis answers `503` → `P/transport/http/router/{outcome,track}.py`
  (`EventPublishError` → `ServiceUnavailableException`); a decision is queued after `select`
  answers → `P/core/events.py` `emit_selection`; bounded queue → D18.

### `loops.mdx`
- Key: from the name, lowercase letters, digits, `_ - .`, starts with a letter or digit, at most
  64, `-2` when taken → `P/mod/loop/service.py` `KEY_MAX_LENGTH`, `_KEY`, `_unique`,
  `_key_from`. The reserved key `new` (`_RESERVED_LOOP_KEYS`) is not documented.
- At least 2 options → `MIN_OPTIONS`. Default engine → `CORE/engine/registry.py` `DEFAULT`.
- States → `LoopState`; select reasons `live`, `committed`, `outside_delivery`, `draft`,
  `paused`, `retired` → `STORE/redis/health.py` `LoopSelectReason`.
- Delivery: parts schedule / audience / rollout; rollout 0–100, default 100, 100 buckets from
  `loop_id:unit`; hours `HH:MM`, start after end runs past midnight; timezone needed with hours
  or a start date; at most 20 conditions and 100 `in` values; a missing property never holds →
  `P/mod/loop/delivery.py` (`Delivery`, `Hours`, `_CLOCK`, `MAX_CONDITIONS`, `MAX_LIST_VALUES`,
  `Exclusion`), `P/core/targeting.py` (`Operator`, `% 100`).
- Condition operators (10) → `P/core/targeting.py` `Operator = Literal[`.
- Context: categorical / numeric / boolean, unknown category counts as `other`, numbers clamped
  → `CORE/context_schema.py`. Context read covers the last day → `P/mod/loop/context.py`
  `ARRIVALS_MS`. Leibniz needs context → `CORE/engine/leibniz.py` `needs_context`.
- Change kinds and edit parts → `P/core/autonomy.py` `KINDS`; `router/loop.py` `EditPart`,
  `ChangeStatus`.
- History filters: `show` → `P/mod/change/note.py` `HistoryShow`; `who` → `router/loop.py`
  `Literal["member", "connection", "agent", "qbrix"]`. A note is at most 4,000 characters →
  `NOTE_MAX_LENGTH`.
- Results: `range` 24h / 7d / cycle, default 24h; lift over the 7 days ending one window ago;
  `calls` over the last hour; rate over the last 5 minutes; preview share over the last day →
  `P/mod/loop/result.py` (`PERIODS_MS`, `LIFT_RANGE_MS`, `HEALTH_MINUTES`, `RATE_MINUTES`,
  `SUMMARY_PERIOD`).
- Loops API routes and status codes → `router/loop.py` (`APIRouter(prefix="/loops"`); error codes
  → `P/transport/http/exception/base.py` (`code = "…"`; Conflict 409, BadRequest 400, NotFound
  404, Forbidden 403).

### `engines.mdx`
- Names `spinoza`, `leibniz`, `buridan`, default first then alphabetical → `CORE/engine/registry.py`
  `DEFAULT`; `P/mod/engine/catalog.py` (`sorted(ENGINES.names`).
- `suits`, `learns_from`, `needs` are copied **word for word** into the page's JSON → the
  class attributes in `CORE/engine/{spinoza,leibniz,buridan}.py`.
- Versions: every engine is `1.0` today, `versions` oldest first; spec forms `spinoza`,
  `spinoza:1`, `spinoza:1.3` → `EngineVersion(`, `CORE/engine/spec.py` `ACCEPTED_FORMS`.
  A new minor changes `latest` and `versions` in the JSON examples.
- Error details (invalid spec, unknown engine, no such major, Leibniz without context) →
  `spec.py`, `registry.py`, `CORE/engine/base.py`.
- A minor must state what changed and keep learned state → `registry.py` `_check_minors`.
- `GET /api/v1/engines` with `forms` → `P/transport/http/router/engine.py`.
- **Never** name the algorithm behind an engine: the map lives in each engine's `_resolve`, and
  the docs must not repeat it.

### `metrics-and-outcomes.mdx`
- Types conversion / count / value / score; a score needs its range →
  `CORE/engine/metric.py`.
- Name at most 64, charset; window default 24 hours (`86400`); created at version 1.0; semantic
  change `reword` / `same` / `new` → `P/mod/metric/service.py` (`NAME_MAX_LENGTH`, `_NAME`,
  `DEFAULT_WINDOW_SECONDS`, `SemanticChange`).
- Outcome limits → D15. A unit-only event is matched about a minute after arrival →
  `svc/cortex/src/cortexsvc/sealer.py` `DECISION_RACE_MS`.
- Health: 7 days, pulse 30 minutes, rate over 5 minutes, 24 arrival buckets plus overflow,
  dispositions learned / late / duplicate / unattributed / invalid → `P/mod/metric/health.py`
  (`ARRIVAL_RANGE_MS`, `PULSE_MINUTES`, `RATE_MINUTES`, `list_health`),
  `STORE/clickhouse/client.py` `ARRIVAL_BUCKETS`, `STORE/redis/health.py`
  `METRIC_HEALTH_DISPOSITIONS`. The `health` object in "List metrics" must list every key
  `list_health` returns.
- Errors and the text `a conversion is 0 or 1, got` → `exception/base.py`,
  `P/mod/loop/outcome.py`.
- Browser storage and metadata limits → external, `JS/`.

### `connections-and-autonomy.mdx`
- Levels and their console words → `P/core/autonomy.py` `Level`; `CON/lib/connection/level.ts`.
- Defaults → D12. One waiting change per kind per loop → `P/mod/change/repository.py`
  `_already_waiting`.
- Routes `/api/v1/connections/{id}/levels`, `/api/v1/inbox`, `/inbox/count` →
  `router/connection.py`, `router/inbox.py`. "Return to defaults" →
  `CON/components/settings/connection-page.tsx`. Inbox window → D11.
- Lifetimes → D13. Limits → D5.
- On your own install: `PROXY_PUBLIC_URL` falls back to `CONSOLE_URL` → `P/config.py`
  `public_origin`; routes `/oauth`, `/.well-known/oauth-authorization-server`, `/mcp`,
  `/.well-known/oauth-protected-resource` → `P/transport/http/router/oauth.py`,
  `P/transport/mcp/server.py` `METADATA_PATH`, and the routing in `deploy/compose/gateway.conf`
  and `helm/qbrix/charts/proxy/values.yaml`. `PROXY_SECRET_BOX_KEY` required, at least 32
  characters, checked outside dev → `P/runtime.py` `_verify_secrets`,
  `SECRET_BOX_KEY_MIN_LENGTH`; generated by `bin/selfhost-init` (`SECRET_BOX_KEY=$(secret)`).

### `mcp-server.mdx`
- **The tools table must list every registered tool**, no more, no fewer → `P/transport/mcp/tool.py`,
  the `(fn, _READ|_CREATE|_DESTRUCTIVE)` list passed to `server.add_tool`. Read-only and
  destructive hints come from the same list.
- `loops_list` 20 a page, at most 100 → `LIMIT_DEFAULT`, `LIMIT_MAX`; `detail` → `DetailArg`;
  `workspace_summary` 7 days by default, 30 at most → `at most 30 days back`;
  `docs_search` ≈ 5K tokens → `P/mod/docs/index.py` `ANSWER_CAP_CHARS`.
- Change statuses `applied` / `waiting` / `declined`; a repeat within 5 minutes returns the first
  result → `P/transport/mcp/repeat.py` `REPEAT_WINDOW_SEC`.
- Undoable kinds → `P/mod/change/undo.py` `UNDOABLE_KINDS`; the page's list must match it.
- Prompts `start-loop`, `explain-loop`, `weekly-review` → `P/transport/mcp/prompt.py`.
- The instructions block is copied **verbatim** → `P/transport/mcp/instructions.py`
  `INSTRUCTIONS`.
- MCP revision `2026-07-28` → `P/transport/mcp/ask.py` `ASKS_SINCE`.
- Refusal text → `P/transport/mcp/error.py` `too_many_changes`. Limits → D5.
- Client install lines (Claude Code, Codex, VS Code) → `CON/lib/connection/mcp.ts`.

### `alerts.mdx`
- Signals `decision_errors`, `outcomes_stopped`, `outcomes_not_learned`, `calls_stopped` and
  their `evidence` keys → `P/mod/safety/rule.py`. Thresholds → D10. Only live and committed loops
  are watched → `P/mod/safety/alert.py` `WATCHED`. Resolutions `cleared` / `resumed` /
  `retired`, events `opened` / `recovered` → `P/mod/safety/service.py`.
- Webhook: secret `whsec_`, last 5 deliveries, unreadable-secret text, test text
  `Test from … · qbrix` → `P/mod/webhook/service.py` (`SECRET_PREFIX`, `RECENT_DELIVERIES`,
  `UNREADABLE`). 10 s timeout, no redirects, user agent `qbrix/<version>` →
  `P/mod/webhook/sender.py`. Headers `qbrix-signature` (`t=…,v1=…`), `qbrix-delivery` →
  `signature.py`, `sender.py`. Gathered for a minute; retries 30 s, 1, 2, 5, 15, 30 minutes,
  then hourly, for a day → `P/mod/webhook/dispatch.py` (`GATHER`, `RETRY_AFTER`, `RETRY_EVERY`,
  `GIVE_UP_AFTER`). Message words → `P/mod/webhook/text.py`. Public `https` only on managed
  hosting → `P/mod/webhook/rule.py` `PUBLIC_ONLY`. The webhook `value` is the alert's
  `evidence` minus `signal`, so a new evidence key reaches the payload without a doc change.
- Learning lag words → D9.

### `console.mdx`
The console's controls are navigation instructions: a label that no longer matches reads as a
missing feature. Name the constant, not the page.

| Doc claim | Anchor | File |
|---|---|---|
| Navigation: Inbox, Loops, Metrics, Changes; pages on a phone | `navItems`, `onPhone` | `CON/components/shell/nav.ts` |
| "Search or do" (⌘K); shortcuts ⌘K, G W, G Y, ? | `Search or do`; `SHORTCUTS` | `CON/components/shell/sidebar.tsx`; `keys.tsx` |
| "Connect a client" in the you menu | `label="Connect a client"` | `CON/components/shell/your-menu.tsx` |
| Theme light / dark / system | `THEME_OPTIONS` | `CON/components/settings/theme-switch*` |
| Inbox sections and their order | `TITLES`; `INBOX_ORDER` | `CON/components/inbox/inbox-list.tsx`; `CON/lib/inbox/item.ts` |
| Home sentences ("is learning", "needs a look", "is waiting on you") | `NEEDS_A_LOOK`, `WAITING_ON_YOU` | `CON/lib/header/status.ts` |
| "What happened", "All changes" | `title="What happened"` | `CON/components/loops/happened.tsx` |
| Set up qbrix card: 4 steps, on the home page only | `STEPS`; `<SetUpCard />` | `CON/lib/workspace/set-up.ts`; `sidebar.tsx` |
| "New loop" | `label: "New loop"` | `CON/components/loop-form/new-loop-page.tsx` |
| A loop's tabs Overview / Brief / Delivery / Cycles / History; "Retire loop", "Delete draft" | `label: "Overview"` | `CON/components/loop/loop-page.tsx` |
| Changes filter everyone / people / agents / qbrix | `WHO_WORDS` | `CON/lib/change/filter.ts` |
| Settings tabs (you: Profile, Appearance, Your connections; workspace: General, Members, Connections (admin only), Keys, Alerts, GitHub) | `settingsSections` (`admin: true`) | `CON/components/settings/section.ts` |
| "Connect your client" and its client choices | `SettingsTitle title=`; `ClientId` | `CON/components/settings/connect-client.tsx`; `CON/lib/connection/mcp.ts` |
| A viewer's note "Ask an admin or a member…" | `viewOnly=` | `CON/components/loops/loops-page.tsx` |

Metric numbers on the page → `metrics-and-outcomes.mdx`. Members and invites → D6; roles → D2;
webhook deliveries → `alerts.mdx`.

### `github.mdx`
- Permissions (pull requests, contents, metadata, all read) and events (`pull_request`, `push`);
  a private app, on a personal account or an organisation; credentials sealed under the secret
  box key → `P/mod/github/service.py` (`PERMISSIONS`, `EVENTS`, `"public": False`,
  `private_key_ciphertext`).
- Mentions `qbrix:<key>`, a `qbrix/<key>` branch, a console `/loops/<key>` link; a squash merge
  adds no second entry → `P/mod/github/mention.py` (`_QBRIX`, `_SQUASHED`).
- Reach warning after a minute; private addresses → `service.py` `REACH_WINDOW`;
  `P/mod/github/reach.py` `PRIVATE_SUFFIXES`. Events path `/api/v1/github/events/` →
  `router/github.py`.
- Admins connect and disconnect, everyone sees the status → `router/github.py` `require_scopes`.
  Buttons "Change on GitHub", "Disconnect" → `CON/components/settings/github/github-page.tsx`.

### `sdks.mdx` · `python-sdk.mdx` · `javascript-sdk.mdx`
**External.** Read the SDK at its latest **published** release (the tag on its default branch),
not whatever branch the sibling checkout is on, and flag findings as external.
- Python (`PY/`): `pyproject.toml` (name `qbrix`, `requires-python`, extras `http`, `grpc`,
  `all`); `qbrix/_config.py` (`base_url` `http://localhost:8000`, `timeout` 5.0,
  `max_retries` 0, `retry_on`); `qbrix/_client.py` (`select`, `track`, `track_many`, `outcome`,
  `_resolve_transport`, `QBRIX_TRANSPORT`); `qbrix/model/decision.py` (`Settings`, `Tracked`,
  `TrackResult`); `qbrix/resource/decision.py` (`_UNREACHABLE`, `reason="offline"`);
  `qbrix/exception.py` (error classes); gRPC has no `track` → `_transport/_grpc/_routes.py`.
- JS (`JS/`): `package.json` (name `@optiqio/qbrix`, `engines.node`, no `dependencies`);
  `src/config.ts` (`DEFAULTS`: timeout 5000, maxRetries 0, retryOn `[429,502,503,504]`;
  storage `local` in a browser else `none`; flush interval 1000 / 0; `QBRIX_LOG`,
  `QBRIX_DEBUG`); `src/client.ts` (`select`, `outcome`, `track`, `decisions`, `setStorage`,
  `flush`, `AVAILABILITY_ERRORS`); `src/errors.ts` (`RateLimitedError.retryAfter`);
  `src/queue.ts` (`BATCH_MAX`).
- In this repo: reasons → `LoopSelectReason`; key routes → D3; token size → D15.
- "The SDKs only select, track and report outcomes" holds only while neither SDK exports a
  management resource.
- Trap: "retries a 429 or a 5xx" vs `retry_on` (429, 502, 503, 504) — a 500 is not retried,
  though `select`'s offline fallback does catch it.

### `handling-outages.mdx`
- The API waits 1 second for selection → `P/config.py` `select_timeout_ms`
  (`PROXY_CLIENT_MOTOR_SELECT_TIMEOUT_MS`).
- With Postgres down, keys keep working for about a minute → `P/mod/auth/service.py`
  `_api_key_cache` (`TTLCache(maxsize=500, ttl=60)`, not configurable).
- Safety pause → D10. Ledger lag → D9.
- The log line `failed to publish SelectionEvent` → `P/core/events.py`
  (`failed to publish %s`, built from the event's class name `STORE/event/selection.py`
  `SelectionEvent`).
- Monitors: `GET /api/health` → `P/transport/http/app.py`; gRPC health on 50051 / 50052 / 50053,
  `NOT_SERVING` on shutdown → each service's `grpc_port`, `lib/runtime/qbrixruntime/grpc.py`;
  ClickHouse `8123`; writer queue over half its cap → `STORE/stream/worker.py`;
  `LOG_FORMAT`, `SENTRY_DSN` → `lib/log/qbrixlog/config.py`. `GET /api/v1/runtime/status` →
  `router/runtime.py`, `P/mod/status.py`.
- SDK timeout and offline → external.

### `api-reference.mdx`
- **Every documented route exists with that method, and every mounted developer route is
  documented.** Sources: `P/transport/http/router/*.py` (`APIRouter(prefix=` and each
  `@router.`), mounted in `P/transport/http/app.py`; the frozen route table
  `svc/proxy/tests/integration/test_oss_boot.py` lists them all. Cloud-only `/api/v1/ee/billing/*`
  (`P/ee/billing/router.py`) is out of scope for the self-host docs.
- Signing in: `X-API-Key` or bearer, `optiq_` → D16; access token 30 minutes, refresh 7 days →
  `P/config.py` `jwt_access_token_expire_minutes`, refresh setting beside it.
- Roles per route → D2 (`ENDPOINT_SCOPES`). Error codes → `exception/base.py`.
- Request ids: up to 64 of `[A-Za-z0-9._-]` → `P/core/actor.py` `_REQUEST_ID`.
- Limits: D4, D5, D6; pre-auth limiter table → `P/transport/http/auth/constant.py`
  (`LOGIN_IP_PER_MIN` … `OAUTH_IP_PER_MIN`, `IP_BUCKETS`); `Retry-After` to the next minute →
  `auth/middleware.py`; client IP → `auth/util.py`, `PROXY_TRUSTED_PROXY_HOPS`,
  `PROXY_TRUST_CLOUDFRONT_HEADER`. Pages → D14; `track` → D15.

### `self-hosting.mdx`
- Compose: services (gateway, postgres, redis, migrate, proxy, motor, cortex, console,
  clickhouse, trace), gateway port, images `ghcr.io/optiq-io/qbrix/*`, env mapping
  (`CONSOLE_URL`, `TRUSTED_PROXY_HOPS`, `SIGNUP_MODE`, `EMAIL_PROVIDER`) → `docker-compose.yml`;
  `.env.example`; `bin/selfhost-init` (secrets it generates, `--url`, `--port`).
- Redis `noeviction`, append-only, `everysec`, 1 GB → `docker-compose.yml` and
  `helm/qbrix/values.yaml` (`maxmemory`); both must agree (`bin/check-chart`).
- Ledger → D18.
- Helm: Kubernetes 1.25+, Helm 3.10+ → `helm/README.md` only (no `kubeVersion` in `Chart.yaml`);
  keys `proxy.config.consoleUrl`, `signupMode`, `emailProvider`, `smtp`, `extraEnv`,
  `existingSecret` → `helm/qbrix/charts/proxy/values.yaml`, `helm/qbrix/values.yaml`; TLS
  example → `helm/qbrix/examples/values-selfhost.yaml` (`qbrix-tls`); migrations as a
  pre-upgrade hook → `helm/qbrix/charts/proxy/templates/migrate-job.yaml`.

### `configuration.mdx`
- Every documented variable and default must match its settings class, and the page should name
  every variable a self-hoster can usefully set: `ProxySettings` (`P/config.py`, nested
  `PROXY_CLIENT_MOTOR_*`, `PROXY_CLIENT_CORTEX_*`), `MotorSettings`, `CortexSettings`,
  `TraceSettings` (each `svc/*/src/*/config.py`), `GrpcSettings` (`lib/runtime/qbrixruntime/config.py`,
  `shutdown_grace_sec`), `ClickHouseSettings` (`STORE/config.py`), logging and Sentry
  (`lib/log/qbrixlog/config.py`). Cloud-only `METER_*` and `PROXY_STRIPE_*` stay out.
- "The API refuses to start with the default secrets" → `P/runtime.py` `_verify_secrets`
  (checks the JWT secret, token secret and secret box key, and only outside
  `PROXY_RUNENV=dev`); ClickHouse host required → `_verify_stores`.
- "Learning speed and write load" → D7, D8.

### `roles-and-limits.mdx`
- Roles → D2. One-person answers (only a connection's own person approves its changes or sets
  its levels) → `P/core/autonomy.py`, `P/mod/change/` approval checks, `router/connection.py`.
- "Every role sees every page" vs the admin-only workspace Connections tab → `settingsSections`
  `admin: true`.
- A workspace keeps an admin (no self-demotion, no self-deactivation, the only admin can't
  delete their account) → `P/mod/auth/service.py`.
- Keys → D3; limits → D1, D4, D5, D6; sign-in limits → `api-reference.mdx`.

---

## Watch list — changes that should trigger a check

| Changed source | Re-check |
|---|---|
| `P/mod/auth/scope.py` (`ROLE_SCOPES`, `ENDPOINT_SCOPES`, `KEY_ROUTES`, limits) | `roles-and-limits.mdx`, `api-reference.mdx`, `console.mdx`, `sdks.mdx` |
| `P/transport/http/router/**`, `P/transport/http/app.py`, `svc/proxy/tests/integration/test_oss_boot.py` | `api-reference.mdx`, and the page that owns the route |
| `P/transport/http/exception/base.py` (error codes) | `api-reference.mdx`, `loops.mdx`, `metrics-and-outcomes.mdx` |
| `P/transport/mcp/**` (tools, prompts, instructions, limits) | `mcp-server.mdx`, `connections-and-autonomy.mdx` |
| `P/core/autonomy.py`, `P/mod/change/**` | `connections-and-autonomy.mdx`, `mcp-server.mdx`, `loops.mdx`, `getting-started.mdx` |
| `P/mod/connection/**`, `router/oauth.py` | `connections-and-autonomy.mdx` |
| `P/mod/loop/**`, `P/core/targeting.py` | `loops.mdx`, `metrics-and-outcomes.mdx` |
| `P/mod/metric/**` | `metrics-and-outcomes.mdx`, `console.mdx` |
| `P/mod/safety/**`, `P/mod/webhook/**`, `STORE/redis/health.py` | `alerts.mdx`, `handling-outages.mdx` |
| `P/mod/github/**` | `github.mdx` |
| `P/mod/auth/service.py` (invites, resets, key cache, signup) | `roles-and-limits.mdx`, `api-reference.mdx`, `handling-outages.mdx`, `getting-started.mdx` |
| `CORE/engine/**`, `CORE/context_schema.py` | `engines.mdx`, `loops.mdx`, `metrics-and-outcomes.mdx` |
| `svc/*/src/*/config.py`, `P/runtime.py`, `lib/runtime/**`, `lib/log/**` | `configuration.mdx`, `architecture.mdx`, `handling-outages.mdx` |
| `svc/cortex/**` (seal, sealer, milestone) | `architecture.mdx`, `metrics-and-outcomes.mdx` |
| `STORE/stream/topology.py`, `STORE/config.py`, `STORE/clickhouse/**` | `self-hosting.mdx`, `architecture.mdx`, `handling-outages.mdx` |
| `CON/**` (labels, tabs, navigation, status words) | `console.mdx`, and the page quoting the words |
| `docker-compose.yml`, `.env.example`, `bin/selfhost-init`, `deploy/compose/**`, `helm/**` | `self-hosting.mdx`, `configuration.mdx`, `getting-started.mdx` |
| `WWW/config/docs.ts`, `WWW/components/docs/mdx-components.tsx` (external) | S1, S2, S5 |
| `PY/**`, `JS/**` (external) | the three SDK pages, `getting-started.mdx`, `handling-outages.mdx` |

