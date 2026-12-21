import { PrometheusExporter } from "../src/tools/exporter";
import { Metrics } from "../src/types";

describe("PrometheusExporter", () => {
  let exporter: PrometheusExporter;

  beforeEach(() => {
    exporter = new PrometheusExporter();
  });

  const mockMetrics: Metrics = {
    uptime: 60000,
    totalRequests: 100,
    avgResponseTime: 50,
    slowRequests: 5,
    highQueryRequests: 2,
    rateLimitHits: 1,
    cacheHits: 40,
    cacheMisses: 60,
    cacheHitRate: 40,
    cacheSize: 10,
    totalBytesSent: 50000,
    avgResponseSize: 500,
    eventLoopLag: 10,
    memoryUsage: {
      rss: 1000000,
      heapTotal: 800000,
      heapUsed: 400000,
      heapLimit: 1200000,
      external: 100000,
    },
    cpuUsage: {
      user: 0,
      system: 0,
      percent: 15,
    },
    statusCodes: {
      200: 90,
      404: 10,
    },
    routes: {
      "GET /api/users": {
        count: 50,
        totalTime: 2500,
        slowCount: 2,
        highQueryCount: 1,
        rateLimitHits: 0,
        avgTime: 50,
        totalBytes: 25000,
        avgSize: 500,
      },
    },
    insights: [],
    recentLogs: [],
    blockedEvents: [],
    compressedEvents: [],
    systemInfo: {
      nodeVersion: "v18.0.0",
      platform: "linux",
      arch: "x64",
      cpus: 4,
      hostname: "test-host",
      totalMemory: 8000000,
      freeMemory: 4000000,
      processId: 1234,
      uptimeFormatted: "1m",
    },
    history: [],
  };

  it("should export system metrics correctly", () => {
    const result = exporter.export(mockMetrics);
    expect(result).toContain(
      "# HELP ept_uptime_seconds Uptime of the process in seconds",
    );
    expect(result).toContain("# TYPE ept_uptime_seconds gauge");
    expect(result).toContain("ept_uptime_seconds 60");

    expect(result).toContain("ept_total_requests_total 100");
    expect(result).toContain("ept_response_time_seconds_avg 0.05");
  });

  it("should export memory and cpu metrics", () => {
    const result = exporter.export(mockMetrics);

    expect(result).toContain("ept_memory_rss_bytes 1000000");
    expect(result).toContain("ept_memory_heap_used_bytes 400000");
    expect(result).toContain("ept_cpu_usage_percent 15");
  });

  it("should export status codes with labels", () => {
    const result = exporter.export(mockMetrics);

    expect(result).toContain('ept_status_codes_total{code="200"} 90');
    expect(result).toContain('ept_status_codes_total{code="404"} 10');
  });

  it("should export per-route stats with labels", () => {
    const result = exporter.export(mockMetrics);
    expect(result).toContain(
      'ept_route_requests_total{method="GET",route="/api/users"} 50',
    );
    expect(result).toContain(
      'ept_route_response_time_seconds_avg{method="GET",route="/api/users"} 0.05',
    );
  });

  it("should use custom prefix", () => {
    const customExporter = new PrometheusExporter({ prefix: "myapp_" });
    const result = customExporter.export(mockMetrics);

    expect(result).toContain("myapp_uptime_seconds 60");
  });
});

describe("PrometheusExporter format", () => {
  const base = {
    statusCodes: {},
    memoryUsage: { rss: 0, heapTotal: 0, heapUsed: 0, heapLimit: 0 },
    cpuUsage: { user: 0, system: 0, percent: 0 },
  } as unknown as Metrics;
  const route = {
    count: 1,
    totalTime: 1,
    avgTime: 1,
    slowCount: 0,
    highQueryCount: 0,
    rateLimitHits: 0,
    totalBytes: 0,
    avgSize: 0,
  };

  it("keeps each metric family's samples together", () => {
    const text = new PrometheusExporter().export({
      ...base,
      routes: { "GET /a": route, "GET /b": route },
    });
    // Within a family, every sample line must share the family's name.
    let family = "";
    for (const line of text.trim().split("\n")) {
      const type = line.match(/^# TYPE (\S+)/);
      if (type) family = type[1];
      else if (!line.startsWith("#"))
        expect(line.split(/[{ ]/)[0]).toBe(family);
    }
  });

  it("escapes label values", () => {
    const text = new PrometheusExporter().export({
      ...base,
      routes: { 'GET /a"b\\c\nd': route },
    });
    expect(text).toContain('route="/a\\"b\\\\c\\nd"');
  });
});
