# Changelog

All notable changes to this project will be documented in this file.

## [4.0.0] — 2026-12-21

### ⚠️ Breaking Changes

- **No built-in dashboard credentials.** The `admin` / `ept-toolkit` default is gone. If `dashboard.auth` is not set, the dashboard and its API respond `403` with setup instructions, and a warning is logged at startup. Set `dashboard.auth = { username, password }`, or pass `auth: null` to disable authentication explicitly (a warning is logged).
- **Request body capture is opt-in.** Bodies are no longer stored unless `logging.captureBody: true`. When enabled, values of sensitive keys (password, token, secret, api key, cookie, session, card...) are replaced with `[REDACTED]`, and bodies over 4 KB are replaced by a size note.
- **Session cookie is `SameSite=Strict`** (was `Lax`), and is marked `Secure` on HTTPS requests.
- **An options object turns its feature on.** `cache: { ttl: 30000 }` now enables the cache; before, the object was silently ignored unless it also said `enabled: true` (same for `rateLimit` and `queryHelper`). Use `enabled: false` to keep a configured feature off.
- **Health checks run first.** `/health` is answered before rate limiting, logging and caching, so probes are never throttled, never served from cache, and no longer appear in request metrics.
- **Route keys include the router's mount path.** Routes on `app.use("/users", router)` are tracked as `GET /users/:id` instead of `GET /:id`. Query strings are no longer part of route keys, and unmatched `404`s share one `[unmatched]` entry. Dashboards or alerts keyed on old route names need updating.
- **Responses are no longer cached when unsafe to share:** requests with an `Authorization` header, and responses that set cookies or send `Cache-Control: private`, `no-store` or `no-cache`.
- **License: GPL-3.0-only.** `package.json` previously declared MIT while the `LICENSE` file was GPL-3.0; both now say GPL-3.0. Software you distribute that includes this package must comply with the GPL.
- **Node.js 20 or newer** is required (`engines`). Node 18 is end-of-life and is not tested.
- **`exclude` patterns match whole path segments everywhere.** `"/api"` matches `/api` and `/api/...` but no longer `/apiv2` in the rate limiter, and the logger no longer skips app routes that merely contain `/ept` or `/api/metrics`.

### ⬆️ Migrating from 3.x

1. **Set dashboard credentials.** Without them the dashboard answers `403`.
   ```ts
   dashboard: { auth: { username: process.env.EPT_USER, password: process.env.EPT_PASSWORD } }
   ```
   Use `auth: null` only on a private network, or `dashboard: false` to remove the dashboard.
2. **Request bodies.** If you used bodies in logs or the dashboard, add `logging: { captureBody: true }`. Sensitive keys are masked.
3. **Option objects.** Search your config for `cache: {`, `rateLimit: {` and `queryHelper: {` without `enabled: true`. These features were off before and are now on. Add `enabled: false` where you want them to stay off.
4. **Route names.** Dashboards, alerts or scripts that read `routes` keys need the new names: mount path included (`GET /users/:id`), no query string, unmatched `404`s under `[unmatched]`.
5. **Behind a proxy.** Set `app.set("trust proxy", <number of proxies>)` so rate limiting and the sign-in lockout see real client IPs.
6. **Prometheus scrapers.** If the exporter is enabled, set `dashboard.exporter.token` and configure scrapers with `Authorization: Bearer <token>`.
7. **Shutdown and tests.** Call `await toolkit.close()` so timers and Redis connections don't keep the process alive.
8. **Node.js 20+** is required.

### 🔒 Security

- Login compares credentials in constant time and locks an IP out for 15 minutes after 5 failed attempts (`429` with `Retry-After`).
- New `dashboard.exporter.token`: Prometheus scrapers authenticate with `Authorization: Bearer <token>`. A startup warning is logged when the metrics endpoint is public.
- The live log stream (`/api/logs/stream`) closes when the session is logged out or expires.
- Sensitive query-string values are masked in logged paths (`?token=REDACTED`).
- Incoming request IDs are reused only if they are a plain token of up to 128 characters; otherwise a new `req_<uuid>` ID is generated.
- Alert webhook failures log only the URL origin, never the secret path.

### 🐛 Fixes

