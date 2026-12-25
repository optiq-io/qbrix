# qbrix Helm chart

Runs qbrix on Kubernetes: the proxy (API gateway), motor (selection), cortex (learning), trace (the analytics writer) and the console, with in-cluster Postgres, Redis and ClickHouse by default.

For a single machine, the Docker Compose quickstart at the repository root is simpler.

## Install

Requirements: Kubernetes 1.25+, Helm 3.10+, an ingress controller (the examples use ingress-nginx) and a default StorageClass for the in-cluster databases.

```bash
curl -fsSL -o values.yaml https://raw.githubusercontent.com/optiq-io/qbrix/main/helm/qbrix/examples/values-selfhost.yaml
# edit the host (qbrix.example.com) in values.yaml, and provide its certificate
# in the qbrix-tls secret or through cert-manager, then
helm install qbrix oci://ghcr.io/optiq-io/charts/qbrix -f values.yaml
```

Any release name works. The chart names the in-cluster Postgres, Redis and ClickHouse services after the release (`<release>-postgres`, …), and the qbrix services find them there unless `global.*.host` points elsewhere.

Open the host in a browser and register. The first account creates the workspace and becomes its admin. After that, public registration closes and teammates join by invite from the console (`proxy.config.signupMode: first-user`).

From a checkout, `helm install qbrix ./helm/qbrix -f helm/qbrix/examples/values-selfhost.yaml` installs the same chart.

## Routing

The console calls the API on its own origin, under `/api`, so **both ingresses must serve the same host**:

| Path | Service |
|---|---|
| `/api` | proxy, port 8080 (`proxy.ingress`) |
| `/oauth`, `/.well-known/oauth-authorization-server` | proxy, port 8080 (`proxy.ingress`) |
| `/mcp`, `/.well-known/oauth-protected-resource` | proxy, port 8080 (`proxy.ingress`) |
| `/` | console, port 3000 (`console.ingress`) |

Agents sign in to `proxy.config.consoleUrl`, and every link qbrix sends uses it. When that is unset it is the proxy ingress host, over `https` when `proxy.ingress.tls` is set. Agents can't sign in over plain `http` anywhere but `localhost`, so the self-host example sets `tls` on both ingresses.

## Secrets

With nothing configured, the chart generates the Postgres, Redis and ClickHouse passwords, the JWT signing key, the selection-token secret and the secret box key on first install, and keeps them across upgrades. All of them also survive `helm uninstall`, because the volumes do, and a reinstall needs the same keys to read what is in them. Never rotate the secret box key: qbrix can't read what it sealed or encrypted with the old one.

The chart reads generated values back from the cluster, which render-only tools cannot do: `helm template`, Argo CD and Flux would get fresh values on every render. For those, or to manage secrets yourself, create them and name them:

| Value | Keys |
|---|---|
| `global.postgres.existingSecret` | `username`, `password` |
| `global.redis.existingSecret` | `password` |
| `global.clickhouse.existingSecret` | `password` |
| `proxy.config.jwt.existingSecret` | `jwt-secret` |
| `proxy.config.token.existingSecret` | `token-secret` |
| `proxy.config.secretBox.existingSecret` | `secret-box-key` |
| `proxy.config.smtp.existingSecret` | `smtp-password` |

## Network access

The in-cluster Postgres, Redis and ClickHouse accept connections only from this release's own pods (`networkPolicy.enabled`, on by default). Turn it off to let something else in, such as a backup job or a metrics scraper. A CNI without network policy support ignores it, and the passwords are then all that protects the stores.

## External databases

For anything beyond a single-node install, point the chart at managed Postgres, Redis and ClickHouse. `examples/values-external-services.yaml` shows how; layer it on top of the self-host values. With in-cluster Postgres disabled, a Postgres secret (or password) is required, and the chart fails to render without one.

What each store has to be:

- **Postgres**: any Postgres you can reach directly, such as RDS, Aurora, Neon, Supabase or Cloud SQL. Use the instance's direct endpoint, not a transaction-mode pooler (PgBouncer in transaction mode, a pooled Neon or Supabase endpoint): qbrix uses prepared statements, which those break. The user must be able to create tables in the database, which on Postgres 15 and later means owning it or holding `CREATE` on the `public` schema.
- **Redis**: one endpoint, not Redis Cluster. qbrix runs transactions across keys that a cluster spreads over different shards, so it doesn't support cluster-mode ElastiCache; use cluster mode disabled. An ACL user needs `+@all ~* &*`: streams, transactions and pub/sub, on all keys and channels (Redis 7 gives a new user no channel access unless granted).
- **ClickHouse**: reached over HTTP or HTTPS. qbrix creates its database only when it doesn't exist, so a user without `CREATE DATABASE` works once you create the database and grant `SELECT, INSERT, ALTER, CREATE TABLE, DROP TABLE` on it.

TLS and credentials are values under `global`, rendered into every service that uses the store and into the migration Job:

| Parameter | Description | Default |
|---|---|---|
| `global.postgres.sslmode` | `disable`, `allow`, `prefer`, `require`, `verify-ca` or `verify-full`. Empty is `prefer`, which encrypts when offered and checks nothing; use `verify-full` for a managed database | `""` |
| `global.redis.username` | ACL user; empty authenticates with the password alone | `""` |
| `global.redis.ssl` | Connect over TLS | `false` |
| `global.redis.sslVerify` | `false` encrypts without checking the certificate or its host name | `true` |
| `global.clickhouse.secure` | Connect over HTTPS; ClickHouse Cloud serves it on `8443` | `false` |
| `global.clickhouse.verify` | `false` encrypts without checking the certificate | `true` |
| `global.<store>.sslCa.existingSecret` / `existingConfigMap` / `key` | A CA bundle for a certificate that public roots don't cover (the RDS bundle, a private CA): a secret or configmap holding it under `key`. The chart mounts it into every service that talks to the store | `""` / `""` / `ca.crt` |

