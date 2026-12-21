[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [types](../README.md) / CacheOptions

# Interface: CacheOptions

Defined in: [types.ts:25](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L25)

## Properties

### enabled?

> `optional` **enabled?**: `boolean`

Defined in: [types.ts:27](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L27)

Enable caching (default: true)

***

### exclude?

> `optional` **exclude?**: (`string` \| `RegExp`)[]

Defined in: [types.ts:33](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L33)

URL patterns to exclude from caching

***

### maxSize?

> `optional` **maxSize?**: `number`

Defined in: [types.ts:31](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L31)

Max entries in LRU cache (default: 100)

***

### methods?

> `optional` **methods?**: `string`[]

Defined in: [types.ts:35](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L35)

HTTP methods to cache (default: ['GET'])

***

### redis?

> `optional` **redis?**: [`RedisConfig`](RedisConfig.md) \| `null`

Defined in: [types.ts:37](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L37)

Redis config — requires ioredis as peer dep

***

### ttl?

> `optional` **ttl?**: `number`

Defined in: [types.ts:29](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L29)

Cache TTL in milliseconds (default: 60000)
