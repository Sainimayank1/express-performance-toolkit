import {
  LogEntry,
  Metrics,
  RouteStats,
  BlockedEvent,
  CompressedEvent,
  HistoryPoint,
  FeatureFlags,
  ToolkitSettings,
  HealthCheckResult,
} from "./types";
import { monitorEventLoopDelay } from "perf_hooks";
import { analyzeMetrics } from "./tools/analyzer";
import * as v8 from "v8";
import * as os from "os";
import { EventEmitter } from "events";
import {
  DEFAULT_MAX_LOGS,
  MAX_BLOCKED_EVENTS,
  MAX_COMPRESSED_EVENTS,
  MAX_PATTERN_PATHS,
  DEFAULT_HISTORY_MAX_POINTS,
  LAG_RESOLUTION_MS,
} from "./constants";

/**
 * In-memory metrics store — shared state between all middleware components.
 * Uses a ring buffer for request logs and counters for aggregate stats.
 */
export class MetricsStore extends EventEmitter {
  public loggingConfig?: any;
  private maxLogs: number;
  private maxRoutes: number = 200; // Cap unique routes to prevent memory leaks

  // O(1) circular buffer for request logs
  private logs: (LogEntry | null)[];
  private logHead: number = 0;
  private logCount: number = 0;

  // O(1) circular buffer for blocked events
  private blockedEvents: (BlockedEvent | null)[];
  private blockedHead: number = 0;
  private blockedCount: number = 0;

  // O(1) circular buffer for compressed events
  private compressedEvents: (CompressedEvent | null)[];
  private compressedHead: number = 0;
  private compressedCount: number = 0;

  // O(1) circular buffer for history points
  private history: (HistoryPoint | null)[];
  private historyHead: number = 0;
  private historyCount: number = 0;
  private maxHistoryPoints: number;

  private lastSnapshotData = {
    totalRequests: 0,
    totalResponseTime: 0,
    totalErrors: 0,
    timestamp: Date.now(),
  };

  private histogram: ReturnType<typeof monitorEventLoopDelay>;
  private currentLag: number = 0;
  private lastCpuUsage: { idle: number; total: number } | null = null;
  private currentCpuPercent: number = 0;
  private lastProcessCpu = { usage: process.cpuUsage(), at: Date.now() };
  private processCpu = { user: 0, system: 0 };
  private compressionTotals = {
    responses: 0,
    originalBytes: 0,
    compressedBytes: 0,
  };
  /** Which features are on; set by performanceToolkit(). */
  public features?: FeatureFlags;
  /** Effective feature settings; set by performanceToolkit(). */
  public settings?: ToolkitSettings;
  private lastHealthCheck?: HealthCheckResult;
  // Not reset with the metrics, so ids stay unique for live log clients.
  private nextLogId = 1;
  // "GET /users/7" -> "/users/:id", most recent last; survives reset()
  private patternByPath = new Map<string, string>();
  private cpuInterval: NodeJS.Timeout | null = null;
  private stats: {
    totalRequests: number;
    totalResponseTime: number;
    slowRequests: number;
    highQueryRequests: number;
    rateLimitHits: number;
    cacheHits: number;
    cacheMisses: number;
    totalBytesSent: number;
    cacheSize: number;
    statusCodes: Record<number, number>;
    routes: Record<string, RouteStats>;
    totalErrors: number;
    startTime: number;
  };

  constructor(options: { maxLogs?: number; maxHistoryPoints?: number } = {}) {
    super();
    // One "log" listener per open dashboard stream; they are removed on disconnect.
    this.setMaxListeners(0);
    this.maxLogs = options.maxLogs || DEFAULT_MAX_LOGS;
    this.maxHistoryPoints =
      options.maxHistoryPoints || DEFAULT_HISTORY_MAX_POINTS;
    this.logs = new Array(this.maxLogs).fill(null);
    this.blockedEvents = new Array(MAX_BLOCKED_EVENTS).fill(null);
    this.compressedEvents = new Array(MAX_COMPRESSED_EVENTS).fill(null);
    this.history = new Array(this.maxHistoryPoints).fill(null);
    this.stats = {
      totalRequests: 0,
      totalResponseTime: 0,
      slowRequests: 0,
      highQueryRequests: 0,
      rateLimitHits: 0,
      cacheHits: 0,
      cacheMisses: 0,
      totalBytesSent: 0,
      cacheSize: 0,
      statusCodes: {},
      routes: {},
      totalErrors: 0,
      startTime: Date.now(),
    };
    this.histogram = monitorEventLoopDelay({
      resolution: LAG_RESOLUTION_MS,
    });
    this.histogram.enable();
    this.startCpuMonitoring();
  }

