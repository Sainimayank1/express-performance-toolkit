import express from "express";
import request from "supertest";
import { performanceToolkit } from "../src/index";

describe("Integration Tests", () => {
  let app: express.Application;

  beforeEach(() => {
    app = express();

    const toolkit = performanceToolkit({
      cache: {
        enabled: true,
        ttl: 60000,
        exclude: ["/no-cache"],
      },
      compression: false,
      dashboard: {
        enabled: true,
        auth: null,
      },
      logging: {
        enabled: true,
        slowRequestThreshold: 100,
        console: false,
        captureBody: true,
      },
    });

    app.use(toolkit.middleware);

    app.get("/api/test", (_req, res) => {
      res.json({ message: "hello" });
    });

    app.get("/api/slow", (_req, res) => {
      setTimeout(() => {
        res.json({ message: "slow response" });
      }, 150);
    });

    app.get("/no-cache", (_req, res) => {
      res.json({ random: Math.random() });
    });

    app.post("/api/data", express.json(), (req, res) => {
      res.status(201).json({ received: req.body });
    });

    app.get("/api/error", (_req, res, next) => {
      next(new Error("Test error message"));
    });

    app.use((err: any, _req: any, res: any, _next: any) => {
      res.status(500).json({ error: err.message });
    });
  });

  describe("Cache Middleware", () => {
    it("should cache GET responses", async () => {
      // First request — cache miss
      const res1 = await request(app).get("/api/test");
      expect(res1.status).toBe(200);
      expect(res1.headers["x-cache"]).toBe("MISS");

      // Second request — cache hit
      const res2 = await request(app).get("/api/test");
      expect(res2.status).toBe(200);
      expect(res2.headers["x-cache"]).toBe("HIT");
      expect(res2.body).toEqual({ message: "hello" });
    });

    it("should not cache POST requests", async () => {
      const res = await request(app).post("/api/data").send({ name: "test" });
      expect(res.status).toBe(201);
      expect(res.headers["x-cache"]).toBeUndefined();
    });

    it("should respect exclude patterns", async () => {
      const res1 = await request(app).get("/no-cache");
      expect(res1.headers["x-cache"]).toBeUndefined();

      const res2 = await request(app).get("/no-cache");
      expect(res2.headers["x-cache"]).toBeUndefined();
    });
  });

  describe("Dashboard", () => {
    it("should redirect or serve dashboard HTML", async () => {
      // express.static without trailing slash redirects (301) to add the trailing slash
      const res = await request(app).get("/ept");
      expect([200, 301]).toContain(res.status);
    });

    it("should serve metrics JSON", async () => {
      // Make some requests first
      await request(app).get("/api/test");
      await request(app).get("/api/test");

      const res = await request(app).get("/ept/api/metrics");
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("totalRequests");
      expect(res.body).toHaveProperty("avgResponseTime");
      expect(res.body).toHaveProperty("slowRequests");
      expect(res.body).toHaveProperty("cacheHits");
      expect(res.body).toHaveProperty("recentLogs");
      expect(res.body.totalRequests).toBeGreaterThanOrEqual(2);
    });

    it("should reset metrics via POST", async () => {
      await request(app).get("/api/test");

      const resetRes = await request(app).post("/ept/api/reset");
      expect(resetRes.status).toBe(200);
      expect(resetRes.body.success).toBe(true);

      const metricsRes = await request(app).get("/ept/api/metrics");

      // Dashboard requests are now excluded from logging to prevent lags
      // So fetching metrics should not increment the request count
      expect(metricsRes.body.totalRequests).toBe(0);
    });
  });

  describe("Slow Request Detection", () => {
    it("should detect slow requests", async () => {
      await request(app).get("/api/slow");

      // Give on-finished time to fire
      await new Promise((r) => setTimeout(r, 50));

      const metricsRes = await request(app).get("/ept/api/metrics");
      expect(metricsRes.body.slowRequests).toBeGreaterThanOrEqual(1);
    });
  });

  describe("Body & Error Logging and SSE Streaming", () => {
    it("should capture request body and error details", async () => {
      // 1. Post request with body
      const bodyData = { foo: "bar", value: 42 };
      await request(app).post("/api/data").send(bodyData);

      // 2. Request that fails
      await request(app).get("/api/error");

      // Give on-finished time to fire
      await new Promise((r) => setTimeout(r, 50));

      const metricsRes = await request(app).get("/ept/api/metrics");
      const logs = metricsRes.body.recentLogs;

      // Find the POST log and verify body
      const postLog = logs.find((l: any) => l.method === "POST" && l.path === "/api/data");
      expect(postLog).toBeDefined();
      expect(postLog.body).toEqual(bodyData);

      // Find the error log and verify error
      const errorLog = logs.find((l: any) => l.method === "GET" && l.path === "/api/error");
      expect(errorLog).toBeDefined();
      expect(errorLog.error).toBeDefined();
      const errorMessage = typeof errorLog.error === "string" ? errorLog.error : errorLog.error.message;
      expect(errorMessage).toBe("Test error message");
    });

    it("should serve SSE stream endpoint with proper headers", async () => {
      const server = app.listen(0);
      const port = (server.address() as any).port;

      const res = await new Promise<any>((resolve, reject) => {
        const http = require("http");
        const req = http.get(`http://127.0.0.1:${port}/ept/api/logs/stream`, (res: any) => {
          resolve(res);
        });
        req.on("error", reject);
      });

      expect(res.headers["content-type"]).toBe("text/event-stream");
      expect(res.headers["cache-control"]).toBe("no-cache");
      expect(res.headers["connection"]).toBe("keep-alive");

      res.destroy();
      server.close();
    });

    it("should return 400 when file logging is not configured", async () => {
      const res = await request(app)
        .get("/ept/api/logs/download")
        .expect(400);
      expect(res.body.error).toContain("File logging is not configured");
    });

    it("should return 400 when logging is disabled", async () => {
      const disabledApp = express();
      const disabledToolkit = performanceToolkit({
        dashboard: { enabled: true, auth: null },
        logging: false,
      });
      disabledApp.use(disabledToolkit.middleware);

      const res = await request(disabledApp)
        .get("/ept/api/logs/download")
        .expect(400);
      expect(res.body.error).toContain("Logging is disabled");
    });

    it("should download active log file when configured and exists", async () => {
      const fs = require("fs");
      const path = require("path");
      const testLogFile = "tests-run.log";
      const resolvedPath = path.resolve(process.cwd(), testLogFile);

      if (fs.existsSync(resolvedPath)) {
        try { fs.unlinkSync(resolvedPath); } catch {}
      }

      const activeApp = express();
      const activeToolkit = performanceToolkit({
        dashboard: { enabled: true, auth: null },
        logging: {
          enabled: true,
          file: testLogFile,
          rotation: false,
        },
      });
      activeApp.use(activeToolkit.middleware);
      activeApp.get("/api/test", (_req, res) => res.send("ok"));

      await request(activeApp).get("/api/test");
      await new Promise((r) => setTimeout(r, 50));

      const res = await request(activeApp)
        .get("/ept/api/logs/download")
        .expect(200);

      expect(res.headers["content-type"]).toContain("text/plain");
      expect(res.headers["content-disposition"]).toContain("attachment");
      expect(res.headers["content-disposition"]).toContain(testLogFile);

      if (fs.existsSync(resolvedPath)) {
        try { fs.unlinkSync(resolvedPath); } catch {}
      }
    });
  });
});

