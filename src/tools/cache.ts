import { Request, Response, NextFunction } from "express";
import {
  CacheOptions,
  CacheEntry,
  CacheAdapter,
  LRUCacheEntry,
  CacheMiddleware,
  RedisConfig,
} from "../types";
import { MetricsStore } from "../store";
import { DEFAULT_CACHE_OPTIONS } from "../constants";
import { matchesPath } from "./pathMatch";
import { createRedisClient } from "./redisClient";

/**
 * In-memory LRU cache with TTL support.
 */
export class LRUCache<T = CacheEntry> implements CacheAdapter<T> {
  private maxSize: number;
  private ttl: number;
  private cache: Map<string, LRUCacheEntry<T>>;

  constructor(options: { maxSize?: number; ttl?: number } = {}) {
    this.maxSize = options.maxSize || DEFAULT_CACHE_OPTIONS.maxSize;
    this.ttl = options.ttl || DEFAULT_CACHE_OPTIONS.ttl;
    this.cache = new Map();
  }

  get(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;

    // Check TTL
    if (Date.now() - entry.createdAt > this.ttl) {
      this.cache.delete(key);
      return null;
    }

    // Move to end (most recently used)
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T): void {
    // Remove oldest if at capacity
    if (this.cache.size >= this.maxSize && !this.cache.has(key)) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) {
        this.cache.delete(firstKey);
      }
    }

    this.cache.set(key, {
      value,
      createdAt: Date.now(),
    });
  }

  has(key: string): boolean {
    return this.get(key) !== null;
  }

  delete(key: string): boolean {
    return this.cache.delete(key);
  }

  clear(): void {
    this.cache.clear();
  }

  get size(): number {
    return this.cache.size;
  }
}

/**
 * Create a Redis cache adapter (requires ioredis as peer dependency).
 */
function createRedisAdapter(redisConfig: RedisConfig): CacheAdapter | null {
  try {
    const client = createRedisClient(redisConfig, "cache");

    const prefix = (redisConfig.prefix as string) || "ept:";
    const ttl = (redisConfig.ttl as number) || 60;

    // While Redis is down, commands fail fast and the connection error is
    // already logged once per retry, so per-request failures are only logged
    // when the connection is up (i.e. a real command error).
    const logFailure = (op: string, err: unknown) => {
      if (client.status === "ready") {
        console.error(
          `[Express Performance Toolkit] Redis ${op} failed: ${err}`,
        );
      }
    };

    return {
      async get(key: string): Promise<CacheEntry | null> {
        try {
          const data = await client.get(`${prefix}${key}`);
          if (!data) return null;
          const entry = JSON.parse(data) as CacheEntry;
          // JSON turns a Buffer body into { type: "Buffer", data: [...] }
          const body = entry.body as unknown as {
            type?: string;
            data?: number[];
          };
          if (body?.type === "Buffer" && Array.isArray(body.data)) {
            entry.body = Buffer.from(body.data);
          }
          return entry;
        } catch (err) {
          logFailure("GET", err);
          return null;
        }
      },
      async set(key: string, value: CacheEntry): Promise<void> {
        try {
          await client.setex(`${prefix}${key}`, ttl, JSON.stringify(value));
        } catch (err) {
          logFailure("SET", err);
        }
      },
      async has(key: string): Promise<boolean> {
        try {
          return (await client.exists(`${prefix}${key}`)) === 1;
        } catch {
          return false;
        }
      },
      async delete(key: string): Promise<void> {
        try {
          await client.del(`${prefix}${key}`);
        } catch {
          // ignore
        }
      },
      async clear(): Promise<void> {
        try {
          // SCAN in batches; KEYS blocks Redis while it walks the whole keyspace.
          const stream = client.scanStream({ match: `${prefix}*`, count: 100 });
          for await (const keys of stream as AsyncIterable<string[]>) {
            if (keys.length > 0) await client.del(...keys);
          }
        } catch (err) {
          logFailure("clear", err);
        }
      },
      get size(): number {
        return -1; // Cannot easily get size from Redis
      },
      async close(): Promise<void> {
        await client.quit().catch(() => client.disconnect());
      },
    };
  } catch (err) {
    console.warn(
      `[Express Performance Toolkit] Failed to initialize Redis: ${err}. Falling back to in-memory cache.`,
    );
    return null;
  }
}

/**
 * Create cache middleware.
 */
