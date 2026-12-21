import { fDuration } from "./utils/format";

// Mirrors the server's Metrics type (src/types.ts). Optional fields are absent
// on older servers or when the feature behind them is off.

export interface RouteStats {
  count: number;
  totalTime: number;
  slowCount: number;
  highQueryCount: number;
  rateLimitHits: number;
  avgTime: number;
  totalBytes: number;
  avgSize: number;
  errorCount?: number;
}

export interface BlockedEvent {
  ip: string;
  path: string;
  timestamp: number;
  method: string;
  requestId?: string;
}

export interface CompressedEvent {
  path: string;
  method: string;
  originalSize: number;
  compressedSize: number;
  ratio: number;
  timestamp: number;
}

export interface LogEntry {
  id?: number;
  method: string;
  path: string;
  routePattern?: string;
  statusCode: number;
  responseTime: number;
  timestamp: number;
  bytesSent: number;
  slow: boolean;
  cached: boolean;
  queryCount?: number;
  highQueries?: boolean;
  requestId?: string;
  userAgent?: string;
  ip?: string;
  body?: unknown;
  error?: { message?: string; stack?: string; body?: unknown } | string;
}

export interface Insight {
  type: "info" | "warning" | "error";
  key: string;
  title: string;
  message: string;
  action?: string;
  detail?: string;
}

export interface HistoryPoint {
  timestamp: number;
  requests: number;
  avgResponseTime: number;
  cpuPercent: number;
  memoryUsed: number;
  errors: number;
  eventLoopLag: number;
}

export interface FeatureFlags {
  cache: boolean;
  compression: boolean;
  logging: boolean;
  rateLimit: boolean;
  queryHelper: boolean;
  tracing: boolean;
  health: boolean;
  alerts: boolean;
  history: boolean;
}

export interface ToolkitSettings {
  maxLogs: number;
  history: { intervalMs: number; maxPoints: number };
  slowRequestThreshold?: number;
  rateLimit?: { max: number; windowMs: number };
  cache?: { ttl: number; maxSize: number; store: "memory" | "redis" };
  compression?: { threshold: number };
  health?: { path: string; checks: string[] };
}

export interface Metrics {
  uptime: number;
  startTime?: number;
  totalRequests: number;
  avgResponseTime: number;
  slowRequests: number;
  highQueryRequests: number;
  rateLimitHits: number;
  cacheHits: number;
  cacheMisses: number;
  cacheHitRate: number;
  cacheSize: number;
  totalBytesSent: number;
  avgResponseSize: number;
  insights: Insight[];
  eventLoopLag: number;
  memoryUsage: {
    rss: number;
    heapTotal: number;
    heapUsed: number;
    heapLimit: number;
    external: number;
  };
  statusCodes: Record<string, number>;
  routes: Record<string, RouteStats>;
  recentLogs: LogEntry[];
  blockedEvents: BlockedEvent[];
  compressedEvents: CompressedEvent[];
  history: HistoryPoint[];
  systemInfo: {
    nodeVersion: string;
    platform: string;
    arch: string;
    cpus: number;
    hostname: string;
    totalMemory: number;
    freeMemory: number;
    processId: number;
    uptimeFormatted: string;
  };
  cpuUsage: { user: number; system: number; percent: number };
  loggingInfo?: { enabled: boolean; fileEnabled: boolean; fileName?: string };
  totalErrors?: number;
  errorRate?: number;
  responseTimePercentiles?: {
    p50: number;
    p95: number;
    p99: number;
    sampleSize: number;
  };
  compression?: {
    responses: number;
    originalBytes: number;
    compressedBytes: number;
    bytesSaved: number;
    ratio: number;
  };
  features?: FeatureFlags;
  settings?: ToolkitSettings;
  lastHealthCheck?: {
    status: "ok" | "error";
    statusCode: number;
    checks: Record<string, "ok" | "failed">;
    timestamp: number;
  };
}

export class ApiError extends Error {
  status: number;
  retryAfter?: number;
  constructor(status: number, message: string, retryAfter?: number) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/** Called on any 401, so the app can show the sign-in screen. */
let onUnauthorized: () => void = () => {};
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};

/** Fetch a dashboard API path (relative to the dashboard) as JSON. */
export async function api<T>(
  path: string,
  init?: { method?: string; body?: unknown },
): Promise<T> {
  const res = await fetch(`./api/${path}`, {
    method: init?.method ?? "GET",
    credentials: "same-origin",
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== "login") onUnauthorized();
    const retry = Number(res.headers.get("Retry-After")) || undefined;
    throw new ApiError(
      res.status,
      data.message || data.error || `Request failed (${res.status})`,
      retry,
    );
  }
  return data as T;
}

/** How much time the history charts span, e.g. "30m 0s". */
export function historyWindow(m: Metrics): string {
  const s = m.settings?.history;
  return s ? fDuration(s.intervalMs * s.maxPoints) : "30m";
}

export const isFeatureOn = (m: Metrics, f: keyof FeatureFlags) =>
  // Servers older than 4.0 send no flags; treat everything as on there.
  m.features ? m.features[f] : true;
