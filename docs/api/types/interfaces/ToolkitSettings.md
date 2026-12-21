[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [types](../README.md) / ToolkitSettings

# Interface: ToolkitSettings

Defined in: [types.ts:450](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L450)

## Properties

### cache?

> `optional` **cache?**: `object`

Defined in: [types.ts:455](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L455)

#### maxSize

> **maxSize**: `number`

#### store

> **store**: `"memory"` \| `"redis"`

#### ttl

> **ttl**: `number`

***

### compression?

> `optional` **compression?**: `object`

Defined in: [types.ts:456](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L456)

#### threshold

> **threshold**: `number`

***

### health?

> `optional` **health?**: `object`

Defined in: [types.ts:457](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L457)

#### checks

> **checks**: `string`[]

#### path

> **path**: `string`

***

### history

> **history**: `object`

Defined in: [types.ts:452](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L452)

#### intervalMs

> **intervalMs**: `number`

#### maxPoints

> **maxPoints**: `number`

***

### maxLogs

> **maxLogs**: `number`

Defined in: [types.ts:451](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L451)

***

### rateLimit?

> `optional` **rateLimit?**: `object`

Defined in: [types.ts:454](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L454)

#### max

> **max**: `number`

#### windowMs

> **windowMs**: `number`

***

### slowRequestThreshold?

> `optional` **slowRequestThreshold?**: `number`

Defined in: [types.ts:453](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L453)
