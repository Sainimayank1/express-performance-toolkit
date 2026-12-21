[![EPT Logo](assets/ept.png)](https://github.com/Sainimayank1/express-performance-toolkit)

**Fast, composable performance middleware for [Express](https://expressjs.com).**

## Table of contents

- [Installation](#installation)
- [Features](#features)
- [Docs \& Community](#docs--community)
- [Quick Start](#quick-start)
- [Configuration](#configuration)
- [Dashboard](#dashboard)
- [Security](#security)
- [Upgrading from 3.x](#upgrading-from-3x)
- [Philosophy](#philosophy)
- [Examples](#examples)
- [Contributing](#contributing)
  - [Security Issues](#security-issues)
  - [Running Tests](#running-tests)
- [License](#license)

[![NPM Version][npm-version-image]][npm-url]
[![NPM Downloads][npm-downloads-image]][npm-downloads-url]
[![Linux Build][github-actions-ci-image]][github-actions-ci-url]

```js
import express from "express";
import { performanceToolkit } from "express-performance-toolkit";

const app = express();
const toolkit = performanceToolkit({
  dashboard: { auth: { username: process.env.EPT_USER, password: process.env.EPT_PASSWORD } },
});

app.use(toolkit.middleware);

app.listen(3000, () => {
  console.log("Server is running on http://localhost:3000");
});
```

## Installation

Before installing, [download and install Node.js](https://nodejs.org/en/download/).
Node.js 20 or higher is required.

Installation is done using the
[`npm install` command](https://docs.npmjs.com/getting-started/installing-npm-packages-locally):

```bash
npm install express-performance-toolkit
```

## Features

- **Request Caching:** High-performance in-memory LRU cache with optional Redis backend for persistent scaling.
- **Response Compression:** Automatic Gzip/Deflate/Brotli compression to minimize bandwidth usage.
- **Rate Limiting:** Per-IP fixed-window limits, in memory or Redis, with blocked traffic shown on the dashboard.
- **Slow Request Detection:** Built-in observability with structured logging and performance alerts.
- **Webhook Alerting:** Smart edge-triggered notifications for Slack, Discord, and custom integrations to prevent alert fatigue.
- **Health Check:** A public JSON endpoint for liveness probes, with optional readiness checks (database, queue, ...) that answer `503` when they fail.
- **Request Tracing:** Automatic generation and propagation of `X-Request-Id` for distributed tracing.
- **N+1 Query Tracking:** Effortlessly detect inefficient database patterns with simple instrumentation.
- **Performance Dashboard:** A sleek, real-time UI to monitor your server's health, throughput, and anomalies.
- **Metrics Export:** Opt-in Prometheus endpoint (`/ept/metrics`), protected by a bearer token, for Grafana and other scrapers.
- **Metrics History:** Automatic time-series snapshots for visualizing throughput, latency, and resource trends over time.

## Docs & Community

- [Documentation](https://express-performance-toolkit.netlify.app/)
- [GitHub Repository](https://github.com/Sainimayank1/express-performance-toolkit)
- [NPM Package](https://www.npmjs.com/package/express-performance-toolkit)
- [Medium Article](https://medium.com/@mayanksaini4455/one-middleware-that-adds-caching-compression-monitoring-to-express-instantly-213b3786b258)

## Quick Start

```ts
import express from "express";
import { performanceToolkit } from "express-performance-toolkit";

const app = express();
app.set("trust proxy", 1); // only if you run behind one reverse proxy; see Security

const toolkit = performanceToolkit({
  cache: { ttl: 30_000 },
  rateLimit: { windowMs: 60_000, max: 100 },
  logging: { slowRequestThreshold: 500, file: "logs/ept.log", rotation: true },
  health: { checks: { db: () => pool.query("SELECT 1") } }, // pool: your database client
  dashboard: {
    // Required: there are no built-in credentials.
    auth: { username: process.env.EPT_USER, password: process.env.EPT_PASSWORD },
  },
});

app.use(toolkit.middleware);
app.listen(3000);

process.on("SIGTERM", () => toolkit.close());
```

Open the dashboard at `http://localhost:3000/ept` and sign in with those credentials.

## Configuration

Every feature takes `true` (defaults), `false` (off) or an options object. **Passing an object turns the feature on**; use `enabled: false` inside it to keep it off.

| Option | Default | What it does |
| :--- | :--- | :--- |
| `cache` | off | LRU response cache for `GET`, in memory or Redis. Adds `X-Cache: HIT` / `MISS`. |
| `compression` | on | gzip, deflate or Brotli for responses over the threshold. |
| `logging` | on | Request log, slow-request detection, optional log file. Feeds the dashboard. |
| `rateLimit` | off | Fixed-window limit per client IP, in memory or Redis. |
| `queryHelper` | off | `req.ept.trackQuery()` to count queries per request and flag N+1 patterns. |
| `tracing` | on | Sets and propagates `X-Request-Id`. |
| `health` | on | Public `/health` endpoint with optional readiness checks. |
| `dashboard` | on | Web dashboard and its API at `/ept`. Locked until `auth` is set. |
| `alerts` | off | Webhook alerts when a metric crosses a threshold. |
| `history` | on | A metrics snapshot every 30 s, kept for 30 minutes, for the charts. |
| `maxLogs` | `1000` | Requests kept in memory for the dashboard and percentiles. |

Requests pass through the features in this order: tracing → health → rate limit → logging → compression → cache → query helper. The dashboard path is excluded from caching, logging and rate limiting.

<details>
<summary><b>All options</b></summary>

**`cache`**: `ttl` (ms, default `60000`), `maxSize` (entries, default `100`), `methods` (default `["GET"]`), `exclude` (paths or RegExps), `redis` (ioredis options plus `prefix`). Only `2xx` responses are cached. Requests with an `Authorization` header, and responses that set cookies or send `Cache-Control: private`, `no-store` or `no-cache`, are never cached.

**`compression`**: `threshold` (bytes, default `1024`), `level` (1–9, default `6`). Send `x-no-compression` on a request to skip it.

**`logging`**: `slowRequestThreshold` (ms, default `1000`), `console` (default `true`), `file` (path), `rotation` (daily files, default `false`), `maxDays` (default `7`, with rotation), `exclude`, `formatter(entry)`, `captureBody` (default `false`, see Security).

**`rateLimit`**: `windowMs` (default `60000`), `max` (default `100`), `statusCode` (default `429`), `message`, `methods` (default: all but `OPTIONS`), `exclude`, `redis`. Responses carry `X-RateLimit-Limit`, `-Remaining`, `-Reset`, and `Retry-After` when blocked. If Redis is unreachable, requests are allowed (fail open).

**`queryHelper`**: `threshold` (queries per request before warning, default `10`).

**`tracing`**: `headerName` (default `x-request-id`, matched case-insensitively). An incoming ID is reused only if it is a plain token of up to 128 characters.

**`health`**: `path` (absolute, default `/health`), `checks` (named functions; a check fails if it throws, rejects, returns `false` or exceeds `timeoutMs`), `timeoutMs` (default `1000`). Any failed check answers `503`.

**`dashboard`**: `path` (default `/ept`), `auth` (`{ username, password }`, or `null` to disable sign-in), `exporter` (Prometheus): `enabled` (default `false`), `path` (default `/metrics`, under the dashboard path), `token` (bearer token for scrapers), `requireAuth` (accept a dashboard session).

**`alerts`**: `rules` (required: `{ metric, threshold, comparator?, message? }`, where `metric` is a dot path such as `avgResponseTime` or `cpuUsage.percent`), `webhooks` (URLs, or `{ url, format: "slack" | "discord" | "generic" }`), `onAlert(rule, value, metrics)`, `intervalMs` (default `15000`). Alerts fire once when a rule is breached and again only after it recovers.

**`history`**: `intervalMs` (default `30000`), `maxPoints` (default `60`).

</details>

### The toolkit instance

`performanceToolkit()` returns:

- **`middleware`**: mount it with `app.use()` before your routes.
- **`store`**: the `MetricsStore`; `store.getMetrics()` returns everything the dashboard shows.
- **`cache`**: the cache middleware (`cache.clear()`, `cache.delete(key)`), or `null`.
- **`alerter`**: the alert manager, or `null`.
- **`close()`**: stops timers and closes Redis connections and the log file. Call it on shutdown and in test teardown.

### Counting queries (N+1 detection)

```ts
const toolkit = performanceToolkit({ queryHelper: { threshold: 10 } });

app.get("/users", async (req, res) => {
  const users = await db.users.find();
  for (const user of users) {
    req.ept?.trackQuery("profile"); // one call per query (ept is set by the toolkit)
    await db.profiles.find({ userId: user.id });
  }
  res.json(users);
});
```

Routes that go over the threshold are flagged on the dashboard's Insights page.

## Dashboard

The dashboard at `/ept` has six pages: Overview, Routes, Logs (with a live stream), Traffic (cache, compression, rate limiting), Resources (CPU, memory, event loop, health checks) and Insights. Cards for features you haven't enabled say so instead of showing zeros.

Metrics live in memory in each process: they reset on restart, and with several instances each one has its own dashboard and numbers. Use the Prometheus exporter to aggregate across instances.

Its JSON API is under the same path and needs a signed-in session: `GET /api/metrics`, `POST /api/reset`, `POST /api/cache/clear`, `GET /api/logs/stream` (Server-Sent Events) and `GET /api/logs/download`.

## Security

**Dashboard access.** There are no default credentials. Without `dashboard.auth` the dashboard and its API answer `403` and a warning is logged. Read credentials from the environment or a secret store; don't commit them. `auth: null` turns sign-in off for everyone who can reach the path, so only use it on a private network. To turn the dashboard off entirely, pass `dashboard: false`.

**Sign-in.** Credentials are compared in constant time. After 5 failed attempts an IP is locked out for 15 minutes (`429` with `Retry-After`). Sessions last 24 hours, are kept in memory (so a restart signs everyone out), and use an `HttpOnly`, `SameSite=Strict` cookie that is `Secure` on HTTPS requests. Serve the dashboard over HTTPS.

**Behind a proxy.** Rate limiting and the sign-in lockout key on `req.ip`. Behind a load balancer or reverse proxy, set Express's [`trust proxy`](https://expressjs.com/en/guide/behind-proxies.html) to the number of proxies, or every client shares the proxy's IP and one client can block everyone. Don't enable it when there is no proxy: clients could then forge `X-Forwarded-For` to dodge limits. `trust proxy` is also what lets Express see HTTPS, which the cookie's `Secure` flag depends on.

**What gets recorded.** Logs keep method, path, status, timing, IP and user agent. Query-string values whose names look sensitive (`token`, `password`, `secret`, `api_key`, `session`, …) are replaced with `REDACTED`. Request bodies are only kept with `logging.captureBody: true`; values under sensitive keys are then masked and bodies over 4 KB are dropped. Error responses keep up to 4 KB of the response body as the error message, so avoid putting secrets in error bodies. Treat log files and the dashboard as sensitive data.

**Caching personalised pages.** The cache never stores requests with an `Authorization` header, or responses that set cookies or send `Cache-Control: private` / `no-store` / `no-cache`. A route that personalises its response by **cookie** must send `Cache-Control: private` or be listed in `cache.exclude`; otherwise one user's response can be served to another.

**Metrics export.** The Prometheus endpoint is off by default. When on, set `exporter.token` and have scrapers send `Authorization: Bearer <token>`. Without a token or `requireAuth`, it is public and a warning is logged.

**Health endpoint.** `/health` is public by design so probes can reach it. It returns status, uptime, heap use, event-loop lag and each check's name with `ok` or `failed`, never error details. If check names are sensitive, don't expose the path publicly.

**Alerts.** Webhook URLs often contain secrets. Only the URL's origin is ever logged.

## Upgrading from 3.x

Version 4.0 has breaking changes, mostly for safety. The short version:

1. Set `dashboard.auth`; the old `admin` / `ept-toolkit` login is gone.
2. Set `logging.captureBody: true` if you relied on request bodies in logs.
3. Review option objects you passed without `enabled: true`: they now turn the feature on.
4. Update anything keyed on route names: routes now include the router's mount path and no query string.

See the [CHANGELOG](CHANGELOG.md) for the full list.

## Philosophy

The Express Performance Toolkit (EPT) philosophy is to provide robust performance optimizations and observation tools that work with sensible defaults; the one thing you must set is dashboard credentials. It's designed to be lightweight, resilient (graceful fallbacks), and highly actionable for developers building modern Express APIs.

## Examples

To view the examples, clone the repository:

```bash
git clone https://github.com/Sainimayank1/express-performance-toolkit.git --depth 1
cd express-performance-toolkit
```

Then install dependencies and run the example server:

```bash
npm install
npm run example
```

## Contributing

The project welcomes all constructive contributions!

### Security Issues

Please don't report security vulnerabilities in public issues. Use GitHub's private vulnerability reporting ("Report a vulnerability" on the repository's Security tab).

### Running Tests

To run the test suite, first install the dependencies:

```bash
npm install
```

Then run the checks CI runs:

```bash
npm test          # Jest: library and dashboard logic (no UI build needed)
npm run lint      # ESLint for the library
npm run build     # library, then the dashboard UI (includes its type check)
```

CI also runs the tests against Express 5 and lints the dashboard (`npm run lint --prefix dashboard-ui`).

## License

[GPL-3.0](LICENSE)

[github-actions-ci-image]: https://img.shields.io/github/actions/workflow/status/Sainimayank1/express-performance-toolkit/ci.yml?branch=main&label=ci
[github-actions-ci-url]: https://github.com/Sainimayank1/express-performance-toolkit/actions/workflows/ci.yml
[npm-downloads-image]: https://img.shields.io/npm/dm/express-performance-toolkit
[npm-downloads-url]: https://npmcharts.com/compare/express-performance-toolkit?minimal=true
[npm-url]: https://npmjs.org/package/express-performance-toolkit
[npm-version-image]: https://img.shields.io/npm/v/express-performance-toolkit
