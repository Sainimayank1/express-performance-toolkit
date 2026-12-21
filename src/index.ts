import { Request, Response, NextFunction, Router } from "express";
import { randomUUID } from "crypto";
import compressionMiddleware from "compression";
import { MetricsStore } from "./store";
import { createCacheMiddleware } from "./tools/cache";
import { createCompressionMiddleware } from "./tools/compression";
import { createLoggerMiddleware } from "./tools/logger";
import { createQueryHelperMiddleware } from "./tools/queryHelper";
import { createRateLimiter } from "./tools/rateLimit";
import { createDashboardRouter } from "./auth/dashboardRouter";
import { createAlertManager } from "./tools/alerter";
import {
  ToolkitOptions,
  CacheOptions,
  CompressionOptions,
  LoggerOptions,
  QueryHelperOptions,
  RateLimitOptions,
  DashboardOptions,
  TracingOptions,
  CacheMiddleware,
  ToolkitInstance,
  AlertOptions,
  HealthCheckOptions,
  HealthCheck,
  HistoryOptions,
  FeatureFlags,
  ToolkitSettings,
} from "./types";
import {
  DEFAULT_DASHBOARD_PATH,
  DEFAULT_TRACING_OPTIONS,
  DEFAULT_HEALTH_CHECK_OPTIONS,
  DEFAULT_HEALTH_CHECK_TIMEOUT_MS,
  DEFAULT_LOG_OPTIONS,
  DEFAULT_RATE_LIMIT_OPTIONS,
  DEFAULT_CACHE_OPTIONS,
  DEFAULT_HISTORY_INTERVAL,
  DEFAULT_HISTORY_MAX_POINTS,
  REQUEST_ID_PATTERN,
} from "./constants";

/** Releases a timer, connection or file handle on toolkit.close(). */
type Closer = () => Promise<void>;

/** Rate Limiter Setup */
function setupRateLimiter(
  option: boolean | RateLimitOptions | undefined,
  store: MetricsStore,
  middlewares: any[],
  dashboardPath: string,
): Closer | null {
  const config = normalizeOption<RateLimitOptions>(option, { enabled: false });
  if (config.enabled !== false) {
    config.exclude = [dashboardPath, ...(config.exclude || [])];
    const limiter = createRateLimiter(store, config);
    middlewares.push(limiter);
    return limiter.close;
  }
  return null;
}

/** Logger Setup */
function setupLogger(
  option: boolean | LoggerOptions | undefined,
  store: MetricsStore,
  middlewares: any[],
  dashboardPath: string,
): Closer | null {
  const config = normalizeOption<LoggerOptions>(option, { enabled: true });
  store.loggingConfig = config;
  if (config.enabled !== false) {
    config.exclude = [dashboardPath, ...(config.exclude || [])];
    const logger = createLoggerMiddleware(config, store);
    middlewares.push(logger);
    return logger.close;
  }
  return null;
}

/** Cache Setup */
function setupCache(
  option: boolean | CacheOptions | undefined,
  store: MetricsStore,
  middlewares: any[],
  dashboardPath: string,
): CacheMiddleware | null {
  const config = normalizeOption<CacheOptions>(option, { enabled: false });
  if (config.enabled !== false) {
    config.exclude = [dashboardPath, ...(config.exclude || [])];
    const instance = createCacheMiddleware(config, store);
    middlewares.push(instance);
    return instance;
  }
  return null;
}

/** Compression Setup */
function setupCompression(
  option: boolean | CompressionOptions | undefined,
  middlewares: any[],
  store: MetricsStore,
): boolean {
  const config = normalizeOption<CompressionOptions>(option, { enabled: true });
  if (config.enabled !== false) {
    middlewares.push(createCompressionMiddleware(config, store));
  }
  return config.enabled !== false;
}

/** Query Helper Setup */
function setupQueryHelper(
  option: boolean | QueryHelperOptions | undefined,
  middlewares: any[],
): boolean {
  const config = normalizeOption<QueryHelperOptions>(option, {
    enabled: false,
  });
  if (config.enabled !== false) {
    middlewares.push(createQueryHelperMiddleware(config));
  }
  return config.enabled !== false;
}

