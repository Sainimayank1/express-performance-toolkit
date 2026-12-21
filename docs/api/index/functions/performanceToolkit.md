[**Express Performance Toolkit API Reference**](../../README.md)

***

[Express Performance Toolkit API Reference](../../README.md) / [index](../README.md) / performanceToolkit

# Function: performanceToolkit()

> **performanceToolkit**(`options?`): [`ToolkitInstance`](../../types/interfaces/ToolkitInstance.md)

Defined in: [index.ts:393](https://github.com/Sainimayank1/express-performance-toolkit/blob/main/src/index.ts#L393)

⚡ Express Performance Toolkit

Creates a composable middleware stack that optimizes your Express app.

## Parameters

### options?

[`ToolkitOptions`](../../types/interfaces/ToolkitOptions.md) = `{}`

## Returns

[`ToolkitInstance`](../../types/interfaces/ToolkitInstance.md)

## Example

```ts
import { performanceToolkit } from 'express-performance-toolkit';

const toolkit = performanceToolkit({
  cache: true,
  health: true,
  dashboard: true,
});

app.use(toolkit.middleware);
```
