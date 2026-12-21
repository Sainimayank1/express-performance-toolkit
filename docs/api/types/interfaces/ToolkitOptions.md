[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [types](../README.md) / ToolkitOptions

# Interface: ToolkitOptions

Defined in: [types.ts:253](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L253)

## Properties

### alerts?

> `optional` **alerts?**: [`AlertOptions`](AlertOptions.md)

Defined in: [types.ts:269](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L269)

Webhook / alert notification configuration

***

### cache?

> `optional` **cache?**: `boolean` \| [`CacheOptions`](CacheOptions.md)

Defined in: [types.ts:255](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L255)

Cache configuration — pass `true` for defaults or an object to customize

***

### compression?

> `optional` **compression?**: `boolean` \| [`CompressionOptions`](CompressionOptions.md)

Defined in: [types.ts:257](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L257)

Compression configuration — pass `true` for defaults or an object

***

### dashboard?

> `optional` **dashboard?**: `boolean` \| [`DashboardOptions`](DashboardOptions.md)

Defined in: [types.ts:263](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L263)

Performance dashboard

***

### health?

> `optional` **health?**: `boolean` \| [`HealthCheckOptions`](HealthCheckOptions.md)

Defined in: [types.ts:275](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L275)

Health check endpoint — pass `true` for defaults or an object to customize.
Mounts at an absolute path (default: `/health`), independent of the dashboard.
Suitable for Kubernetes liveness/readiness probes and load balancer health checks.

***

### history?

> `optional` **history?**: `boolean` \| [`HistoryOptions`](HistoryOptions.md)

Defined in: [types.ts:282](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L282)

Metrics history configuration.
If enabled, stores periodic snapshots for time-series charts.

***

### logging?

> `optional` **logging?**: `boolean` \| [`LoggerOptions`](LoggerOptions.md)

Defined in: [types.ts:259](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L259)

Request logging and slow API detection — pass `true` for defaults or an object

***

### maxLogs?

> `optional` **maxLogs?**: `number`

Defined in: [types.ts:277](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L277)

Max log entries to keep in memory (default: 1000)

***

### queryHelper?

> `optional` **queryHelper?**: `boolean` \| [`QueryHelperOptions`](QueryHelperOptions.md)

Defined in: [types.ts:261](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L261)

Query optimization helper

***

### rateLimit?

> `optional` **rateLimit?**: `boolean` \| [`RateLimitOptions`](RateLimitOptions.md)

Defined in: [types.ts:265](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L265)

Rate limiting

***

### tracing?

> `optional` **tracing?**: `boolean` \| [`TracingOptions`](TracingOptions.md)

Defined in: [types.ts:267](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L267)

Distributed tracing (X-Request-Id correlation)
