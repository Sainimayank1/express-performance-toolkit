[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [types](../README.md) / WebhookConfig

# Interface: WebhookConfig

Defined in: [types.ts:200](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L200)

## Properties

### format?

> `optional` **format?**: [`WebhookFormat`](../type-aliases/WebhookFormat.md)

Defined in: [types.ts:209](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L209)

Payload format:
- `'slack'`   — Slack Block Kit
- `'discord'` — Discord Embed
- `'generic'` (default) — plain JSON `{ event, rule, value, timestamp }`

***

### url

> **url**: `string`

Defined in: [types.ts:202](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/types.ts#L202)

HTTP POST target URL