/** Tracing Setup */
function setupTracing(
  option: boolean | TracingOptions | undefined,
  middlewares: ((req: Request, res: Response, next: NextFunction) => void)[],
): boolean {
  const config = normalizeOption<TracingOptions>(
    option,
    DEFAULT_TRACING_OPTIONS,
  );
  if (config.enabled !== false) {
    // Node lower-cases incoming header names.
    const headerName = (
      config.headerName || DEFAULT_TRACING_OPTIONS.headerName
    ).toLowerCase();
    middlewares.push((req: Request, res: Response, next: NextFunction) => {
      // 1. Reuse the caller's ID only if it is a short plain token;
      // anything else could inject text into logs or break the response header.
      const incoming = req.headers[headerName];
      const requestId =
        typeof incoming === "string" && REQUEST_ID_PATTERN.test(incoming)
          ? incoming
          : `req_${randomUUID().replace(/-/g, "")}`;

      // 2. Attach to context
      if (!req.ept) (req as any).ept = {};
      (req as any).ept.requestId = requestId;

      // 3. Set response header
      res.setHeader(headerName, requestId);

      next();
    });
  }
  return config.enabled !== false;
}

/** Health Check Setup */
function setupHealthCheck(
  option: boolean | HealthCheckOptions | undefined,
  middlewares: any[],
  store: MetricsStore,
): boolean {
  const config = normalizeOption<HealthCheckOptions>(option, {
    enabled: true,
  });
  if (config.enabled === false) return false;

  const healthPath = config.path || DEFAULT_HEALTH_CHECK_OPTIONS.path;
  const checks = Object.entries(config.checks || {});
  const timeoutMs = config.timeoutMs ?? DEFAULT_HEALTH_CHECK_TIMEOUT_MS;
  const failing = new Set<string>();

  const runCheck = async ([name, check]: [string, HealthCheck]) => {
    let timer: NodeJS.Timeout | undefined;
    try {
      const result = await Promise.race([
        Promise.resolve().then(check),
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`timed out after ${timeoutMs}ms`)),
            timeoutMs,
          );
        }),
      ]);
      if (result === false) throw new Error("returned false");
      failing.delete(name);
      return [name, "ok"] as const;
    } catch (err) {
      // Log when a check starts failing, not on every probe.
      if (!failing.has(name)) {
        failing.add(name);
        console.warn(
          `[Express Performance Toolkit] Health check "${name}" failed: ${(err as Error)?.message ?? err}`,
        );
      }
      return [name, "failed"] as const;
    } finally {
      clearTimeout(timer);
    }
  };

  const respond = async (res: Response) => {
    const results = Object.fromEntries(await Promise.all(checks.map(runCheck)));
    const healthy = Object.values(results).every((r) => r === "ok");

    const statusCode = healthy ? 200 : 503;
    store.recordHealthCheck({
      status: healthy ? "ok" : "error",
      statusCode,
      checks: results,
      timestamp: Date.now(),
    });

    const mem = process.memoryUsage();
    const metrics = store.getMetrics();
    res.status(statusCode).json({
      status: healthy ? "ok" : "error",
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      memory: {
        heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
        heapLimit: Math.round(metrics.memoryUsage.heapLimit / 1024 / 1024),
        pressure: parseFloat(
          (mem.heapUsed / metrics.memoryUsage.heapLimit).toFixed(2),
        ),
      },
      eventLoopLag: metrics.eventLoopLag,
      ...(checks.length > 0 && { checks: results }),
    });
  };

  middlewares.push((req: Request, res: Response, next: NextFunction) => {
    if (req.path !== healthPath) return next();
    respond(res).catch(next);
  });
  return true;
}

/** Alert Manager Setup */
function setupAlertManager(
  option: boolean | AlertOptions | undefined,
  store: MetricsStore,
) {
  let alerter = null;
  const isEnabled =
    typeof option === "object" ? option.enabled !== false : option === true;
  if (isEnabled) {
    const config = typeof option === "object" ? option : ({} as AlertOptions);
    alerter = createAlertManager(store, config);
    alerter.start();
  }
  return alerter;
}

