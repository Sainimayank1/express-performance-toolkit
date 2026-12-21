[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [types](../README.md) / Metrics

# Interface: Metrics

Defined in: [types.ts:367](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L367)

## Properties

### avgResponseSize

> **avgResponseSize**: `number`

Defined in: [types.ts:381](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L381)

***

### avgResponseTime

> **avgResponseTime**: `number`

Defined in: [types.ts:372](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L372)

***

### blockedEvents

> **blockedEvents**: [`BlockedEvent`](BlockedEvent.md)[]

Defined in: [types.ts:394](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L394)

***

### cacheHitRate

> **cacheHitRate**: `number`

Defined in: [types.ts:378](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L378)

***

### cacheHits

> **cacheHits**: `number`

Defined in: [types.ts:376](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L376)

***

### cacheMisses

> **cacheMisses**: `number`

Defined in: [types.ts:377](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L377)

***

### cacheSize

> **cacheSize**: `number`

Defined in: [types.ts:379](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L379)

***

### compressedEvents

> **compressedEvents**: [`CompressedEvent`](CompressedEvent.md)[]

Defined in: [types.ts:395](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L395)

***

### compression?

> `optional` **compression?**: `object`

Defined in: [types.ts:434](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L434)

Totals for responses the compression middleware compressed

#### bytesSaved

> **bytesSaved**: `number`

#### compressedBytes

> **compressedBytes**: `number`

#### originalBytes

> **originalBytes**: `number`

#### ratio

> **ratio**: `number`

Percentage of bytes saved overall

#### responses

> **responses**: `number`

***

### cpuUsage

> **cpuUsage**: `object`

Defined in: [types.ts:408](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L408)

#### percent

> **percent**: `number`

Whole-machine CPU busy %, over the last second

#### system

> **system**: `number`

This process's system CPU over the last second, as % of one core

#### user

> **user**: `number`

This process's user CPU over the last second, as % of one core

***

### errorRate?

> `optional` **errorRate?**: `number`

Defined in: [types.ts:424](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L424)

totalErrors as a percentage of totalRequests (one decimal)

***

### eventLoopLag

> **eventLoopLag**: `number`

Defined in: [types.ts:383](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L383)

***

### features?

> `optional` **features?**: [`FeatureFlags`](FeatureFlags.md)

Defined in: [types.ts:443](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L443)

Which toolkit features are switched on

***

### highQueryRequests

> **highQueryRequests**: `number`

Defined in: [types.ts:374](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L374)

***

### history

> **history**: [`HistoryPoint`](HistoryPoint.md)[]

Defined in: [types.ts:396](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L396)

***

### insights

> **insights**: [`Insight`](Insight.md)[]

Defined in: [types.ts:382](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L382)

***

### lastHealthCheck?

> `optional` **lastHealthCheck?**: [`HealthCheckResult`](HealthCheckResult.md)

Defined in: [types.ts:447](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L447)

Result of the most recent request to the health endpoint

***

### loggingInfo?

> `optional` **loggingInfo?**: `object`

Defined in: [types.ts:416](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L416)

#### enabled

> **enabled**: `boolean`

#### fileEnabled

> **fileEnabled**: `boolean`

#### fileName?

> `optional` **fileName?**: `string`

***

### memoryUsage

> **memoryUsage**: `object`

Defined in: [types.ts:384](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L384)

#### external

> **external**: `number`

#### heapLimit

> **heapLimit**: `number`

#### heapTotal

> **heapTotal**: `number`

#### heapUsed

> **heapUsed**: `number`

#### rss

> **rss**: `number`

***

### rateLimitHits

> **rateLimitHits**: `number`

Defined in: [types.ts:375](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L375)

***

### recentLogs

> **recentLogs**: [`LogEntry`](LogEntry.md)[]

Defined in: [types.ts:393](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L393)

***

### responseTimePercentiles?

> `optional` **responseTimePercentiles?**: `object`

Defined in: [types.ts:426](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L426)

Response time percentiles (ms) over the recent log buffer

#### p50

> **p50**: `number`

#### p95

> **p95**: `number`

#### p99

> **p99**: `number`

#### sampleSize

> **sampleSize**: `number`

Number of logged requests the percentiles are based on

***

### routes

> **routes**: `Record`\<`string`, [`RouteStats`](RouteStats.md)\>

Defined in: [types.ts:392](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L392)

***

### settings?

> `optional` **settings?**: [`ToolkitSettings`](ToolkitSettings.md)

Defined in: [types.ts:445](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L445)

Effective settings of the enabled features (no secrets)

***

### slowRequests

> **slowRequests**: `number`

Defined in: [types.ts:373](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L373)

***

### startTime?

> `optional` **startTime?**: `number`

Defined in: [types.ts:370](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L370)

When the metrics window started (server clock, ms since epoch); moves on reset

***

### statusCodes

> **statusCodes**: `Record`\<`number`, `number`\>

Defined in: [types.ts:391](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L391)

***

### systemInfo

> **systemInfo**: `object`

Defined in: [types.ts:397](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L397)

#### arch

> **arch**: `string`

#### cpus

> **cpus**: `number`

#### freeMemory

> **freeMemory**: `number`

#### hostname

> **hostname**: `string`

#### nodeVersion

> **nodeVersion**: `string`

#### platform

> **platform**: `string`

#### processId

> **processId**: `number`

#### totalMemory

> **totalMemory**: `number`

#### uptimeFormatted

> **uptimeFormatted**: `string`

***

### totalBytesSent

> **totalBytesSent**: `number`

Defined in: [types.ts:380](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L380)

***

### totalErrors?

> `optional` **totalErrors?**: `number`

Defined in: [types.ts:422](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L422)

Responses with status >= 400 since start or last reset

***

### totalRequests

> **totalRequests**: `number`

Defined in: [types.ts:371](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L371)

***

### uptime

> **uptime**: `number`

Defined in: [types.ts:368](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L368)
