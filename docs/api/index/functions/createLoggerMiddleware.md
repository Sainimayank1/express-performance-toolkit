[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [index](../README.md) / createLoggerMiddleware

# Function: createLoggerMiddleware()

> **createLoggerMiddleware**(`options?`, `store`, `_dashboardPath?`): (`req`, `res`, `next`) => `void` & `object`

Defined in: [tools/logger.ts:181](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/tools/logger.ts#L181)

Create request logging & slow API detection middleware.

## Parameters

### options?

[`LoggerOptions`](../../types/interfaces/LoggerOptions.md) = `{}`

### store

[`MetricsStore`](../classes/MetricsStore.md)

### \_dashboardPath?

`string`

## Returns

(`req`, `res`, `next`) => `void` & `object`
