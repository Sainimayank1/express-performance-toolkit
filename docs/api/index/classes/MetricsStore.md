[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [index](../README.md) / MetricsStore

# Class: MetricsStore

Defined in: [store.ts:30](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L30)

In-memory metrics store — shared state between all middleware components.
Uses a ring buffer for request logs and counters for aggregate stats.

## Extends

- `EventEmitter`

## Constructors

### Constructor

> **new MetricsStore**(`options?`): `MetricsStore`

Defined in: [store.ts:100](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L100)

#### Parameters

##### options?

###### maxHistoryPoints?

`number`

###### maxLogs?

`number`

#### Returns

`MetricsStore`

#### Overrides

`EventEmitter.constructor`

## Properties

### features?

> `optional` **features?**: [`FeatureFlags`](../../types/interfaces/FeatureFlags.md)

Defined in: [store.ts:75](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L75)

Which features are on; set by performanceToolkit().

***

### loggingConfig?

> `optional` **loggingConfig?**: `any`

Defined in: [store.ts:31](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L31)

***

### settings?

> `optional` **settings?**: [`ToolkitSettings`](../../types/interfaces/ToolkitSettings.md)

Defined in: [store.ts:77](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L77)

Effective feature settings; set by performanceToolkit().

## Methods

### close()

> **close**(): `void`

Defined in: [store.ts:134](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L134)

Stop background sampling and drop stream listeners (used by toolkit.close()).

#### Returns

`void`

***

### getMetrics()

> **getMetrics**(): [`Metrics`](../../types/interfaces/Metrics.md)

Defined in: [store.ts:483](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L483)

Get all metrics data for the dashboard.

#### Returns

[`Metrics`](../../types/interfaces/Metrics.md)

***

### recordCacheHit()

> **recordCacheHit**(): `void`

Defined in: [store.ts:391](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L391)

#### Returns

`void`

***

### recordCacheMiss()

> **recordCacheMiss**(): `void`

Defined in: [store.ts:395](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L395)

#### Returns

`void`

***

### recordCompression()

> **recordCompression**(`path`, `method`, `originalSize`, `compressedSize`): `void`

Defined in: [store.ts:363](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L363)

#### Parameters

##### path

`string`

##### method

`string`

##### originalSize

`number`

##### compressedSize

`number`

#### Returns

`void`

***

### recordHealthCheck()

> **recordHealthCheck**(`result`): `void`

Defined in: [store.ts:403](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L403)

#### Parameters

##### result

[`HealthCheckResult`](../../types/interfaces/HealthCheckResult.md)

#### Returns

`void`

***

### recordLog()

> **recordLog**(`log`): `void`

Defined in: [store.ts:235](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L235)

Add a request log entry to the circular buffer (O(1)).

#### Parameters

##### log

[`LogEntry`](../../types/interfaces/LogEntry.md)

#### Returns

`void`

***

### recordRateLimitHit()

> **recordRateLimitHit**(`routeKey`, `ip`, `method`, `path`): `void`

Defined in: [store.ts:337](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L337)

#### Parameters

##### routeKey

`string`

##### ip

`string`

##### method

`string`

##### path

`string`

#### Returns

`void`

***

### recordSlowRequest()

> **recordSlowRequest**(): `void`

Defined in: [store.ts:333](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L333)

#### Returns

`void`

***

### reset()

> **reset**(): `void`

Defined in: [store.ts:604](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L604)

Reset all metrics.

#### Returns

`void`

***

### setCacheSize()

> **setCacheSize**(`size`): `void`

Defined in: [store.ts:399](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L399)

#### Parameters

##### size

`number`

#### Returns

`void`

***

### takeSnapshot()

> **takeSnapshot**(): `void`

Defined in: [store.ts:408](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/store.ts#L408)

Capture a point-in-time snapshot of metrics for history charts.

#### Returns

`void`
