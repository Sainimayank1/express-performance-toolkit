import express from "express";
import request from "supertest";
import { performanceToolkit } from "../src/index";

describe("Tracing Middleware", () => {
  it("should inject x-request-id by default", async () => {
    const app = express();
    const toolkit = performanceToolkit({
      tracing: true,
      logging: false,
    });
    app.use(toolkit.middleware);
    app.get("/test", (req, res) => {
      res.json({ requestId: req.ept?.requestId });
    });

    const response = await request(app).get("/test");
    expect(response.headers["x-request-id"]).toBeDefined();
    expect(response.body.requestId).toBe(response.headers["x-request-id"]);
    expect(response.headers["x-request-id"]).toMatch(/^req_[a-z0-9]+$/);
  });

  it("should use custom header name", async () => {
    const app = express();
    const toolkit = performanceToolkit({
      tracing: { headerName: "x-correlation-id" },
      logging: false,
    });
    app.use(toolkit.middleware);
    app.get("/test", (req, res) => {
      res.json({ requestId: req.ept?.requestId });
    });

    const response = await request(app).get("/test");
    expect(response.headers["x-correlation-id"]).toBeDefined();
    expect(response.body.requestId).toBe(response.headers["x-correlation-id"]);
  });

  it("should propagate incoming request id", async () => {
    const app = express();
    const toolkit = performanceToolkit({
      tracing: true,
      logging: false,
    });
    app.use(toolkit.middleware);
    app.get("/test", (req, res) => {
      res.json({ requestId: req.ept?.requestId });
    });

    const incomingId = "incoming-123";
    const response = await request(app)
      .get("/test")
      .set("x-request-id", incomingId);

    expect(response.headers["x-request-id"]).toBe(incomingId);
    expect(response.body.requestId).toBe(incomingId);
  });

  it.each([
    ["too long", "a".repeat(129)],
    ["containing spaces", "id with spaces"],
    ["containing markup", "<script>x</script>"],
  ])("should replace an incoming request id %s", async (_label, badId) => {
    const app = express();
    app.use(
      performanceToolkit({ logging: false, dashboard: false }).middleware,
    );
    app.get("/test", (req, res) => {
      res.json({ requestId: req.ept?.requestId });
    });

    const response = await request(app).get("/test").set("x-request-id", badId);
    expect(response.headers["x-request-id"]).toMatch(/^req_[a-f0-9]{32}$/);
    expect(response.body.requestId).not.toBe(badId);
  });

  it("should match a configured header name regardless of case", async () => {
    const app = express();
    app.use(
      performanceToolkit({
        tracing: { headerName: "X-Correlation-ID" },
        logging: false,
        dashboard: false,
      }).middleware,
    );
    app.get("/test", (req, res) => {
      res.json({ requestId: req.ept?.requestId });
    });

    const response = await request(app)
      .get("/test")
      .set("x-correlation-id", "abc-123");
    expect(response.body.requestId).toBe("abc-123");
    expect(response.headers["x-correlation-id"]).toBe("abc-123");
  });

  it("should work when tracing is disabled", async () => {
    const app = express();
    const toolkit = performanceToolkit({
      tracing: false,
      logging: false,
    });
    app.use(toolkit.middleware);
    app.get("/test", (req, res) => {
      res.json({ requestId: req.ept?.requestId });
    });

    const response = await request(app).get("/test");
    expect(response.headers["x-request-id"]).toBeUndefined();
    expect(response.body.requestId).toBeUndefined();
  });
});

describe("Incoming request ID validation", () => {
  const app = express();
  app.use(performanceToolkit({ logging: false, dashboard: false }).middleware);
  app.get("/id", (req, res) => {
    res.json({ id: req.ept?.requestId });
  });

  it.each([
    ["too long", "a".repeat(129)],
    ["contains spaces", "abc def"],
    ["contains markup", "<script>x</script>"],
  ])("replaces an incoming ID that %s", async (_why, bad) => {
    const res = await request(app).get("/id").set("x-request-id", bad);
    expect(res.headers["x-request-id"]).toMatch(/^req_/);
    expect(res.body.id).toBe(res.headers["x-request-id"]);
  });

  it("keeps a 128-character plain token", async () => {
    const ok = "a".repeat(128);
    const res = await request(app).get("/id").set("x-request-id", ok);
    expect(res.headers["x-request-id"]).toBe(ok);
  });
});
