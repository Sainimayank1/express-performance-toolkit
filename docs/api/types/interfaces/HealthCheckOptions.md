[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [types](../README.md) / HealthCheckOptions

# Interface: HealthCheckOptions

Defined in: [types.ts:129](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L129)

## Properties

### checks?

> `optional` **checks?**: `Record`\<`string`, [`HealthCheck`](../type-aliases/HealthCheck.md)\>

Defined in: [types.ts:145](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L145)

Readiness checks run on every health request, e.g.
`{ db: () => pool.query("SELECT 1") }`. A check fails if it throws,
rejects, resolves `false` or exceeds `timeoutMs`; any failure makes the
endpoint answer `503`. Only "ok"/"failed" is returned per check, since the
endpoint is public; the error is logged when a check starts failing.

***

### enabled?

> `optional` **enabled?**: `boolean`

Defined in: [types.ts:131](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L131)

Enable health check endpoint (default: true)

***

### path?

> `optional` **path?**: `string`

Defined in: [types.ts:137](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L137)

Absolute URL path for the health endpoint (default: '/health').
Independent of the dashboard path — directly reachable by load balancers
and Kubernetes liveness/readiness probes without authentication.

***

### timeoutMs?

> `optional` **timeoutMs?**: `number`

Defined in: [types.ts:147](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L147)

Per-check timeout in milliseconds (default: 1000)
