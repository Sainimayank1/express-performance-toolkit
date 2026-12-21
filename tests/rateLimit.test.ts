import request from "supertest";
import express from "express";
import { performanceToolkit } from "../src/index";

describe("Smart Rate Limiter", () => {
  it("should allow requests within the limit", async () => {
    const app = express();
    const toolkit = performanceToolkit({
      rateLimit: {
        enabled: true,
        windowMs: 1000,
        max: 3,
      },
    });

    app.use(toolkit.middleware);
    app.get("/api", (req, res) => {
      res.send("OK");
    });

    await request(app).get("/api").expect(200);
    await request(app).get("/api").expect(200);
    await request(app).get("/api").expect(200);
  });

  it("should return 429 and increment rateLimitHits on exceeding max", async () => {
    const app = express();
    const toolkit = performanceToolkit({
      rateLimit: {
        enabled: true,
        windowMs: 5000, // 5 seconds
        max: 2,
        message: "Rate limit exceeded",
      },
    });

    app.use(toolkit.middleware);
    app.get("/api", (req, res) => {
      res.send("OK");
    });

    // 1st request
    await request(app).get("/api").expect(200);
    // 2nd request
    await request(app).get("/api").expect(200);
    // 3rd request (exceeds max of 2)
    const res = await request(app).get("/api").expect(429);

    expect(res.text).toBe("Rate limit exceeded");
    expect(res.headers["retry-after"]).toBeDefined();
  });

  it("should skip OPTIONS requests by default", async () => {
    const app = express();
    const toolkit = performanceToolkit({
      rateLimit: {
        enabled: true,
        windowMs: 1000,
        max: 1,
      },
    });

    app.use(toolkit.middleware);
    app.options("/api", (req, res) => {
      res.send("OK");
    });
    app.get("/api", (req, res) => {
      res.send("OK");
    });

    // 1st OPTIONS request - should be allowed
    await request(app).options("/api").expect(200);
    // 2nd OPTIONS request - should still be allowed (skip logic)
    await request(app).options("/api").expect(200);
    // 1st GET request - should be allowed
    await request(app).get("/api").expect(200);
    // 2nd GET request - should be blocked (max: 1)
    await request(app).get("/api").expect(429);
  });

  it("should only rate limit specified methods", async () => {
    const app = express();
    const toolkit = performanceToolkit({
      rateLimit: {
        enabled: true,
        windowMs: 1000,
        max: 1,
        methods: ["POST"],
      },
    });

    app.use(toolkit.middleware);
    app.get("/api", (req, res) => {
      res.send("GET OK");
    });
    app.post("/api", (req, res) => {
      res.send("POST OK");
    });

    // GET requests should not be limited
    await request(app).get("/api").expect(200);
    await request(app).get("/api").expect(200);

    // 1st POST request - should be allowed
    await request(app).post("/api").expect(200);
    // 2nd POST request - should be blocked
    await request(app).post("/api").expect(429);
  });

  it("should exclude paths from rate limiting", async () => {
    const app = express();
    const toolkit = performanceToolkit({
      rateLimit: {
        enabled: true,
        windowMs: 5000,
        max: 1,
        exclude: ["/health"],
      },
    });

    app.use(toolkit.middleware);
    app.get("/health", (req, res) => {
      res.send("OK");
    });
    app.get("/api", (req, res) => {
      res.send("OK");
    });

    // Excluded path should never be rate limited
    await request(app).get("/health").expect(200);
    await request(app).get("/health").expect(200);
    await request(app).get("/health").expect(200);

    // Regular path should be limited
    await request(app).get("/api").expect(200);
    await request(app).get("/api").expect(429);
  });

  it("should include rate limit headers in response", async () => {
    const app = express();
    const toolkit = performanceToolkit({
      rateLimit: {
        enabled: true,
        windowMs: 5000,
        max: 5,
      },
    });

    app.use(toolkit.middleware);
    app.get("/api", (req, res) => {
      res.send("OK");
    });

    const res = await request(app).get("/api").expect(200);

    expect(res.headers["x-ratelimit-limit"]).toBe("5");
    expect(res.headers["x-ratelimit-remaining"]).toBeDefined();
    expect(res.headers["x-ratelimit-reset"]).toBeDefined();
  });

  it("excludes a path and its sub-paths, not paths that share a prefix", async () => {
    const app = express();
    const toolkit = performanceToolkit({
      rateLimit: { windowMs: 60_000, max: 1, exclude: ["/api"] },
      dashboard: false,
    });
    app.use(toolkit.middleware);
    // A catch-all that works on Express 4 and 5 (5 rejects the "*" path).
    app.use((_req, res) => {
      res.send("OK");
    });

    await request(app).get("/api/a").expect(200);
    await request(app).get("/api/b").expect(200);
    await request(app).get("/apiv2").expect(200); // first counted request
    await request(app).get("/apiv2").expect(429);
    await toolkit.close();
  });

  it("fails open quickly when Redis is unreachable, and close() releases it", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const toolkit = performanceToolkit({
      rateLimit: {
        enabled: true,
        windowMs: 1000,
        max: 10,
        // Nothing listens here. disconnectTimeout: ioredis otherwise keeps a
        // 2s timer after closing a failed socket, which delays Jest's exit.
        redis: { host: "127.0.0.1", port: 63790, disconnectTimeout: 10 },
      },
      dashboard: false,
    });
    const app = express();
    app.use(toolkit.middleware);
    app.get("/api", (_req, res) => {
      res.send("OK");
    });

    try {
      const started = Date.now();
      await request(app).get("/api").expect(200);
      await request(app).get("/api").expect(200);
      expect(Date.now() - started).toBeLessThan(1000);

      const failures = errorSpy.mock.calls.filter(([msg]) =>
        String(msg).includes("Rate limit check failed"),
      );
      expect(failures).toHaveLength(1); // throttled, not once per request
    } finally {
      await toolkit.close();
      errorSpy.mockRestore();
    }
  });
});
