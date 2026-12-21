[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [types](../README.md) / CacheMiddleware

# Interface: CacheMiddleware()

Defined in: [types.ts:501](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L501)

> **CacheMiddleware**(`req`, `res`, `next`): `void`

Defined in: [types.ts:502](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L502)

## Parameters

### req

`Request`

### res

`Response`

### next

`NextFunction`

## Returns

`void`

## Properties

### adapter

> **adapter**: [`CacheAdapter`](CacheAdapter.md)

Defined in: [types.ts:507](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L507)

***

### clear

> **clear**: () => `void` \| `Promise`\<`void`\>

Defined in: [types.ts:503](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L503)

#### Returns

`void` \| `Promise`\<`void`\>

***

### close

> **close**: () => `Promise`\<`void`\>

Defined in: [types.ts:506](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L506)

Close the underlying adapter (called by toolkit.close()).

#### Returns

`Promise`\<`void`\>

***

### delete

> **delete**: (`key`) => `boolean` \| `void` \| `Promise`\<`boolean` \| `void`\>

Defined in: [types.ts:504](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L504)

#### Parameters

##### key

`string`

#### Returns

`boolean` \| `void` \| `Promise`\<`boolean` \| `void`\>
