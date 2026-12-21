[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [index](../README.md) / createCompressionMiddleware

# Function: createCompressionMiddleware()

> **createCompressionMiddleware**(`options?`, `store?`, `_dashboardPath?`): (`req`, `res`, `next`) => `void`

Defined in: [tools/compression.ts:24](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/tools/compression.ts#L24)

Create compression middleware with sensible defaults.

## Parameters

### options?

[`CompressionOptions`](../../types/interfaces/CompressionOptions.md) = `{}`

### store?

[`MetricsStore`](../classes/MetricsStore.md)

### \_dashboardPath?

`string`

## Returns

(`req`, `res`, `next`) => `void`