- An `alerts` config without valid `rules` (or `alerts: true`) no longer crashes the process from inside the alert timer; invalid rules and empty webhook entries (e.g. an unset env var) are skipped with a warning.
- A log file that cannot be written (permissions, full disk, path is a directory) no longer crashes the app; file logging stops with one error message.
- `tracing.headerName` now matches incoming headers case-insensitively.
- The session cookie parser no longer accepts cookies whose name merely ends in `ept-auth`.
- A disabled dashboard no longer creates a session store.
- Slow requests were counted twice.
- `cacheSize` in metrics was always `0`; it now reports the in-memory cache's entry count.
- Metrics reset now also clears `totalBytesSent`.
- Event loop lag read about 10 ms on an idle process (the sampling resolution) and never recovered from old spikes; it is now the average over the last second.
- Rate-limited requests no longer create empty routes, and the block-rate insight no longer shows `Infinity%`.
- `queryCount` was `NaN` when the query helper ran with logging disabled.
- Cache hits are now compressed, and the dashboard's UI and API responses are compressed when compression is enabled.
- Cached text and HTML responses were replayed as `application/json`.
- Error messages in logs are no longer binary noise when the error response was compressed; captured error bodies are capped at 4 KB.
- Prometheus output now groups each metric family's samples under its own `HELP`/`TYPE` lines and escapes label values, so strict parsers accept it.
- Generic alert webhooks sent `"undefined"` as the message for rules without one.
- The log download endpoint picked a date-stamped file when rotation was not enabled.
- Unknown dashboard API paths return a JSON `404`; a missing UI build returns a `503` with instructions instead of a `500`.
- Cache hits and rate-limited requests skip routing, so they were tracked under raw paths (`GET /users/7`) next to their route (`GET /users/:id`). They are now filed under the pattern the path last matched.
- Redis: ioredis is loaded only when Redis is configured; the client keeps reconnecting instead of giving up after 3 tries, commands fail fast while it is down (cache misses, rate limiting fails open), the rate-limit counter and its expiry are set atomically, and cache clearing uses `SCAN` instead of `KEYS`. Connection errors are logged once per outage.

### ✨ Added

- `toolkit.close()` stops background timers and closes Redis connections and the log file, for clean shutdowns and test teardown.
- `health.checks`: named readiness checks (e.g. `{ db: () => pool.query("SELECT 1") }`) with a per-check `timeoutMs` (default 1000). Any failure answers `503` with `status: "error"`; the body lists only `ok`/`failed` per check, and the error is logged when a check starts failing.
- New metrics (all optional on the `Metrics` type, always filled by the store): `totalErrors` and `errorRate` (status ≥ 400), `responseTimePercentiles` (p50/p95/p99 over the recent log buffer), cumulative `compression` totals with bytes saved, a `features` map of which features are on, and per-route `errorCount`.
- New metrics fields: `settings` (the effective settings of enabled features, never secrets), `lastHealthCheck` (result of the latest `/health` request), and `startTime` (when the metrics window began). Log entries carry a unique `id`.
- `POST <dashboard>/api/cache/clear` (signed-in only) clears the response cache. `createDashboardRouter` takes an optional third argument, `{ cache }`, to enable it.
- **Redesigned dashboard.** Overview, Routes, Logs, Traffic, Resources and Insights pages with linkable URLs; search, sort and paging on every list; charts for requests, errors, latency, CPU, heap and event loop lag; light and dark themes; a confirm step for reset and cache clearing; keyboard-accessible dialogs; a mobile menu. Cards for features that are off say so instead of showing zeros.
- Dashboard fixes: an expired session now returns to sign-in (it showed "Connection Lost" forever), one failed poll shows a banner instead of replacing the page, Pause really pauses the live log, requests in the same millisecond are no longer merged, rows from before a reset are dropped, CSV exports escape quotes and neutralise spreadsheet formulas, and times are shown in local time.
- `cpuUsage.user` / `cpuUsage.system` now report this process's CPU over the last second (% of one core); they were always `0`. `cpuUsage.percent` is unchanged (whole machine).
- `compression` is now `^1.8.2`, so Brotli support is guaranteed rather than depending on which 1.7.x was installed.

### 🧪 Tests & CI

