import { useState, useEffect } from "react";

export interface RouteStats {
  count: number;
  totalTime: number;
  slowCount: number;
  highQueryCount: number;
  rateLimitHits: number;
  avgTime: number;
  totalBytes: number;
  avgSize: number;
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
  method: string;
  path: string;
  statusCode: number;
  responseTime: number;
  timestamp: number;
  slow: boolean;
  cached: boolean;
  queryCount?: number;
  highQueries?: boolean;
  requestId?: string;
  userAgent?: string;
  ip?: string;
  body?: any;
  error?: any;
}

export interface Insight {
  type: "info" | "warning" | "error";
  key: string;
  title: string;
  message: string;
  action?: string;
  detail?: string;
}

export interface HistoryData {
  timestamp: number;
  requests: number;
  avgResponseTime: number;
  cpuPercent: number;
  memoryUsed: number;
  errors: number;
  eventLoopLag: number;
}

export interface MetricsData {
  uptime: number;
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
  cpuUsage: {
    user: number;
    system: number;
    percent: number;
  };
  statusCodes: Record<number, number>;
  routes: Record<string, RouteStats>;
  recentLogs: LogEntry[];
  blockedEvents: BlockedEvent[];
  compressedEvents: CompressedEvent[];
  history: HistoryData[];
  loggingInfo?: {
    enabled: boolean;
    fileEnabled: boolean;
    fileName?: string;
  };
}

export function useMetrics(enabled: boolean = true) {
  const [data, setData] = useState<MetricsData | null>(null);
  const [history, setHistory] = useState<HistoryData[]>([]);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!enabled) return;

    let mounted = true;

    const fetchMetrics = async () => {
      try {
        const response = await fetch("./api/metrics");
        if (!response.ok) {
          if (response.status === 401) {
            throw new Error("unauthorized");
          }
          throw new Error("Failed to fetch metrics");
        }
        const metrics: MetricsData = await response.json();

        if (mounted) {
          setData(metrics);
          setError(null);

          setHistory(metrics.history || []);
        }
      } catch (e: unknown) {
        if (mounted) {
          const errorObj = e instanceof Error ? e : new Error(String(e));
          setError(errorObj);
        }
      }
    };

    fetchMetrics();
    const id = setInterval(fetchMetrics, 3000);
    return () => {
      mounted = false;
      clearInterval(id);
    };
  }, [enabled]);

  return { data, history, error };
}
