import express from "express";
import request from "supertest";
import { performanceToolkit } from "../src";

describe("Health Check Endpoint", () => {
  let app: express.Application;

  beforeEach(() => {
    app = express();
    const toolkit = performanceToolkit({
      logging: false,
      // health is enabled by default at /health (top-level, not under dashboard)
      dashboard: {
        enabled: true,
        auth: { username: "admin", password: "password" },
      },
    });
    app.use(toolkit.middleware);
  });

  it("should return 200 OK and health info at /health", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty("status", "ok");
    expect(response.body).toHaveProperty("uptime");
    expect(response.body).toHaveProperty("timestamp");
    expect(response.body).toHaveProperty("memory");
    expect(response.body.memory).toHaveProperty("pressure");
    expect(response.body).toHaveProperty("eventLoopLag");
  });

  it("should be accessible even when dashboard auth is enabled", async () => {
    // Dashboard API metrics should still require auth
    const dashResponse = await request(app).get("/ept/api/metrics");
    expect(dashResponse.status).toBe(401);

    // Health check is public and top-level — NOT behind dashboard auth
    const healthResponse = await request(app).get("/health");
    expect(healthResponse.status).toBe(200);
  });

  it("should be accessible at a custom absolute path", async () => {
    const customApp = express();
    const toolkit = performanceToolkit({
      logging: false,
      dashboard: { enabled: true },
      health: { path: "/status" },
    });
    customApp.use(toolkit.middleware);

    const response = await request(customApp).get("/status");
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");

    // Old path should 404
    const oldPath = await request(customApp).get("/health");
    expect(oldPath.status).toBe(404);
  });

  it("should return 404 if disabled", async () => {
    const disabledApp = express();
    const toolkit = performanceToolkit({
      logging: false,
      dashboard: { enabled: true },
      health: { enabled: false },
    });
    disabledApp.use(toolkit.middleware);

    const response = await request(disabledApp).get("/health");
    expect(response.status).toBe(404);
  });

  it("should be fully disabled when health: false is passed", async () => {
    const disabledApp = express();
    const toolkit = performanceToolkit({
      logging: false,
      health: false,
    });
    disabledApp.use(toolkit.middleware);

    const response = await request(disabledApp).get("/health");
    expect(response.status).toBe(404);
  });

  it("should work with health: true (shorthand for defaults)", async () => {
    const shortApp = express();
    const toolkit = performanceToolkit({
      logging: false,
      health: true,
    });
    shortApp.use(toolkit.middleware);

    const response = await request(shortApp).get("/health");
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
  });
});

describe("Health readiness checks", () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  function appWith(health: Record<string, unknown>) {
    const toolkit = performanceToolkit({
      logging: false,
      dashboard: false,
      health,
    });
    const app = express();
    app.use(toolkit.middleware);
    return { app, toolkit };
  }

  it("returns 200 with each check's result when all pass", async () => {
    const { app, toolkit } = appWith({
      checks: { db: async () => {}, cache: () => true },
    });
    const res = await request(app).get("/health").expect(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.checks).toEqual({ db: "ok", cache: "ok" });
    await toolkit.close();
  });

  it("returns 503 when a check throws, rejects or returns false, without exposing the error", async () => {
    const { app, toolkit } = appWith({
      checks: {
        db: async () => {
          throw new Error("password=hunter2 rejected");
        },
        queue: () => false,
        ok: () => undefined,
      },
    });
    const res = await request(app).get("/health").expect(503);
    expect(res.body.status).toBe("error");
    expect(res.body.checks).toEqual({
      db: "failed",
      queue: "failed",
      ok: "ok",
    });
    expect(JSON.stringify(res.body)).not.toContain("hunter2");
    await toolkit.close();
  });

  it("fails a check that exceeds timeoutMs", async () => {
    const { app, toolkit } = appWith({
      timeoutMs: 50,
      checks: { slow: () => new Promise(() => {}) },
    });
    const started = Date.now();
    const res = await request(app).get("/health").expect(503);
    expect(res.body.checks.slow).toBe("failed");
    expect(Date.now() - started).toBeLessThan(1000);
    await toolkit.close();
  });

  it("logs a failing check once until it recovers", async () => {
    let up = false;
    const { app, toolkit } = appWith({
      checks: {
        db: () => {
          if (!up) throw new Error("down");
        },
      },
    });
    await request(app).get("/health").expect(503);
    await request(app).get("/health").expect(503);
    expect(warn).toHaveBeenCalledTimes(1);

    up = true;
    await request(app).get("/health").expect(200);
    up = false;
    await request(app).get("/health").expect(503);
    expect(warn).toHaveBeenCalledTimes(2);
    await toolkit.close();
  });
});

describe("Feature flags in metrics", () => {
  it("reports which features are on", async () => {
    const toolkit = performanceToolkit({
      cache: true,
      logging: false,
      dashboard: false,
    });
    expect(toolkit.store.getMetrics().features).toEqual({
      cache: true,
      compression: true,
      logging: false,
      rateLimit: false,
      queryHelper: false,
      tracing: true,
      health: true,
      alerts: false,
      history: true,
    });
    await toolkit.close();
  });
});
