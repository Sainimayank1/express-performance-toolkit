import { MetricsStore } from "../src/store";
import { LogEntry } from "../src/types";

describe("MetricsStore", () => {
  let store: MetricsStore;

  beforeEach(() => {
    store = new MetricsStore({ maxLogs: 5 });
  });

  function makeEntry(overrides: Partial<LogEntry> = {}): LogEntry {
    return {
      method: "GET",
      path: "/api/test",
      statusCode: 200,
      responseTime: 50,
      timestamp: Date.now(),
      bytesSent: 0,
      slow: false,
      cached: false,
      ...overrides,
    };
  }

  it("should add log entries and update aggregate stats", () => {
    store.recordLog(makeEntry({ responseTime: 100 }));
    store.recordLog(makeEntry({ responseTime: 200 }));

    const metrics = store.getMetrics();
    expect(metrics.totalRequests).toBe(2);
    expect(metrics.avgResponseTime).toBe(150);
  });

  it("should store body and error properties in log entries", () => {
    const body = { name: "John Doe", age: 30 };
    const error = { message: "Internal Server Error", name: "Error" };
    store.recordLog(makeEntry({ body, error }));

    const metrics = store.getMetrics();
    const lastLog = metrics.recentLogs[0];
    expect(lastLog.body).toEqual(body);
    expect(lastLog.error).toEqual(error);
  });

  it("should enforce ring buffer max size", () => {
    for (let i = 0; i < 10; i++) {
      store.recordLog(makeEntry({ responseTime: i * 10 }));
    }
    const metrics = store.getMetrics();
    expect(metrics.totalRequests).toBe(10);
    // Ring buffer should only keep last 5
    expect(metrics.recentLogs.length).toBeLessThanOrEqual(5);
  });

  it("should track status codes", () => {
    store.recordLog(makeEntry({ statusCode: 200 }));
    store.recordLog(makeEntry({ statusCode: 200 }));
    store.recordLog(makeEntry({ statusCode: 404 }));
    store.recordLog(makeEntry({ statusCode: 500 }));

    const metrics = store.getMetrics();
    expect(metrics.statusCodes[200]).toBe(2);
    expect(metrics.statusCodes[404]).toBe(1);
    expect(metrics.statusCodes[500]).toBe(1);
  });

  it("should track per-route stats", () => {
    store.recordLog(
      makeEntry({ method: "GET", path: "/api/users", responseTime: 100 }),
    );
    store.recordLog(
      makeEntry({ method: "GET", path: "/api/users", responseTime: 200 }),
    );

    const metrics = store.getMetrics();
    const route = metrics.routes["GET /api/users"];
    expect(route).toBeDefined();
    expect(route.count).toBe(2);
    expect(route.avgTime).toBe(150);
  });

  it("should track slow requests in route stats", () => {
    store.recordLog(makeEntry({ path: "/api/slow", slow: true }));

    const metrics = store.getMetrics();
    expect(metrics.slowRequests).toBe(1);
    expect(metrics.routes["GET /api/slow"].slowCount).toBe(1);
  });

  it("should track cache hits and misses", () => {
    store.recordCacheHit();
    store.recordCacheHit();
    store.recordCacheMiss();

    const metrics = store.getMetrics();
    expect(metrics.cacheHits).toBe(2);
    expect(metrics.cacheMisses).toBe(1);
    expect(metrics.cacheHitRate).toBe(67); // 2/3 = 66.7% → rounds to 67
  });

  it("should reset all metrics", () => {
    store.recordLog(makeEntry());
    store.recordCacheHit();
    store.recordSlowRequest();
    store.reset();

    const metrics = store.getMetrics();
    expect(metrics.totalRequests).toBe(0);
    expect(metrics.cacheHits).toBe(0);
    expect(metrics.slowRequests).toBe(0);
    expect(metrics.recentLogs.length).toBe(0);
  });

  it("should calculate cache hit rate as 0 when no cache activity", () => {
    const metrics = store.getMetrics();
    expect(metrics.cacheHitRate).toBe(0);
  });

  it("should track global and per-route high query requests (N+1)", () => {
    store.recordLog(makeEntry({ path: "/api/posts", highQueries: true }));
    const metrics = store.getMetrics();
    expect(metrics.highQueryRequests).toBe(1);
    expect(metrics.routes["GET /api/posts"].highQueryCount).toBe(1);
  });

  it("should expose event loop lag and memory usage", () => {
    const metrics = store.getMetrics();
    expect(typeof metrics.eventLoopLag).toBe("number");
    expect(metrics.memoryUsage).toBeDefined();
    expect(typeof metrics.memoryUsage.rss).toBe("number");
    expect(typeof metrics.memoryUsage.rss).toBe("number");
    expect(typeof metrics.memoryUsage.heapUsed).toBe("number");
  });

  describe("History Snapshots", () => {
    it("should initialize with an empty history", () => {
      const metrics = store.getMetrics();
      expect(metrics.history).toBeDefined();
      expect(metrics.history.length).toBe(0);
    });

    it("should capture snapshots and calculate deltas", () => {
      // 1. Initial snapshot
      store.takeSnapshot();

      // 2. Record some activity
      store.recordLog(makeEntry({ responseTime: 100 }));
      store.recordLog(makeEntry({ responseTime: 200 }));
      store.recordLog(makeEntry({ statusCode: 500 })); // 1 error

      // 3. Take second snapshot
      store.takeSnapshot();

      const metrics = store.getMetrics();
      expect(metrics.history.length).toBe(2);

      const lastPoint = metrics.history[1];
      expect(lastPoint.requests).toBe(3);
      expect(lastPoint.errors).toBe(1);
      expect(lastPoint.avgResponseTime).toBe(117); // (100+200+50)/3 = 350/3 = 116.66 -> 117
    });

    it("should respect maxHistoryPoints", () => {
      store = new MetricsStore({ maxHistoryPoints: 3 });
      store.takeSnapshot(); // 1
      store.takeSnapshot(); // 2
      store.takeSnapshot(); // 3
      store.takeSnapshot(); // 4 (should overwrite 1)

      const metrics = store.getMetrics();
      expect(metrics.history.length).toBe(3);
    });

    it("should reset history", () => {
      store.takeSnapshot();
      store.reset();
      const metrics = store.getMetrics();
      expect(metrics.history.length).toBe(0);
    });
  });
});

