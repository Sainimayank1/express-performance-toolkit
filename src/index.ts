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
  HistoryOptions,
} from "./types";
import {
  DEFAULT_DASHBOARD_PATH,
  DEFAULT_TRACING_OPTIONS,
  DEFAULT_HEALTH_CHECK_OPTIONS,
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
): void {
  const config = normalizeOption<QueryHelperOptions>(option, {
    enabled: false,
  });
  if (config.enabled !== false) {
    middlewares.push(createQueryHelperMiddleware(config));
  }
}

/** Tracing Setup */
function setupTracing(
  option: boolean | TracingOptions | undefined,
  middlewares: ((req: Request, res: Response, next: NextFunction) => void)[],
): void {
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
}

/** Health Check Setup */
function setupHealthCheck(
  option: boolean | HealthCheckOptions | undefined,
  middlewares: any[],
  store: MetricsStore,
) {
  const config = normalizeOption<HealthCheckOptions>(option, {
    enabled: true,
  });

  if (config.enabled !== false) {
    const healthPath = config.path || DEFAULT_HEALTH_CHECK_OPTIONS.path;
    middlewares.push((req: Request, res: Response, next: NextFunction) => {
      if (req.path !== healthPath) return next();

      const mem = process.memoryUsage();
      const metrics = store.getMetrics();
      res.json({
        status: "ok",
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
      });
    });
  }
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
  setupTracing(options.tracing, middlewares);
  setupHealthCheck(options.health, middlewares, store);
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
  setupQueryHelper(options.queryHelper, middlewares);
  const alerter = setupAlertManager(options.alerts, store);
  const closeHistory = setupHistory(options.history, store);

  const mainRouter = Router();

  // Mount dashboard internally (built only when enabled, so a disabled
  // dashboard creates no session store or warnings)
  if (dashboardConfig.enabled !== false) {
    const dashboardRouter = createDashboardRouter(store, {
      ...dashboardConfig,
      path: dashboardPath,
    });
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
