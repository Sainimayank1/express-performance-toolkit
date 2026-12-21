[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [types](../README.md) / CacheAdapter

# Interface: CacheAdapter\<T\>

Defined in: [types.ts:490](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L490)

## Type Parameters

### T

`T` = [`CacheEntry`](CacheEntry.md)

## Properties

### size

> `readonly` **size**: `number`

Defined in: [types.ts:496](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L496)

## Methods

### clear()

> **clear**(): `void` \| `Promise`\<`void`\>

Defined in: [types.ts:495](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L495)

#### Returns

`void` \| `Promise`\<`void`\>

***

### close()?

> `optional` **close**(): `void` \| `Promise`\<`void`\>

Defined in: [types.ts:498](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L498)

Release connections (e.g. Redis). Optional for custom adapters.

#### Returns

`void` \| `Promise`\<`void`\>

***

### delete()

> **delete**(`key`): `boolean` \| `void` \| `Promise`\<`boolean` \| `void`\>

Defined in: [types.ts:494](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L494)

#### Parameters

##### key

`string`

#### Returns

`boolean` \| `void` \| `Promise`\<`boolean` \| `void`\>

***

### get()

> **get**(`key`): `T` \| `Promise`\<`T` \| `null`\> \| `null`

Defined in: [types.ts:491](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L491)

#### Parameters

##### key

`string`

#### Returns

`T` \| `Promise`\<`T` \| `null`\> \| `null`

***

### has()

> **has**(`key`): `boolean` \| `Promise`\<`boolean`\>

Defined in: [types.ts:493](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L493)

#### Parameters

##### key

`string`

#### Returns

`boolean` \| `Promise`\<`boolean`\>

***

### set()

> **set**(`key`, `value`): `void` \| `Promise`\<`void`\>

Defined in: [types.ts:492](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L492)

#### Parameters

##### key

`string`

##### value

`T`

#### Returns

`void` \| `Promise`\<`void`\>
