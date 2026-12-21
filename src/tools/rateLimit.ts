import { Request, Response, NextFunction } from "express";
import { MetricsStore } from "../store";
import { RateLimitOptions, RedisConfig } from "../types";
import { DEFAULT_RATE_LIMIT_OPTIONS } from "../constants";
import { matchesPath } from "./pathMatch";
import { createRedisClient } from "./redisClient";
import type Redis from "ioredis";

// ─── Rate Limit Store Interface ─────────────────────────────────────
interface RateLimitResult {
  count: number;
  resetTime: number;
}

interface RateLimitStore {
  increment(
    key: string,
    windowMs: number,
  ): RateLimitResult | Promise<RateLimitResult>;
  close(): void | Promise<void>;
}

interface RateLimitTracker {
  count: number;
  resetTime: number;
}

// ─── In-Memory Store (Default) ──────────────────────────────────────
class MemoryRateLimitStore implements RateLimitStore {
  private hits = new Map<string, RateLimitTracker>();
  private cleanupTimer: NodeJS.Timeout;

  constructor(windowMs: number) {
    // Cleanup interval to prevent memory leaks from inactive IPs
    this.cleanupTimer = setInterval(() => {
      const now = Date.now();
      for (const [ip, tracker] of this.hits.entries()) {
        if (now > tracker.resetTime) {
          this.hits.delete(ip);
        }
      }
    }, windowMs);
    this.cleanupTimer.unref();
  }

  increment(key: string, windowMs: number): RateLimitResult {
    const now = Date.now();
    const tracker = this.hits.get(key);

    if (!tracker || now > tracker.resetTime) {
      const entry: RateLimitTracker = {
        count: 1,
        resetTime: now + windowMs,
      };
      this.hits.set(key, entry);
      return { count: 1, resetTime: entry.resetTime };
    }

    tracker.count++;
    return { count: tracker.count, resetTime: tracker.resetTime };
  }

  close(): void {
    clearInterval(this.cleanupTimer);
  }
}

// ─── Redis Store (Distributed) ──────────────────────────────────────
class RedisRateLimitStore implements RateLimitStore {
  private client: Redis;
  private prefix: string;

  constructor(redisConfig: RedisConfig) {
    this.prefix = (redisConfig.prefix as string) || "ept:rl:";
    this.client = createRedisClient(redisConfig, "rate-limit");
  }

  async increment(key: string, windowMs: number): Promise<RateLimitResult> {
    const redisKey = `${this.prefix}${key}`;
    const now = Date.now();

    // One atomic round trip: create the key with its TTL if missing, count,
    // read the TTL. (A separate INCR then PEXPIRE could leave a key that never
    // expires if the process died in between, blocking that IP for good.)
    const results = await this.client
      .multi()
      .set(redisKey, 0, "PX", windowMs, "NX")
      .incr(redisKey)
      .pttl(redisKey)
      .exec();

    if (!results) throw new Error("Redis MULTI aborted");
    const error = results.find(([err]) => err)?.[0];
    if (error) throw error;

    const count = results[1][1] as number;
    const pttl = results[2][1] as number;
    const resetTime = pttl > 0 ? now + pttl : now + windowMs;

    return { count, resetTime };
  }

  async close(): Promise<void> {
    await this.client.quit().catch(() => this.client.disconnect());
  }
}

// ─── Create Rate Limiter Middleware ─────────────────────────────────

function createRateLimitStore(
  redis: RedisConfig | null | undefined,
  windowMs: number,
): RateLimitStore {
  if (redis) {
    try {
      return new RedisRateLimitStore(redis);
    } catch (err) {
      console.warn(
        `[Express Performance Toolkit] Failed to initialize Redis rate limiter: ${err}. Falling back to in-memory.`,
      );
      return new MemoryRateLimitStore(windowMs);
    }
  }
  return new MemoryRateLimitStore(windowMs);
}

type RateLimitMiddleware = ((
  req: Request,
  res: Response,
  next: NextFunction,
) => void) & { close: () => Promise<void> };

export function createRateLimiter(
  store: MetricsStore,
  options: RateLimitOptions | boolean | undefined,
): RateLimitMiddleware {
  const enabled =
    typeof options === "boolean" ? options : options?.enabled !== false;
  if (!enabled) {
    return Object.assign(
      (_req: Request, _res: Response, next: NextFunction) => next(),
      { close: async () => {} },
    );
  }

  const opts = typeof options === "object" ? options : {};
  const windowMs = opts.windowMs || DEFAULT_RATE_LIMIT_OPTIONS.windowMs;
  const max = opts.max || DEFAULT_RATE_LIMIT_OPTIONS.max;
  const statusCode = opts.statusCode || DEFAULT_RATE_LIMIT_OPTIONS.statusCode;
  const message = opts.message || DEFAULT_RATE_LIMIT_OPTIONS.message;
  const redis = opts.redis || DEFAULT_RATE_LIMIT_OPTIONS.redis;

  const rateLimitStore = createRateLimitStore(redis, windowMs);

  const exclude = opts.exclude || [];
  const limitMethods = opts.methods;
  let lastFailureLog = 0;

  const middleware = (req: Request, res: Response, next: NextFunction) => {
    // 1. Method filtering (Default: Skip OPTIONS, limit everything else)
    if (limitMethods) {
      if (!limitMethods.includes(req.method)) return next();
    } else if (req.method === "OPTIONS") {
      // Security/Compatibility: Skip OPTIONS requests by default to avoid breaking CORS
      return next();
    }

    // 2. Path exclusions (same matching as the logger and cache)
    const url = req.originalUrl || req.url;
    if (matchesPath(url, exclude)) return next();

    let ip = req.ip || req.socket.remoteAddress || "unknown";
    // Normalize IPv6 loopback to IPv4
    if (ip === "::1" || ip === "::ffff:127.0.0.1") ip = "127.0.0.1";

    // Routing hasn't run yet, so this is the request path; it matches the
    // logger's route key for routes without parameters.
    const path = url.split("?")[0];
    const routeKey = `${req.method} ${path}`;

    // Handle both sync (memory) and async (redis) stores
    const result = rateLimitStore.increment(ip, windowMs);

    const handleResult = (r: RateLimitResult) => {
      if (r.count > max) {
        const now = Date.now();
        store.recordRateLimitHit(routeKey, ip, req.method, path);

        res.setHeader("Retry-After", Math.ceil((r.resetTime - now) / 1000));
        res.setHeader("X-RateLimit-Limit", max);
        res.setHeader("X-RateLimit-Remaining", 0);
        res.setHeader("X-RateLimit-Reset", Math.ceil(r.resetTime / 1000));

        res.status(statusCode).send(message);
        return;
      }

      res.setHeader("X-RateLimit-Limit", max);
      res.setHeader("X-RateLimit-Remaining", max - r.count);
      res.setHeader("X-RateLimit-Reset", Math.ceil(r.resetTime / 1000));
      next();
    };

    if (result instanceof Promise) {
      // Two-argument then(): an error thrown downstream of handleResult must
      // not land here and call next() a second time.
      result.then(handleResult, (err) => {
        // Fail open while Redis is down; log at most once a minute.
        if (Date.now() - lastFailureLog > 60_000) {
          lastFailureLog = Date.now();
          console.error(
            `[Express Performance Toolkit] Rate limit check failed, allowing requests: ${err}`,
          );
        }
        next();
      });
    } else {
      handleResult(result);
    }
  };

  return Object.assign(middleware, {
    close: async () => {
      await rateLimitStore.close();
    },
  });
}