- CI runs the test suite on Node 20 and 22 against both Express 4 and Express 5, before the UI is built, so tests never depend on a UI build.
- A separate CI job runs ESLint for the library and the dashboard, a Prettier check, the full build (including the dashboard's TypeScript check) and `npm pack --dry-run`.
- Regression tests for request-ID validation, serving the dashboard with and without a UI build, and the dashboard's log merging, CSV export and sign-out-on-401 logic.

### 📚 Docs

- README: rewritten Quick Start and Configuration (every option and default), plus new Dashboard, Security (proxies, what is recorded, caching personalised pages, metrics export) and Upgrading sections.
- API reference in `docs/api` regenerated for 4.0; source links point to `main` and Node's inherited `EventEmitter` members are no longer listed.

---

## [3.1.0] — 2026-06-05

### ✨ New Features

- **Live Log Trailing (SSE)** — Implemented real-time request log streaming using Server-Sent Events (SSE) at `/api/logs/stream`. Added a live "Streaming" / "Paused" control toggle with pulsing status indicators in the dashboard UI.
- **Request Body & Error Logging** — Captured and persisted request body payloads (`req.body`) and routing pipeline errors (exceptions and error response bodies) inside `LogEntry` records.
- **Interactive Log Details Modal** — Added an interactive detail modal view to inspect request properties, formatted JSON body contents, and stack trace elements, with a built-in copy log JSON feature.
- **Log File Downloads** — Exposed a secure `/api/logs/download` endpoint with date-rotated log file path resolution, allowing users to download active server-side log files directly from the dashboard.

### 🔧 Improvements

- **Graceful Disabled Logging States** — Implemented helpful UI warning banners and disabled actions in the dashboard if logging or file logging is not configured/enabled.

---

## [3.0.0] — 2025-03-31

### ✨ New Features

- **Internalized Dashboard Routing** — The dashboard is now automatically mounted inside the toolkit middleware. Users no longer need to manually mount `toolkit.dashboardRouter`. A single `app.use(toolkit.middleware)` handles everything.
- **Request Tracing**: Inject unique correlation IDs into headers and logs for distributed tracing.
- **Top-Level Health Check Endpoint**: Extracted from the dashboard. Lightweight `/health` for monitoring and liveness/readiness probes. Independent of dashboard authentication.
- **Dashboard Theme Toggle**: Seamlessly switch between Premium Dark and Clean Light modes via the new Sun/Moon toggle.
- **Restored `store` and `cache` on `ToolkitInstance`** — The public API now exposes `toolkit.store` (for direct metrics access) and `toolkit.cache` (for manual cache control like `toolkit.cache.clear()`).
- **Redis-Backed Rate Limiting** — The rate limiter now supports optional Redis persistence (via the `redis` config option), allowing rate limit state to survive process restarts and be shared across cluster nodes. Fault tolerant: gracefully falls back to in-memory if Redis is unavailable.
- **Prometheus Metrics Export** — Expose application and system metrics in Prometheus exposition format at `/ept/metrics` (configurable). This enables integration with Grafana, Datadog, and more.
- **Metrics History**: Stores periodic snapshots (default every 30s) in a circular buffer to enable time-series charts on the dashboard.
- **Smart Webhook / Alert Notifications** — Edge-triggered HTTP alerts when metric thresholds are breached (response time, memory, CPU, etc.). Fires exactly once per breach to prevent alert fatigue, and resets after recovery. Supports any HTTP endpoint via a unified `webhooks` array. Each entry can be a plain URL (generic JSON POST) or a `WebhookConfig` object with a `format` of `'slack'` (Block Kit), `'discord'` (Embed), or `'generic'`. Includes custom `onAlert` callback and `>=`/`<=`/`<`/`>` comparators.

### ⚡ Performance

- **O(1) Circular Buffers** — Replaced `Array.push()`/`Array.shift()` ring buffers in `MetricsStore` with index-based circular buffers for `logs`, `blockedEvents`, and `compressedEvents`. This eliminates O(n) array copies on every request at high throughput.

### 🔧 Improvements

- **`DashboardOptions.auth` accepts `null`** — You can now pass `auth: null` to explicitly disable dashboard authentication without TypeScript errors. Previously required `@ts-expect-error` workarounds.
- **Session Store isolation** — Moved `sessionStore` from module-level singleton into `createDashboardRouter()`. Each toolkit instance now gets its own isolated session store, preventing session leaks between instances.
- **Linting & Formatting** — Resolved all ESLint and Prettier violations across `src/` and `tests/`.

### 🔨 Breaking Changes

- **`ToolkitInstance` interface changed** — `dashboardRouter` is no longer exposed. Use the `dashboard.path` config option (default: `/ept`) to control where the dashboard is served. Migration:

```diff
- app.use(toolkit.middleware);
- app.use("/ept", toolkit.dashboardRouter);
+ app.use(toolkit.middleware); // Dashboard auto-mounted at /ept
```

---

## [2.3.2] — 2025-03-25

- Patch release with internalized routing and linting fixes.

## [2.3.1] — Previous

- Initial stable release with caching, compression, rate limiting, logging, N+1 detection, and dashboard.
