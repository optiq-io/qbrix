# qbrix load test

A load test for qbrix, built on [Locust](https://locust.io/). It launches loops, drives `select`, `outcome` and `track` against them, and reports at the end whether learning kept up.

## What a run does

1. **Setup.** It creates a conversion metric, `loadtest.conversion.<window>s`, or reuses it from an earlier run. Then it creates `--loops` loops with `--options` options each, and launches them.
2. **Traffic.** Each simulated user stays on one loop, and users are spread round-robin over the loops. A user selects with a fresh unit and random properties. Each option has a hidden conversion probability, spread evenly from 0.05 to 0.30 and shuffled. A decision that converts sends its conversion 0.1 to 2 seconds later: `--track-share` of them through `track`, the rest through `outcome`. A `track` carries the decision's token. With a `--window` over 120 seconds, half of them send only the unit instead. qbrix matches a unit-only event a minute after it arrives, so a shorter window would make every one of them late. Every tenth task is a health check.
3. **Report.** When the run ends, it prints each loop's options with:
   - the option's hidden probability, with the best option starred;
   - its share of the decisions in the run's first minute and in its last minute, counted from the select answers;
   - its decisions, and how many are sealed and how many are waiting, from `GET /api/v1/loops/{loop}/results`.
   
   After that come the loop's outcomes (learned, late, duplicate, invalid) and its failed decisions. The report ends with the learning lag from `GET /api/v1/runtime/status`, and how long selects took inside qbrix over the last 5 minutes from `GET /api/v1/runtime/latency`.
4. **Teardown.** It retires the loops. A launched loop can't be deleted, so each run leaves its loops behind, retired.

The default run is 3 minutes with a 60-second window, which is long enough to see learning. A conversion seals at its first outcome, but a decision that never converts seals only when its window closes. Motor also refreshes the parameters it decides with about once a minute. So allocation moves from roughly the second minute on: compare the last minute's share with the first.

## Usage

Start qbrix first, then run the load test from another terminal:

```bash
make dev
make loadtest        # headless, 3 minutes, 10 users, 1 loop
make loadtest-web    # the Locust web UI at http://localhost:8089
```

Or call the CLI from `bin/`:

```bash
cd bin
uv run python -m loadtest.cli -n 3 --options 4 -u 30 -r 5 -t 5m
uv run python -m loadtest.cli --engine leibniz --properties 3 -t 5m
uv run python -m loadtest.cli -n 3 --web
```

| Option | Short | Default | Description |
|---|---|---|---|
| `--loops` | `-n` | `1` | Loops to launch |
| `--options` | | `3` | Options per loop |
| `--engine` | | `spinoza` | The engine each loop runs, checked against `GET /api/v1/engines` |
| `--window` | | `60` | The metric's window, in seconds. Over 120, half of the `track` calls send only the unit. |
| `--track-share` | | `0.3` | Share of conversions sent with `track` instead of `outcome` |
| `--properties` | | `3` | Random properties sent with each select, 0 to 5. An engine that learns from context, such as Leibniz, declares them as its context. |
| `--users` | `-u` | `10` | Concurrent users |
| `--spawn-rate` | `-r` | `1` | Users spawned per second |
| `--run-time` | `-t` | | Run time, such as `3m`. Required headless. |
| `--web` | | | Start the web UI |
| `--host`, `--port`, `--scheme` | `-h`, `-p` | `localhost`, `8080`, `http` | The proxy |
| `--web-host`, `--web-port` | | `localhost`, `8089` | The web UI |

## Signing in

`make dev` runs the proxy in dev mode (`PROXY_RUNENV=dev`). Dev mode lets every request through, so neither a token nor a key is needed.

On any other install, setup and traffic sign in differently:

- **`LOADTEST_TOKEN`** is a member's access token. Creating a metric and creating, launching and retiring loops need a person, not a key. The report needs one too. Get a token from `POST /api/auth/login`. It lasts 30 minutes, so keep a run shorter than that.
- **`LOADTEST_API_KEY`** is a workspace key (`optiq_...`) that `select`, `outcome` and `track` use. A key is refused everywhere else.

If either is missing, the run stops before it starts, naming the variable.

```bash
LOADTEST_TOKEN=eyJ... LOADTEST_API_KEY=optiq_... \
  uv run python -m loadtest.cli -h qbrix.example.com -p 443 --scheme https -t 5m
```

## The rate limit

`select`, `outcome` and `track` take at most 6000 requests a minute per key, about 100 a second. Past that they answer `429 RATE_LIMITED`. Dev mode has no limit. To push harder, pass several keys separated by commas. Users take them in turn:

```bash
LOADTEST_API_KEY=optiq_a...,optiq_b...,optiq_c... make loadtest
```

## Settings

Every setting is also an environment variable with the `LOADTEST_` prefix. The CLI's options set the ones they share.

| Variable | Default | Description |
|---|---|---|
| `LOADTEST_TOKEN` | | A member's access token, for setup and the report |
| `LOADTEST_API_KEY` | | One workspace key or several, comma-separated, for traffic |
| `LOADTEST_CONVERSION_MIN`, `LOADTEST_CONVERSION_MAX` | `0.05`, `0.30` | The range the hidden conversion probabilities span |
| `LOADTEST_CONVERT_DELAY_MIN_MS`, `LOADTEST_CONVERT_DELAY_MAX_MS` | `100`, `2000` | How long after its decision a conversion is sent |

Locust reads its own settings from `LOCUST_` variables too. For numbers to compare, write its CSVs and count only the steady state, after every user has spawned:

```bash
LOCUST_CSV=run LOCUST_RESET_STATS=true make loadtest
```

## What your app sees

The Locust run measures the server. `loadtest.budget` measures what an app sees. It calls `select` through the Python SDK with a timeout, the way an app on its request path would. It sends requests at a fixed rate, so a slow answer doesn't slow down the next request. For each rate, it counts how many answers came from qbrix in time and how many came from the SDK's fallback option. The SDK isn't a workspace dependency, so add it to the run:

```bash
cd bin
LOADTEST_TOKEN=eyJ... LOADTEST_API_KEY=optiq_a...,optiq_b... \
  uv run --with "qbrix[http]" python -m loadtest.budget -p 8000 --rates 100,200,400,800
```

| Option | Default | Description |
|---|---|---|
| `--rates` | `100,200,300,400,500` | Select rates to run, per second |
| `--duration`, `-t` | `60` | Seconds measured per rate, after `--warmup` (default `5`) |
| `--budget` | `250` | The SDK's select timeout, in milliseconds |
| `--loops`, `-n`, `--options` | `3`, `3` | Loops to launch, and options per loop |
| `--conversion` | `0.15` | Share of answered decisions that send a `track` |
| `--workers`, `-w` | `4` | Generator processes. Each one gets an equal share of the rate and of the keys. |

A key takes about 100 selects a second, and a `429` counts as a fallback. So the run refuses to start unless there's one key for every 80 selects a second at the highest rate.

## Reports

Measured runs are in [`report/`](report/). [2026-12-30](report/2026-12-30.md) ran on Kubernetes with the load generator on its own machine, and it says which of its figures you can quote. [2026-12-18](report/2026-12-18.md) ran on a laptop, for comparing runs and finding limits, so don't publish its figures. To get the raw numbers, run the load test yourself.