export function createCacheMiddleware(
  options: CacheOptions = {},
  store?: MetricsStore,
): CacheMiddleware {
  const {
    ttl = DEFAULT_CACHE_OPTIONS.ttl,
    maxSize = DEFAULT_CACHE_OPTIONS.maxSize,
    exclude = DEFAULT_CACHE_OPTIONS.exclude,
    redis = DEFAULT_CACHE_OPTIONS.redis,
    methods = DEFAULT_CACHE_OPTIONS.methods,
  } = options;

  let cacheAdapter: CacheAdapter;

  if (redis) {
    const redisAdapter = createRedisAdapter({
      ...redis,
      ttl: Math.ceil(ttl / 1000),
    });
    cacheAdapter = redisAdapter || new LRUCache({ maxSize, ttl });
  } else {
    cacheAdapter = new LRUCache({ maxSize, ttl });
  }

  function getCacheKey(req: Request): string {
    return `${req.method}:${req.originalUrl || req.url}`;
  }

  // The cache size gauge; skipped for Redis, whose adapter reports -1.
  const syncSize = () => {
    if (store && cacheAdapter.size >= 0) store.setCacheSize(cacheAdapter.size);
  };

  const handler = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    // Only cache specified methods
    if (!methods.includes(req.method)) {
      return next();
    }

    // Excluded paths, and authenticated requests: the cache key ignores who
    // is asking, so caching them could serve one user's data to another.
    const url = req.originalUrl || req.url;
    if (matchesPath(url, exclude) || req.headers.authorization) {
      return next();
    }

    const key = getCacheKey(req);

    try {
      const cached = await cacheAdapter.get(key);
      syncSize(); // a get can evict an expired entry
      if (cached) {
        if (store) store.recordCacheHit();
        const entry = cached as CacheEntry;

        res.set("X-Cache", "HIT");
        res.set("Content-Type", entry.contentType || "application/json");
        res.status(entry.statusCode || 200).send(entry.body);
        return;
      }
    } catch (err) {
      console.error(
        `[Express Performance Toolkit] Cache read failed — continue to handler: ${err}`,
      );
    }

    if (store) store.recordCacheMiss();
    res.set("X-Cache", "MISS");

    // Intercept response to cache it
    const originalSend = res.send.bind(res);
    res.send = function (body: unknown): Response {
      // One-shot: Express re-enters send() when it serializes res.json bodies.
      res.send = originalSend;
      // Send first so Express has set the final status (e.g. 304) and Content-Type.
      const result = originalSend(body);

      if (isCacheable(res)) {
        const entry: CacheEntry = {
          body: body as string | Buffer,
          statusCode: res.statusCode,
          contentType: res.get("Content-Type"),
        };

        try {
          Promise.resolve(cacheAdapter.set(key, entry))
            .then(syncSize)
            .catch((err) =>
              console.error(
                `[Express Performance Toolkit] Cache write failed: ${err}`,
              ),
            );
        } catch (err) {
          console.error(
            `[Express Performance Toolkit] Cache write failed: ${err}`,
          );
        }
      }

      return result;
    };

    next();
  };

  // Build the CacheMiddleware with attached control methods
  const middleware = handler as unknown as CacheMiddleware;
  // Stay synchronous for the in-memory adapter, as before; Redis returns promises.
  middleware.clear = () => {
    const result = cacheAdapter.clear();
    if (result instanceof Promise) return result.then(syncSize);
    syncSize();
  };
  middleware.delete = (key: string) => {
    const result = cacheAdapter.delete(key);
    if (result instanceof Promise) {
      return result.then((deleted) => {
        syncSize();
        return deleted;
      });
    }
    syncSize();
    return result;
  };
  middleware.close = async () => {
    await cacheAdapter.close?.();
  };
  middleware.adapter = cacheAdapter;

  return middleware;
}

/**
 * Only plain successful responses are stored. Redirects are skipped (only the
 * body and Content-Type are cached, so Location would be lost), as are responses
 * that set cookies or that ask not to be shared.
 */
function isCacheable(res: Response): boolean {
  if (res.statusCode < 200 || res.statusCode >= 300) return false;
  if (res.getHeader("Set-Cookie")) return false;
  const cacheControl = String(res.getHeader("Cache-Control") || "");
  return !/\b(private|no-store|no-cache)\b/i.test(cacheControl);
}