  /** Stop background sampling and drop stream listeners (used by toolkit.close()). */
  close(): void {
    if (this.cpuInterval) clearInterval(this.cpuInterval);
    this.cpuInterval = null;
    this.histogram.disable();
    this.removeAllListeners("log");
  }

  /**
   * Extract items from a circular buffer in chronological order.
   * Returns only the last `limit` non-null entries.
   */
  private getOrderedSlice<T>(
    buffer: (T | null)[],
    head: number,
    count: number,
    limit: number,
  ): T[] {
    const len = buffer.length;
    const take = Math.min(count, limit);
    const result: T[] = new Array(take);

    // The oldest entry in the window starts at (head - take) wrapped around
    const start = (head - take + len) % len;
    for (let i = 0; i < take; i++) {
      result[i] = buffer[(start + i) % len] as T;
    }
    return result;
  }

  private startCpuMonitoring(): void {
    // Initial calculation
    this.calculateCpuUsage();

    // Update every second to provide stable metrics decoupled from dashboard polling frequency
    this.cpuInterval = setInterval(() => {
      this.calculateCpuUsage();
      this.sampleEventLoopLag();
    }, 1000);

    // Ensure the interval doesn't keep the process alive
    if (this.cpuInterval.unref) {
      this.cpuInterval.unref();
    }
  }

  private calculateCpuUsage(): void {
    const cpus = os.cpus();
    let totalIdle = 0;
    let totalTick = 0;

    for (const cpu of cpus) {
      for (const type in cpu.times) {
        totalTick += cpu.times[type as keyof typeof cpu.times];
      }
      totalIdle += cpu.times.idle;
    }

    if (this.lastCpuUsage) {
      const idleDiff = totalIdle - this.lastCpuUsage.idle;
      const totalDiff = totalTick - this.lastCpuUsage.total;

      if (totalDiff > 0) {
        this.currentCpuPercent = Math.max(
          0,
          Math.min(100, 100 - Math.round((idleDiff / totalDiff) * 100)),
        );
      }
    }

    this.lastCpuUsage = { idle: totalIdle, total: totalTick };

    // This process's CPU over the same window, as % of one core.
    const now = Date.now();
    const usage = process.cpuUsage();
    const elapsedMs = now - this.lastProcessCpu.at;
    if (elapsedMs > 0) {
      const pct = (micros: number) =>
        Math.max(0, Math.round((micros / 1000 / elapsedMs) * 1000) / 10);
      this.processCpu = {
        user: pct(usage.user - this.lastProcessCpu.usage.user),
        system: pct(usage.system - this.lastProcessCpu.usage.system),
      };
    }
    this.lastProcessCpu = { usage, at: now };
  }

  /**
   * Average event loop delay over the last second. The histogram records the
   * whole timer interval, so its resolution is subtracted (an idle loop reads 0, not 10ms).
   */
  private sampleEventLoopLag(): void {
    if (this.histogram.count > 0) {
      this.currentLag = Math.max(
        0,
        Math.round(this.histogram.mean / 1e6 - LAG_RESOLUTION_MS),
      );
    }
    this.histogram.reset();
  }

