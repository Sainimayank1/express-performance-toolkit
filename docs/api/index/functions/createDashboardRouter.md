[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [index](../README.md) / createDashboardRouter

# Function: createDashboardRouter()

> **createDashboardRouter**(`store`, `options?`, `controls?`): `Router`

Defined in: [auth/dashboardRouter.ts:35](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/auth/dashboardRouter.ts#L35)

Create the dashboard Express router.
Serves the HTML dashboard and JSON metrics API.

## Parameters

### store

[`MetricsStore`](../classes/MetricsStore.md)

### options?

[`DashboardOptions`](../../types/interfaces/DashboardOptions.md) = `{}`

### controls?

Toolkit parts the dashboard can act on (e.g. clearing the cache).

#### cache?

[`CacheMiddleware`](../../types/interfaces/CacheMiddleware.md) \| `null`

## Returns

`Router`
