[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [types](../README.md) / MetricsExporterOptions

# Interface: MetricsExporterOptions

Defined in: [types.ts:115](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L115)

## Properties

### enabled?

> `optional` **enabled?**: `boolean`

Defined in: [types.ts:117](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L117)

Enable metrics export (default: false)

***

### path?

> `optional` **path?**: `string`

Defined in: [types.ts:119](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L119)

Path relative to dashboard path (default: '/metrics')

***

### requireAuth?

> `optional` **requireAuth?**: `boolean`

Defined in: [types.ts:121](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L121)

Require dashboard auth to access metrics endpoint (default: false)

***

### token?

> `optional` **token?**: `string`

Defined in: [types.ts:126](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L126)

Bearer token for scrapers. When set, requests must send
`Authorization: Bearer <token>` (a logged-in dashboard session also works).