describe("MetricsStore route keys, gauges and reset", () => {
  let store: MetricsStore;
  beforeEach(() => {
    store = new MetricsStore();
  });
  afterEach(() => store.close());

  const entry = (overrides: Partial<LogEntry> = {}): LogEntry => ({
    method: "GET",
    path: "/a",
    statusCode: 200,
    responseTime: 5,
    timestamp: Date.now(),
    bytesSent: 10,
    slow: false,
    cached: false,
    ...overrides,
  });

  it("keys routes without the query string", () => {
    store.recordLog(entry({ path: "/search?q=1" }));
    store.recordLog(entry({ path: "/search?q=2" }));
    expect(Object.keys(store.getMetrics().routes)).toEqual(["GET /search"]);
  });

  it("buckets unmatched 404s into one route", () => {
    store.recordLog(entry({ path: "/wp-admin", statusCode: 404 }));
    store.recordLog(entry({ path: "/.env", statusCode: 404 }));
    expect(Object.keys(store.getMetrics().routes)).toEqual(["GET [unmatched]"]);
  });

  it("counts rate-limit hits without creating empty routes", () => {
    store.recordRateLimitHit("GET /x/1", "1.2.3.4", "GET", "/x/1");
    expect(store.getMetrics().routes).toEqual({});

    store.recordLog(entry({ path: "/x/1" }));
    store.recordRateLimitHit("GET /x/1", "1.2.3.4", "GET", "/x/1");
    const metrics = store.getMetrics();
    expect(metrics.routes["GET /x/1"].rateLimitHits).toBe(1);
    expect(metrics.rateLimitHits).toBe(2);
  });

  it("reports the cache size gauge and keeps it across reset", () => {
    store.setCacheSize(3);
    expect(store.getMetrics().cacheSize).toBe(3);
    store.reset();
    expect(store.getMetrics().cacheSize).toBe(3);
  });

  it("reset clears totalBytesSent", () => {
    store.recordLog(entry({ bytesSent: 500 }));
    store.reset();
    expect(store.getMetrics().totalBytesSent).toBe(0);
  });

  it("reports near-zero event loop lag when idle (not the 10ms resolution)", async () => {
    await new Promise((r) => setTimeout(r, 250));
    (store as any).sampleEventLoopLag();
    expect(store.getMetrics().eventLoopLag).toBeLessThan(8);
  });
});

