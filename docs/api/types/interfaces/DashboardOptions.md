[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [types](../README.md) / DashboardOptions

# Interface: DashboardOptions

Defined in: [types.ts:97](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L97)

## Properties

### auth?

> `optional` **auth?**: [`DashboardAuthOptions`](DashboardAuthOptions.md) \| `null`

Defined in: [types.ts:107](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L107)

Dashboard credentials. There are no built-in credentials: if this is omitted
the dashboard responds 403 until it is set. Pass `null` to explicitly disable
authentication (anyone who can reach the dashboard path can read it).

***

### enabled?

> `optional` **enabled?**: `boolean`

Defined in: [types.ts:99](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L99)

Enable dashboard (default: true)

***

### exporter?

> `optional` **exporter?**: [`MetricsExporterOptions`](MetricsExporterOptions.md)

Defined in: [types.ts:112](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L112)

Prometheus / OTEL metrics export configuration.
If enabled, metrics will be exposed at `${dashboardPath}/metrics`.

***

### path?

> `optional` **path?**: `string`

Defined in: [types.ts:101](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L101)

Dashboard mount path (default: '/ept')
