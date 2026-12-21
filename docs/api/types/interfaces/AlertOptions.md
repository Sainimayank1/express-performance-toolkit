[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [types](../README.md) / AlertOptions

# Interface: AlertOptions

Defined in: [types.ts:212](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L212)

## Properties

### enabled?

> `optional` **enabled?**: `boolean`

Defined in: [types.ts:214](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L214)

Enable the alert system (default: true when this object is provided)

***

### intervalMs?

> `optional` **intervalMs?**: `number`

Defined in: [types.ts:239](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L239)

How often to check metrics in milliseconds (default: 15000).
Lower = more responsive, higher = less CPU overhead.

***

### onAlert?

> `optional` **onAlert?**: (`rule`, `value`, `metrics`) => `void`

Defined in: [types.ts:232](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L232)

Custom callback fired for every alert. Can be used alongside or instead of webhooks.

#### Parameters

##### rule

[`AlertRule`](AlertRule.md)

##### value

`number`

##### metrics

[`Metrics`](Metrics.md)

#### Returns

`void`

***

### rules

> **rules**: [`AlertRule`](AlertRule.md)[]

Defined in: [types.ts:234](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L234)

Alert rules to evaluate on each polling interval

***

### webhooks?

> `optional` **webhooks?**: (`string` \| [`WebhookConfig`](WebhookConfig.md))[]

Defined in: [types.ts:230](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L230)

One or more webhook targets. Each entry can be:
- A plain URL string  → generic JSON POST
- A `WebhookConfig`  → format-aware (Slack, Discord, or generic)

Works with any HTTP service — Slack, Discord, PagerDuty, Teams, custom.

#### Example

```ts
webhooks: [
  'https://ops.internal/alerts',
  { url: 'https://hooks.slack.com/...', format: 'slack' },
  { url: 'https://discord.com/api/webhooks/...', format: 'discord' },
]
```
