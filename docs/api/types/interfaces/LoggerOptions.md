[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [types](../README.md) / LoggerOptions

# Interface: LoggerOptions

Defined in: [types.ts:59](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L59)

## Properties

### captureBody?

> `optional` **captureBody?**: `boolean`

Defined in: [types.ts:80](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L80)

Store request bodies in log entries (default: false).
Sensitive keys (password, token, secret, ...) are masked and bodies over 4 KB are omitted.

***

### console?

> `optional` **console?**: `boolean`

Defined in: [types.ts:65](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L65)

Log to console (default: true)

***

### enabled?

> `optional` **enabled?**: `boolean`

Defined in: [types.ts:61](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L61)

Enable request logging (default: true)

***

### exclude?

> `optional` **exclude?**: (`string` \| `RegExp`)[]

Defined in: [types.ts:73](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L73)

URL patterns to exclude from logging

***

### file?

> `optional` **file?**: `string`

Defined in: [types.ts:67](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L67)

Log to file path (optional)

***

### formatter?

> `optional` **formatter?**: (`entry`) => `string`

Defined in: [types.ts:75](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L75)

Custom log formatter

#### Parameters

##### entry

[`LogEntry`](LogEntry.md)

#### Returns

`string`

***

### maxDays?

> `optional` **maxDays?**: `number`

Defined in: [types.ts:71](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L71)

Delete log files older than this many days (default: 7). Requires rotation: true

***

### rotation?

> `optional` **rotation?**: `boolean`

Defined in: [types.ts:69](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L69)

Enable automatic daily log rotation (appends YYYY-MM-DD to filename) (default: false)

***

### slowRequestThreshold?

> `optional` **slowRequestThreshold?**: `number`

Defined in: [types.ts:63](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L63)

Slow request threshold in ms (default: 1000)
