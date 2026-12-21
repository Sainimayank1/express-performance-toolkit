[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [types](../README.md) / AlertRule

# Interface: AlertRule

Defined in: [types.ts:186](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L186)

A single alert rule evaluated on each polling interval.
Supports dot-notation paths (e.g. `cpuUsage.percent`) and the derived
helper `memoryUsage.heapPressure` (heap used as % of limit).

## Properties

### comparator?

> `optional` **comparator?**: [`AlertComparator`](../type-aliases/AlertComparator.md)

Defined in: [types.ts:192](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L192)

Comparison operator (default: '>')

***

### message?

> `optional` **message?**: `string`

Defined in: [types.ts:194](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L194)

Human-readable alert message

***

### metric

> **metric**: `string`

Defined in: [types.ts:188](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L188)

Dot-notation metric path, e.g. 'avgResponseTime', 'cpuUsage.percent'

***

### threshold

> **threshold**: `number`

Defined in: [types.ts:190](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L190)

Numeric threshold that triggers the alert