  /** Add a request log entry to the circular buffer (O(1)). */
  recordLog(log: LogEntry): void {
    log.id = this.nextLogId++;
    this.logs[this.logHead] = log;
    this.logHead = (this.logHead + 1) % this.maxLogs;
    if (this.logCount < this.maxLogs) this.logCount++;
    this.emit("log", log);

    // Update aggregate stats
    this.stats.totalRequests++;
    this.stats.totalResponseTime += log.responseTime || 0;

    // Track status codes
    this.stats.totalBytesSent += log.bytesSent;

    // Track per-route stats under the route pattern (/users/:id). Without one,
    // use the path minus its query string; unmatched 404s share one bucket so
    // scanners can't fill the route table.
    const bare = log.path.split("?")[0];
    const pathKey = `${log.method} ${bare}`;
    if (log.routePattern) this.rememberPattern(pathKey, log.routePattern);
    const routeKey = `${log.method} ${
      log.routePattern ||
      this.patternByPath.get(pathKey) ||
      (log.statusCode === 404 ? "[unmatched]" : bare)
    }`;

    if (!this.stats.routes[routeKey]) {
      // Prevent unbounded growth of the routes map
      if (Object.keys(this.stats.routes).length >= this.maxRoutes) {
        // Fallback to a catch-all for excessive new routes
        const othersKey = `${log.method} [Other]`;
        if (!this.stats.routes[othersKey]) {
          this.stats.routes[othersKey] = this.createNewRouteStats();
        }
        this.updateRouteStats(this.stats.routes[othersKey], log);
      } else {
        this.stats.routes[routeKey] = this.createNewRouteStats();
        this.updateRouteStats(this.stats.routes[routeKey], log);
      }
    } else {
      this.updateRouteStats(this.stats.routes[routeKey], log);
    }

    const code = log.statusCode;
    this.stats.statusCodes[code] = (this.stats.statusCodes[code] || 0) + 1;
    if (code >= 400) {
      this.stats.totalErrors++;
    }
  }

  private createNewRouteStats(): RouteStats {
    return {
      count: 0,
      totalTime: 0,
      slowCount: 0,
      highQueryCount: 0,
      rateLimitHits: 0,
      avgTime: 0,
      totalBytes: 0,
      avgSize: 0,
      errorCount: 0,
    };
  }

  private updateRouteStats(route: RouteStats, log: LogEntry): void {
    route.count++;
    route.totalTime += log.responseTime;
    route.totalBytes += log.bytesSent;
    route.avgTime = Math.round(route.totalTime / route.count);
    route.avgSize = Math.round(route.totalBytes / route.count);

    if (log.slow) {
      this.stats.slowRequests++;
      route.slowCount++;
    }

    if (log.highQueries) {
      this.stats.highQueryRequests++;
      route.highQueryCount++;
    }

    if (log.statusCode >= 400) {
      route.errorCount = (route.errorCount || 0) + 1;
    }
  }

  /**
   * Cache hits and rate-limited requests skip routing, so they carry no route
   * pattern. Remember the pattern each recent path matched to file them under it.
   */
  private rememberPattern(pathKey: string, pattern: string): void {
    this.patternByPath.delete(pathKey); // re-insert as most recent
    if (this.patternByPath.size >= MAX_PATTERN_PATHS) {
      this.patternByPath.delete(this.patternByPath.keys().next().value!);
    }
    this.patternByPath.set(pathKey, pattern);
  }

  recordSlowRequest(): void {
    this.stats.slowRequests++;
  }

  recordRateLimitHit(
    routeKey: string,
    ip: string,
    method: string,
    path: string,
  ): void {
    this.stats.rateLimitHits++;

    // Track blocked event details (O(1) circular buffer)
    this.blockedEvents[this.blockedHead] = {
      ip,
      path,
      method,
      timestamp: Date.now(),
    };
    this.blockedHead = (this.blockedHead + 1) % MAX_BLOCKED_EVENTS;
    if (this.blockedCount < MAX_BLOCKED_EVENTS) this.blockedCount++;

    // Blocked requests never reach routing, so only a route already seen under
    // the same key gets the hit; creating one here made empty phantom routes.
    const pattern = this.patternByPath.get(routeKey);
    const route =
      this.stats.routes[pattern ? `${method} ${pattern}` : routeKey];
    if (route) route.rateLimitHits++;
  }

  recordCompression(
    path: string,
    method: string,
    originalSize: number,
    compressedSize: number,
  ): void {
    const ratio =
      originalSize > 0
        ? Math.round(((originalSize - compressedSize) / originalSize) * 100)
        : 0;

    // O(1) circular buffer
    this.compressedEvents[this.compressedHead] = {
      path,
      method,
      originalSize,
      compressedSize,
      ratio,
      timestamp: Date.now(),
    };
    this.compressedHead = (this.compressedHead + 1) % MAX_COMPRESSED_EVENTS;
    if (this.compressedCount < MAX_COMPRESSED_EVENTS) this.compressedCount++;

    this.compressionTotals.responses++;
    this.compressionTotals.originalBytes += originalSize;
    this.compressionTotals.compressedBytes += compressedSize;
  }

  recordCacheHit(): void {
    this.stats.cacheHits++;
  }

