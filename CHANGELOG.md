# Changelog

All notable changes to this project will be documented in this file.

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