describe("MetricsStore error, latency, compression and CPU metrics", () => {
  let store: MetricsStore;
  beforeEach(() => {
    store = new MetricsStore();
  });
  afterEach(() => store.close());

  const entry = (overrides: Partial<LogEntry> = {}): LogEntry => ({
    method: "GET",
    path: "/a",
    statusCode: 200,
    responseTime: 5,
    timestamp: Date.now(),
    bytesSent: 10,
    slow: false,
    cached: false,
    ...overrides,
  });

  it("counts errors overall and per route", () => {
    store.recordLog(entry({ statusCode: 200 }));
    store.recordLog(entry({ statusCode: 500 }));
    store.recordLog(entry({ statusCode: 200 }));
    const metrics = store.getMetrics();
    expect(metrics.totalErrors).toBe(1);
    expect(metrics.errorRate).toBe(33.3);
    expect(metrics.routes["GET /a"].errorCount).toBe(1);
  });

  it("computes nearest-rank response time percentiles", () => {
    expect(store.getMetrics().responseTimePercentiles).toEqual({
      p50: 0,
      p95: 0,
      p99: 0,
      sampleSize: 0,
    });
    for (let ms = 100; ms >= 1; ms--) {
      store.recordLog(entry({ responseTime: ms }));
    }
    expect(store.getMetrics().responseTimePercentiles).toEqual({
      p50: 50,
      p95: 95,
      p99: 99,
      sampleSize: 100,
    });
  });

  it("totals compression beyond the 100-event list, and resets them", () => {
    for (let i = 0; i < 150; i++)
      store.recordCompression("/a", "GET", 1000, 250);
    const { compression, compressedEvents } = store.getMetrics();
    expect(compressedEvents).toHaveLength(100);
    expect(compression).toEqual({
      responses: 150,
      originalBytes: 150_000,
      compressedBytes: 37_500,
      bytesSaved: 112_500,
      ratio: 75,
    });
    store.reset();
    expect(store.getMetrics().compression?.responses).toBe(0);
  });

  it("reports this process's CPU use", () => {
    const end = Date.now() + 200;
    while (Date.now() < end); // keep the CPU busy
    (store as any).calculateCpuUsage();
    const { cpuUsage } = store.getMetrics();
    expect(cpuUsage.user + cpuUsage.system).toBeGreaterThan(20);
  });

  it("omits feature flags when used outside performanceToolkit()", () => {
    expect(store.getMetrics().features).toBeUndefined();
  });
});

describe("MetricsStore log ids", () => {
  it("gives every log a unique id that keeps counting across resets", () => {
    const store = new MetricsStore();
    const log = () =>
      store.recordLog({
        method: "GET",
        path: "/a",
        statusCode: 200,
        responseTime: 1,
        timestamp: 1000, // same millisecond on purpose
        bytesSent: 0,
        slow: false,
        cached: false,
      });
    log();
    log();
    store.reset();
    log();
    expect(store.getMetrics().recentLogs.map((l) => l.id)).toEqual([3]);
    expect(store.getMetrics().startTime).toBeLessThanOrEqual(Date.now());
    store.close();
  });
});