Without a CA, qbrix verifies against the system's trusted roots, which cover Neon, Supabase, ClickHouse Cloud and the public Redis providers. qbrix reads passwords as you type them; characters such as `@` and `/` need no escaping.

Redis is not a cache here: it holds what every loop has learned, and nothing else has a copy. Your own Redis must run `maxmemory-policy noeviction` with `appendonly yes` and `appendfsync everysec`, the settings the in-cluster one uses, and needs at least 1 GB of `maxmemory`, which the event streams are sized to fit. An eviction policy silently resets learning and takes loops offline. When Redis is full, writes fail loudly instead, learning pauses, and selection keeps working.

## Email

Without an email provider, qbrix verifies new accounts automatically and sends nothing: admins make invite and reset links in the console, and an only admin who forgot their password runs `kubectl exec deploy/<release>-proxy -- python -m proxysvc.cli reset-link you@example.com`. To send mail, set `proxy.config.emailProvider: smtp`, `proxy.config.emailFrom` and `proxy.config.smtp.*`, with the SMTP password in `proxy.config.smtp.existingSecret`.

## Values

| Parameter | Description | Default |
|---|---|---|
| `global.imageRegistry` | Registry prefix; images are `<registry>/qbrix/<service>` | `ghcr.io/optiq-io` |
| `global.imageTag` | Image tag for every service (per service: `<svc>.image.tag`) | chart `appVersion` |
| `global.postgres.host` / `port` / `database` | Postgres connection; an empty host is the in-cluster service | `<release>-postgres` / `5432` / `qbrix` |
| `global.redis.host` / `port` | Redis connection; an empty host is the in-cluster service | `<release>-redis` / `6379` |
| `global.clickhouse.host` / `port` / `database` | ClickHouse connection, the ledger that loops learn from and qbrix reads results from; an empty host is the in-cluster service | `<release>-clickhouse` / `8123` / `qbrix` |
| `global.logging.format` / `level` | `json` or `text` / log level | `json` / `WARNING` |
| `infrastructure.postgres.enabled` | In-cluster Postgres | `true` |
| `infrastructure.redis.enabled` | In-cluster Redis | `true` |
| `infrastructure.redis.maxmemory` | Redis memory ceiling; it never evicts, so keep it at 1gb or more and the memory limit above it | `1gb` |
| `infrastructure.clickhouse.enabled` | In-cluster ClickHouse | `true` |
| `trace.enabled` | Trace service, which writes the event streams to ClickHouse | `true` |
| `proxy.config.signupMode` | `first-user`, `invite-only` or `open` | `first-user` |
| `proxy.config.consoleUrl` | Public console URL for email links | the proxy ingress host |
| `proxy.config.corsOrigins` | Extra credentialed browser origins, comma separated | `""` |
| `proxy.config.trustedProxyHops` | Reverse proxies in front of the proxy that append to `X-Forwarded-For`; the login rate limit keys on the client address this many hops from the right | `1` |
| `proxy.config.trustCloudfrontHeader` | Key the login rate limit on `CloudFront-Viewer-Address`. Only for CloudFront origins whose request policy adds that header, since any other client can send it | `false` |
| `proxy.config.emailProvider` | `auto`, `smtp`, `resend` or `none` | `auto` |
| `<svc>.replicaCount`, `<svc>.autoscaling.*`, `<svc>.resources` | Sizing for proxy, motor, console, trace | see `charts/<svc>/values.yaml` |

`global.ee.enabled` and `ee.meter.enabled` switch on the cloud edition (plans, quotas, Stripe billing). A self-hosted install leaves them off.

## Scaling

| Service | Scaling | Why |
|---|---|---|
| proxy | horizontal | stateless gateway |
| motor | horizontal | stateless selection; the hot path |
| console | horizontal | stateless web app |
| trace | horizontal | append-only writes; replicas share one consumer group |
| cortex | **single instance** | it seals decisions and teaches each loop in order, and two would race on the same learning; scale it vertically |

## Database migrations

Alembic manages the schema, and a hook Job runs `python -m qbrixstore.migrate upgrade head` with the proxy image:

- **on upgrade**, before the new pods roll out; a failed migration fails the upgrade
- **on first install**, right after the release's resources exist, once Postgres accepts connections

Set `proxy.migrations.enabled: false` to migrate out of band.

## Upgrade and uninstall

```bash
helm upgrade qbrix oci://ghcr.io/optiq-io/charts/qbrix --version <version> -f values.yaml
helm uninstall qbrix
kubectl delete pvc -l app.kubernetes.io/instance=qbrix   # deletes the data
kubectl delete secret qbrix-postgres qbrix-redis qbrix-clickhouse qbrix-proxy-jwt qbrix-proxy-token qbrix-proxy-secret-box  # the kept, generated secrets
```

Upgrading an install that set no Redis or ClickHouse password turns both on: the chart generates them and rolls every pod that reads them, so expect a short interruption while old and new pods overlap. Argo CD and Flux users must name both secrets before upgrading (see [Secrets](#secrets)).