/** History Snapshot Setup */
function setupHistory(
  option: boolean | HistoryOptions | undefined,
  store: MetricsStore,
): Closer | null {
  const config = normalizeOption<HistoryOptions>(option, { enabled: true });
  if (config.enabled !== false) {
    const intervalMs = config.intervalMs || DEFAULT_HISTORY_INTERVAL;
    const interval = setInterval(() => {
      store.takeSnapshot();
    }, intervalMs);

    // Ensure the interval doesn't keep the process alive
    if (interval.unref) {
      interval.unref();
    }

    // Take immediate first snapshot
    store.takeSnapshot();
    return async () => clearInterval(interval);
  }
  return null;
}

/** The effective settings of enabled features, for the dashboard. No secrets. */
function describeSettings(
  options: ToolkitOptions,
  features: FeatureFlags,
): ToolkitSettings {
  const obj = <T>(value: boolean | T | undefined): Partial<T> =>
    value && typeof value === "object" ? value : {};
  const history = obj<HistoryOptions>(options.history);
  const logging = obj<LoggerOptions>(options.logging);
  const rateLimit = obj<RateLimitOptions>(options.rateLimit);
  const cache = obj<CacheOptions>(options.cache);
  const compression = obj<CompressionOptions>(options.compression);
  const health = obj<HealthCheckOptions>(options.health);

  // Defaults mirror the ones each middleware applies.
  return {
    maxLogs: options.maxLogs || 1000,
    history: {
      intervalMs: history.intervalMs || DEFAULT_HISTORY_INTERVAL,
      maxPoints: history.maxPoints || DEFAULT_HISTORY_MAX_POINTS,
    },
    ...(features.logging && {
      slowRequestThreshold:
        logging.slowRequestThreshold ??
        DEFAULT_LOG_OPTIONS.slowRequestThreshold,
    }),
    ...(features.rateLimit && {
      rateLimit: {
        max: rateLimit.max || DEFAULT_RATE_LIMIT_OPTIONS.max,
        windowMs: rateLimit.windowMs || DEFAULT_RATE_LIMIT_OPTIONS.windowMs,
      },
    }),
    ...(features.cache && {
      cache: {
        ttl: cache.ttl ?? DEFAULT_CACHE_OPTIONS.ttl,
        maxSize: cache.maxSize ?? DEFAULT_CACHE_OPTIONS.maxSize,
        store: cache.redis ? "redis" : "memory",
      },
    }),
    ...(features.compression && {
      compression: { threshold: compression.threshold ?? 1024 },
    }),
    ...(features.health && {
      health: {
        path: health.path || DEFAULT_HEALTH_CHECK_OPTIONS.path,
        checks: Object.keys(health.checks || {}),
      },
    }),
  };
}

/** Composition Helpers */
function createComposedMiddleware(middlewares: any[]) {
  return function composedMiddleware(
    req: Request,
    res: Response,
    next: NextFunction,
  ): void {
    let index = 0;

    function runNext(err?: unknown): void {
      if (err) return next(err);
      if (index >= middlewares.length) return next();

      const current = middlewares[index++];
      try {
        current(req, res, runNext);
      } catch (e) {
        next(e);
      }
    }

    runNext();
  };
}

/**
 * Normalize a boolean | object option into a config object.
 * Passing an options object turns the feature on unless it says `enabled: false`.
 */
function normalizeOption<T extends { enabled?: boolean }>(
  value: boolean | T | undefined,
  defaults: T,
): T {
  if (value === true) return { ...defaults, enabled: true };
  if (value === false) return { ...defaults, enabled: false };
  if (value && typeof value === "object") {
    return { ...defaults, enabled: true, ...value };
  }
  return defaults;
}

/**
 * ⚡ Express Performance Toolkit
 *
 * Creates a composable middleware stack that optimizes your Express app.
 *
 * @example
 * ```ts
 * import { performanceToolkit } from 'express-performance-toolkit';
 *
 * const toolkit = performanceToolkit({
 *   cache: true,
 *   health: true,
 *   dashboard: true,
 * });
 *
 * app.use(toolkit.middleware);
 * ```
 */
