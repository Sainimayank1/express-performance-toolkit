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