  recordCacheMiss(): void {
    this.stats.cacheMisses++;
  }

  setCacheSize(size: number): void {
    this.stats.cacheSize = size;
  }

  recordHealthCheck(result: HealthCheckResult): void {
    this.lastHealthCheck = result;
  }

  /** Capture a point-in-time snapshot of metrics for history charts. */
  takeSnapshot(): void {
    const currentTotalRequests = this.stats.totalRequests;
    const currentTotalResponseTime = this.stats.totalResponseTime;
    const currentTotalErrors = this.stats.totalErrors;
    const now = Date.now();

    const requestDelta = Math.max(
      0,
      currentTotalRequests - this.lastSnapshotData.totalRequests,
    );
    const errorDelta = Math.max(
      0,
      currentTotalErrors - this.lastSnapshotData.totalErrors,
    );
    const timeDelta =
      currentTotalResponseTime - this.lastSnapshotData.totalResponseTime;

    const avgResponseTime =
      requestDelta > 0 ? Math.round(timeDelta / requestDelta) : 0;

    const snapshot: HistoryPoint = {
      timestamp: now,
      requests: requestDelta,
      errors: errorDelta,
      avgResponseTime,
      cpuPercent: this.currentCpuPercent,
      memoryUsed: Math.round(process.memoryUsage().heapUsed / 1024 / 1024), // MB
      eventLoopLag: this.currentLag,
    };

    this.history[this.historyHead] = snapshot;
    this.historyHead = (this.historyHead + 1) % this.maxHistoryPoints;
    if (this.historyCount < this.maxHistoryPoints) this.historyCount++;

    this.lastSnapshotData = {
      totalRequests: currentTotalRequests,
      totalResponseTime: currentTotalResponseTime,
      totalErrors: currentTotalErrors,
      timestamp: now,
    };
  }

  private calculateCacheHitRate(): number {
    const cacheTotal = this.stats.cacheHits + this.stats.cacheMisses;
    return cacheTotal > 0
      ? Math.round((this.stats.cacheHits / cacheTotal) * 100)
      : 0;
  }

  private formatUptime(ms: number): string {
    const seconds = Math.floor(ms / 1000);
    const d = Math.floor(seconds / (3600 * 24));
    const h = Math.floor((seconds % (3600 * 24)) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);

    const parts = [];
    if (d > 0) parts.push(`${d}d`);
    if (h > 0) parts.push(`${h}h`);
    if (m > 0) parts.push(`${m}m`);
    parts.push(`${s}s`);
    return parts.join(" ");
  }

  /** Nearest-rank percentiles of response time over the recent log buffer. */
  private responseTimePercentiles() {
    const times: number[] = [];
    for (const log of this.logs) if (log) times.push(log.responseTime);
    times.sort((a, b) => a - b);
    const at = (p: number) =>
      times.length ? times[Math.ceil((p / 100) * times.length) - 1] : 0;
    return { p50: at(50), p95: at(95), p99: at(99), sampleSize: times.length };
  }