export function performanceToolkit(
  options: ToolkitOptions = {},
): ToolkitInstance {
  const middlewares: ((
    req: Request,
    res: Response,
    next: NextFunction,
  ) => void)[] = [];

  const historyConfig = normalizeOption<HistoryOptions>(options.history, {
    enabled: true,
  });
  const store = new MetricsStore({
    maxLogs: options.maxLogs || 1000,
    maxHistoryPoints: historyConfig.maxPoints || DEFAULT_HISTORY_MAX_POINTS,
  });

  // 1. Dashboard Config
  const dashboardConfig = normalizeOption<DashboardOptions>(options.dashboard, {
    enabled: true,
  });
  const dashboardPath = dashboardConfig.path || DEFAULT_DASHBOARD_PATH;

  // 2. Setup Middlewares. Order matters:
  //  - health answers before rate limiting, logging and caching;
  //  - the logger wraps compression, so it counts compressed bytes;
  //  - compression wraps the cache, so cache hits are compressed too.
  const tracingOn = setupTracing(options.tracing, middlewares);
  const healthOn = setupHealthCheck(options.health, middlewares, store);
  const closeRateLimiter = setupRateLimiter(
    options.rateLimit,
    store,
    middlewares,
    dashboardPath,
  );
  const closeLogger = setupLogger(
    options.logging,
    store,
    middlewares,
    dashboardPath,
  );
  const compressionOn = setupCompression(
    options.compression,
    middlewares,
    store,
  );
  const cache = setupCache(options.cache, store, middlewares, dashboardPath);
  const queryHelperOn = setupQueryHelper(options.queryHelper, middlewares);
  const alerter = setupAlertManager(options.alerts, store);
  const closeHistory = setupHistory(options.history, store);

  store.features = {
    cache: cache !== null,
    compression: compressionOn,
    logging: closeLogger !== null,
    rateLimit: closeRateLimiter !== null,
    queryHelper: queryHelperOn,
    tracing: tracingOn,
    health: healthOn,
    alerts: alerter !== null,
    history: closeHistory !== null,
  };
  store.settings = describeSettings(options, store.features);

  const mainRouter = Router();

  // Mount dashboard internally (built only when enabled, so a disabled
  // dashboard creates no session store or warnings)
  if (dashboardConfig.enabled !== false) {
    const dashboardRouter = createDashboardRouter(
      store,
      { ...dashboardConfig, path: dashboardPath },
      { cache },
    );
    // Plain compression for the UI bundle and API; no compression stats.
    if (compressionOn) {
      mainRouter.use(dashboardPath, compressionMiddleware(), dashboardRouter);
    } else {
      mainRouter.use(dashboardPath, dashboardRouter);
    }
  }

  mainRouter.use(createComposedMiddleware(middlewares));

  const closers: Closer[] = [
    async () => store.close(),
    async () => alerter?.stop(),
    closeHistory,
    closeRateLimiter,
    closeLogger,
    cache?.close,
  ].filter((fn): fn is Closer => typeof fn === "function");

  let closing: Promise<void> | null = null;
  const close = (): Promise<void> => {
    // allSettled: one failing closer (e.g. Redis already gone) must not skip the rest
    closing ??= Promise.allSettled(closers.map((fn) => fn())).then(() => {});
    return closing;
  };

  return {
    middleware: mainRouter,
    store,
    cache,
    alerter,
    close,
  } as ToolkitInstance;
}

export { MetricsStore } from "./store";
export { createCacheMiddleware } from "./tools/cache";
export { createCompressionMiddleware } from "./tools/compression";
export { createLoggerMiddleware } from "./tools/logger";
export { createQueryHelperMiddleware } from "./tools/queryHelper";
export { createRateLimiter } from "./tools/rateLimit";
export { createDashboardRouter } from "./auth/dashboardRouter";
export { createAlertManager } from "./tools/alerter";
export * from "./types";
