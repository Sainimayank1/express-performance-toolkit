import { analyzeMetrics } from "../src/tools/analyzer";
import { Metrics, Insight } from "../src/types";

describe("Smart Insights Engine", () => {
  const mockMetrics: Metrics = {
    uptime: 1000,
    totalRequests: 10,
    avgResponseTime: 100,
    slowRequests: 0,
    highQueryRequests: 0,
    rateLimitHits: 0,
    cacheHits: 0,
    cacheMisses: 10,
    cacheHitRate: 0,
    cacheSize: 0,
    totalBytesSent: 1000,
    avgResponseSize: 100,
    insights: [],
    eventLoopLag: 10,
    memoryUsage: {
      rss: 100,
      heapTotal: 200,
      heapUsed: 50,
      heapLimit: 1000,
      external: 10,
    },
    systemInfo: {
      nodeVersion: "v20.0.0",
      platform: "darwin",
      arch: "arm64",
      cpus: 8,
      hostname: "test-host",
      totalMemory: 16 * 1024 * 1024 * 1024,
      freeMemory: 8 * 1024 * 1024 * 1024,
      processId: 12345,
      uptimeFormatted: "0s",
    },
    cpuUsage: {
      user: 0,
      system: 0,
      percent: 0,
    },
    statusCodes: { 200: 10 },
    routes: {},
    recentLogs: [],
    blockedEvents: [],
    compressedEvents: [],
    history: [],
  };

  it("should suggest caching for slow routes", () => {
    const metrics: Metrics = {
      ...mockMetrics,
      routes: {
        "GET /api/slow": {
          count: 10,
          totalTime: 8000,
          avgTime: 800,
          slowCount: 10,
          highQueryCount: 0,
          rateLimitHits: 0,
          totalBytes: 1000,
          avgSize: 100,
        },
      },
    };

    const insights = analyzeMetrics(metrics);
    expect(
      insights.some((i: Insight) => i.title.includes("Caching Opportunity")),
    ).toBe(true);
  });

  it("should warn about N+1 queries", () => {
    const metrics: Metrics = {
      ...mockMetrics,
      routes: {
        "GET /api/n-plus-one": {
          count: 10,
          totalTime: 1000,
          avgTime: 100,
          slowCount: 0,
          highQueryCount: 8, // 80%
          rateLimitHits: 0,
          totalBytes: 1000,
          avgSize: 100,
        },
      },
    };

    const insights = analyzeMetrics(metrics);
    expect(insights.some((i: Insight) => i.title.includes("N+1 Query"))).toBe(
      true,
    );
  });

  it("should warn about heavy payloads", () => {
    const metrics: Metrics = {
      ...mockMetrics,
      routes: {
        "GET /api/heavy": {
          count: 10,
          totalTime: 1000,
          avgTime: 100,
          slowCount: 0,
          highQueryCount: 0,
          rateLimitHits: 0,
          totalBytes: 20 * 1024 * 1024,
          avgSize: 2 * 1024 * 1024, // 2MB
        },
      },
    };

    const insights = analyzeMetrics(metrics);
    expect(
      insights.some((i: Insight) => i.title.includes("Heavy Payload")),
    ).toBe(true);
  });

  it("should warn about event loop lag", () => {
    const metrics: Metrics = {
      ...mockMetrics,
      eventLoopLag: 150,
    };

    const insights = analyzeMetrics(metrics);
    expect(
      insights.some((i: Insight) => i.title.includes("Event Loop Lagging")),
    ).toBe(true);
  });

  it("should warn about low cache hit rate", () => {
    const metrics: Metrics = {
      ...mockMetrics,
      cacheHits: 5,
      cacheMisses: 95,
      cacheHitRate: 5,
    };

    const insights = analyzeMetrics(metrics);
    expect(
      insights.some((i: Insight) => i.title.includes("Low Cache Hit Rate")),
    ).toBe(true);
  });
  it("computes block rate over all attempts (never Infinity)", () => {
    const metrics: Metrics = {
      ...mockMetrics,
      routes: {
        "GET /api/blocked": {
          count: 0,
          totalTime: 0,
          avgTime: 0,
          slowCount: 0,
          highQueryCount: 0,
          rateLimitHits: 5,
          totalBytes: 0,
          avgSize: 0,
        },
      },
    };

    const insight = analyzeMetrics(metrics).find((i: Insight) =>
      i.title.includes("Rate Limiting"),
    );
    expect(insight?.message).toContain("(100%)");
  });

  it("points N+1 advice at req.ept.trackQuery()", () => {
    const metrics: Metrics = {
      ...mockMetrics,
      routes: {
        "GET /api/n-plus-one": {
          count: 10,
          totalTime: 1000,
          avgTime: 100,
          slowCount: 0,
          highQueryCount: 10,
          rateLimitHits: 0,
          totalBytes: 1000,
          avgSize: 100,
        },
      },
    };
    const detail = analyzeMetrics(metrics)
      .map((i: Insight) => i.detail)
      .join("\n");
    expect(detail).toContain("req.ept.trackQuery()");
    expect(detail).not.toContain("perfToolkit");
  });
});