describe("Toolkit composition", () => {
  const gzip = { "Accept-Encoding": "gzip" };

  it("an options object turns a feature on without enabled: true", async () => {
    const toolkit = performanceToolkit({
      cache: { ttl: 60_000 },
      rateLimit: { max: 1, windowMs: 60_000 },
      dashboard: false,
      logging: false,
    });
    const app = express();
    app.use(toolkit.middleware);
    app.get("/a", (_req, res) => {
      res.send("a");
    });

    expect(toolkit.cache).not.toBeNull();
    await request(app).get("/a").expect(200);
    await request(app).get("/a").expect(429);
    await toolkit.close();
  });

  it("answers health checks before caching, rate limiting and logging", async () => {
    const toolkit = performanceToolkit({
      cache: {},
      rateLimit: { max: 1, windowMs: 60_000 },
      logging: { console: false },
      health: true,
      dashboard: false,
    });
    const app = express();
    app.use(toolkit.middleware);

    for (let i = 0; i < 3; i++) {
      const res = await request(app).get("/health").expect(200);
      expect(res.headers["x-cache"]).toBeUndefined();
    }
    expect(toolkit.store.getMetrics().totalRequests).toBe(0);
    await toolkit.close();
  });

  it("tracks queries when the query helper runs without the logger", async () => {
    const toolkit = performanceToolkit({
      queryHelper: { threshold: 10 },
      logging: false,
      dashboard: false,
    });
    const app = express();
    app.use(toolkit.middleware);
    app.get("/q", (req, res) => {
      req.ept!.trackQuery("users");
      res.json({ queryCount: req.ept!.queryCount });
    });

    const res = await request(app).get("/q");
    expect(res.body.queryCount).toBe(1);
    await toolkit.close();
  });

  it("compresses cache hits and reports the cache size", async () => {
    const toolkit = performanceToolkit({
      cache: {},
      compression: { threshold: 0 },
      logging: false,
      dashboard: false,
    });
    const app = express();
    app.use(toolkit.middleware);
    app.get("/big", (_req, res) => {
      res.type("text").send("hello ".repeat(500));
    });

    const miss = await request(app).get("/big").set(gzip);
    const hit = await request(app).get("/big").set(gzip);
    expect(miss.headers["content-encoding"]).toBe("gzip");
    expect(hit.headers["x-cache"]).toBe("HIT");
    expect(hit.headers["content-encoding"]).toBe("gzip");
    expect(hit.text).toBe("hello ".repeat(500));
    expect(toolkit.store.getMetrics().cacheSize).toBe(1);
    await toolkit.close();
  });

  it("close() can be called more than once", async () => {
    const toolkit = performanceToolkit({ dashboard: false });
    await Promise.all([toolkit.close(), toolkit.close()]);
    await expect(toolkit.close()).resolves.toBeUndefined();
  });
});

