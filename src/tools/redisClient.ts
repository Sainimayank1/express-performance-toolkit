import type Redis from "ioredis";
import { RedisConfig } from "../types";

/**
 * Create an ioredis client for the cache or rate limiter.
 * ioredis is loaded here, on first use, so apps without Redis never load it.
 */
export function createRedisClient(config: RedisConfig, purpose: string): Redis {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const RedisClient: typeof Redis = require("ioredis");

  const client = new RedisClient({
    // Keep reconnecting with backoff (up to 5s) instead of giving up for good.
    retryStrategy: (times: number) => Math.min(times * 200, 5000),
    // Fail commands fast while disconnected so requests fall back immediately
    // (cache miss / rate limit fails open) instead of waiting on a queue.
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    ...config,
  });

  // Reconnect attempts repeat the same error; report once per outage.
  let down = false;
  client.on("error", (err: Error) => {
    if (down) return;
    down = true;
    console.error(
      `[Express Performance Toolkit] Redis ${purpose} error: ${err.message}. Retrying in the background.`,
    );
  });
  client.on("ready", () => {
    if (!down) return;
    down = false;
    console.info(`[Express Performance Toolkit] Redis ${purpose} reconnected.`);
  });

  return client;
}
