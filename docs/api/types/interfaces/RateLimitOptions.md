[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [types](../README.md) / RateLimitOptions

# Interface: RateLimitOptions

Defined in: [types.ts:158](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L158)

## Properties

### enabled?

> `optional` **enabled?**: `boolean`

Defined in: [types.ts:160](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L160)

Enable rate limiting (default: false)

***

### exclude?

> `optional` **exclude?**: (`string` \| `RegExp`)[]

Defined in: [types.ts:170](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L170)

URL patterns to exclude from rate limiting

***

### max?

> `optional` **max?**: `number`

Defined in: [types.ts:164](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L164)

Maximum requests per window (default: 100)

***

### message?

> `optional` **message?**: `string` \| `object`

Defined in: [types.ts:168](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L168)

Response message string or object

***

### methods?

> `optional` **methods?**: `string`[]

Defined in: [types.ts:172](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L172)

HTTP methods to rate limit. If omitted, all except OPTIONS are limited.

***

### redis?

> `optional` **redis?**: [`RedisConfig`](RedisConfig.md) \| `null`

Defined in: [types.ts:174](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L174)

Redis config for distributed rate limiting

***

### statusCode?

> `optional` **statusCode?**: `number`

Defined in: [types.ts:166](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L166)

Response status code (default: 429)

***

### windowMs?

> `optional` **windowMs?**: `number`

Defined in: [types.ts:162](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L162)

Time window in milliseconds (default: 60000 — 1 minute)