describe("Dashboard routes", () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  function setup(extra: Record<string, unknown> = {}) {
    const toolkit = performanceToolkit({
      dashboard: { auth: null },
      logging: { console: false },
      ...extra,
    });
    const app = express();
    app.use(toolkit.middleware);
    return { app, toolkit };
  }

  it("returns a JSON 404 for unknown API paths", async () => {
    const { app, toolkit } = setup();
    const res = await request(app).get("/ept/api/nope").expect(404);
    expect(res.body).toEqual({ error: "Not found" });
    await toolkit.close();
  });

  it("compresses dashboard API responses", async () => {
    const { app, toolkit } = setup();
    app.get("/a", (_req, res) => {
      res.send("a");
    });
    for (let i = 0; i < 5; i++) await request(app).get("/a"); // fill recentLogs past 1KB
    const res = await request(app)
      .get("/ept/api/metrics")
      .set("Accept-Encoding", "gzip")
      .expect(200);
    expect(res.headers["content-encoding"]).toBe("gzip");
    // dashboard traffic stays out of the app's compression stats
    expect(toolkit.store.getMetrics().compressedEvents).toHaveLength(0);
    await toolkit.close();
  });

  it("downloads the plain log file when rotation is not set", async () => {
    const fs = require("fs");
    const os = require("os");
    const path = require("path");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ept-dl-"));
    const file = path.join(dir, "app.log");
    const today = new Date().toISOString().split("T")[0];
    fs.writeFileSync(file, "plain\n");
    fs.writeFileSync(path.join(dir, `app-${today}.log`), "dated\n");

    const { app, toolkit } = setup({ logging: { console: false, file } });
    const res = await request(app).get("/ept/api/logs/download").expect(200);
    expect(res.text).toBe("plain\n");

    await toolkit.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("Dashboard controls and settings", () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  it("clears the cache from the dashboard API", async () => {
    const toolkit = performanceToolkit({
      cache: {},
      dashboard: { auth: null },
      logging: false,
    });
    const app = express();
    app.use(toolkit.middleware);
    app.get("/c", (_req, res) => {
      res.send("c");
    });

    await request(app).get("/c");
    await new Promise((r) => setImmediate(r));
    expect(toolkit.store.getMetrics().cacheSize).toBe(1);

    await request(app).post("/ept/api/cache/clear").expect(200);
    expect(toolkit.store.getMetrics().cacheSize).toBe(0);
    const res = await request(app).get("/c");
    expect(res.headers["x-cache"]).toBe("MISS");
    await toolkit.close();
  });

  it("answers 409 when the cache is off, and 401 without a session", async () => {
    const off = performanceToolkit({ dashboard: { auth: null } });
    const offApp = express();
    offApp.use(off.middleware);
    await request(offApp).post("/ept/api/cache/clear").expect(409);
    await off.close();

    const locked = performanceToolkit({
      cache: {},
      dashboard: { auth: { username: "u", password: "p" } },
    });
    const lockedApp = express();
    lockedApp.use(locked.middleware);
    await request(lockedApp).post("/ept/api/cache/clear").expect(401);
    await locked.close();
  });

  it("reports effective settings without secrets", async () => {
    const toolkit = performanceToolkit({
      cache: {
        ttl: 5000,
        redis: {
          host: "127.0.0.1",
          port: 63790,
          password: "s3cret",
          disconnectTimeout: 10,
        },
      },
      rateLimit: { max: 50 },
      health: { path: "/ready", checks: { db: () => true } },
      dashboard: false,
      logging: { console: false, slowRequestThreshold: 300 },
    });
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { settings } = toolkit.store.getMetrics();
    expect(settings).toEqual({
      maxLogs: 1000,
      history: { intervalMs: 30000, maxPoints: 60 },
      slowRequestThreshold: 300,
      rateLimit: { max: 50, windowMs: 60000 },
      cache: { ttl: 5000, maxSize: 100, store: "redis" },
      compression: { threshold: 1024 },
      health: { path: "/ready", checks: ["db"] },
    });
    expect(JSON.stringify(settings)).not.toContain("s3cret");
    await toolkit.close();
    errorSpy.mockRestore();
  });

  it("records the latest health check result", async () => {
    const toolkit = performanceToolkit({
      health: { checks: { db: () => false } },
      dashboard: false,
      logging: false,
    });
    const app = express();
    app.use(toolkit.middleware);
    expect(toolkit.store.getMetrics().lastHealthCheck).toBeUndefined();
    await request(app).get("/health").expect(503);
    expect(toolkit.store.getMetrics().lastHealthCheck).toMatchObject({
      status: "error",
      statusCode: 503,
      checks: { db: "failed" },
    });
    await toolkit.close();
  });
});

describe("Route grouping for requests that skip routing", () => {
  it("files cache hits and rate-limited requests under the route pattern", async () => {
    const toolkit = performanceToolkit({
      cache: {},
      rateLimit: { max: 2, windowMs: 60000 },
      dashboard: false,
      logging: { console: false },
    });
    const app = express();
    app.use(toolkit.middleware);
    app.get("/items/:id", (req, res) => {
      res.json({ id: req.params.id });
    });

    await request(app).get("/items/7").expect(200); // miss, reaches the route
    await request(app).get("/items/7").expect(200); // cache hit
    await request(app).get("/items/7").expect(429); // blocked

    const { routes } = toolkit.store.getMetrics();
    expect(Object.keys(routes)).toEqual(["GET /items/:id"]);
    expect(routes["GET /items/:id"]).toMatchObject({
      count: 2,
      rateLimitHits: 1,
    });
    await toolkit.close();
  });
});