  /** Get all metrics data for the dashboard. */
  getMetrics(): Metrics {
    const avgResponseTime =
      this.stats.totalRequests > 0
        ? Math.round(this.stats.totalResponseTime / this.stats.totalRequests)
        : 0;

    const mem = process.memoryUsage();
    const heapStats = v8.getHeapStatistics();

    const metrics: Metrics = {
      uptime: Date.now() - this.stats.startTime,
      startTime: this.stats.startTime,
      totalRequests: this.stats.totalRequests,
      avgResponseTime,
      slowRequests: this.stats.slowRequests,
      highQueryRequests: this.stats.highQueryRequests,
      rateLimitHits: this.stats.rateLimitHits,
      cacheHits: this.stats.cacheHits,
      cacheMisses: this.stats.cacheMisses,
      cacheHitRate: this.calculateCacheHitRate(),
      cacheSize: this.stats.cacheSize,
      totalBytesSent: this.stats.totalBytesSent,
      avgResponseSize:
        this.stats.totalRequests > 0
          ? Math.round(this.stats.totalBytesSent / this.stats.totalRequests)
          : 0,
      insights: [], // Placeholder, filled below
      loggingInfo: {
        enabled: this.loggingConfig
          ? this.loggingConfig.enabled !== false
          : false,
        fileEnabled: this.loggingConfig ? !!this.loggingConfig.file : false,
        fileName: this.loggingConfig ? this.loggingConfig.file : undefined,
      },
      eventLoopLag: this.currentLag,
      memoryUsage: {
        rss: mem.rss,
        heapTotal: mem.heapTotal,
        heapUsed: mem.heapUsed,
        heapLimit: heapStats.heap_size_limit,
        external: mem.external,
      },
      systemInfo: {
        nodeVersion: process.version,
        platform: os.platform(),
        arch: os.arch(),
        cpus: os.cpus().length,
        hostname: os.hostname(),
        totalMemory: os.totalmem(),
        freeMemory: os.freemem(),
        processId: process.pid,
        uptimeFormatted: this.formatUptime(Date.now() - this.stats.startTime),
      },
      cpuUsage: {
        user: this.processCpu.user,
        system: this.processCpu.system,
        percent: this.currentCpuPercent,
      },
      totalErrors: this.stats.totalErrors,
      errorRate:
        this.stats.totalRequests > 0
          ? Math.round(
              (this.stats.totalErrors / this.stats.totalRequests) * 1000,
            ) / 10
          : 0,
      responseTimePercentiles: this.responseTimePercentiles(),
      compression: {
        ...this.compressionTotals,
        bytesSaved: Math.max(
          0,
          this.compressionTotals.originalBytes -
            this.compressionTotals.compressedBytes,
        ),
        ratio:
          this.compressionTotals.originalBytes > 0
            ? Math.round(
                ((this.compressionTotals.originalBytes -
                  this.compressionTotals.compressedBytes) /
                  this.compressionTotals.originalBytes) *
                  100,
              )
            : 0,
      },
      ...(this.features && { features: { ...this.features } }),
      ...(this.settings && { settings: this.settings }),
      ...(this.lastHealthCheck && { lastHealthCheck: this.lastHealthCheck }),
      statusCodes: { ...this.stats.statusCodes },
      routes: { ...this.stats.routes },
      recentLogs: this.getOrderedSlice<LogEntry>(
        this.logs,
        this.logHead,
        this.logCount,
        DEFAULT_MAX_LOGS,
      ),
      blockedEvents: this.getOrderedSlice<BlockedEvent>(
        this.blockedEvents,
        this.blockedHead,
        this.blockedCount,
        MAX_BLOCKED_EVENTS,
      ),
      compressedEvents: this.getOrderedSlice<CompressedEvent>(
        this.compressedEvents,
        this.compressedHead,
        this.compressedCount,
        MAX_COMPRESSED_EVENTS,
      ),
      history: this.getOrderedSlice<HistoryPoint>(
        this.history,
        this.historyHead,
        this.historyCount,
        this.maxHistoryPoints,
      ),
    };

    // Generate insights
    metrics.insights = analyzeMetrics(metrics);

    return metrics;
  }

  /** Reset all metrics. */
  reset(): void {
    this.logs = new Array(this.maxLogs).fill(null);
    this.logHead = 0;
    this.logCount = 0;
    this.stats.totalRequests = 0;
    this.stats.totalResponseTime = 0;
    this.stats.slowRequests = 0;
    this.stats.highQueryRequests = 0;
    this.stats.rateLimitHits = 0;
    this.stats.cacheHits = 0;
    this.stats.cacheMisses = 0;
    this.stats.totalBytesSent = 0;
    // cacheSize is a gauge of the live cache, not a counter, so it survives a reset.
    this.stats.statusCodes = {};
    this.stats.routes = {};
    this.stats.startTime = Date.now();
    this.blockedEvents = new Array(MAX_BLOCKED_EVENTS).fill(null);
    this.blockedHead = 0;
    this.blockedCount = 0;
    this.compressedEvents = new Array(MAX_COMPRESSED_EVENTS).fill(null);
    this.compressedHead = 0;
    this.compressedCount = 0;
    this.history = new Array(this.maxHistoryPoints).fill(null);
    this.historyHead = 0;
    this.historyCount = 0;
    this.lastSnapshotData = {
      totalRequests: 0,
      totalResponseTime: 0,
      totalErrors: 0,
      timestamp: Date.now(),
    };
    this.stats.totalErrors = 0;
    this.compressionTotals = {
      responses: 0,
      originalBytes: 0,
      compressedBytes: 0,
    };
    this.histogram.reset();
    this.currentLag = 0;
  }
}
