import express from "express";
import request from "supertest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { performanceToolkit } from "../src/index";
import { LoggerOptions } from "../src/types";

function makeApp(logging: LoggerOptions) {
  const toolkit = performanceToolkit({
    logging: { console: false, ...logging },
    dashboard: false,
  });
  const app = express();
  app.use(express.json({ limit: "1mb" }));
  app.use(toolkit.middleware);
  app.post("/echo", (_req, res) => res.json({ ok: true }));
  app.get("/search", (_req, res) => res.json({ ok: true }));
  const lastLog = () => {
    const logs = toolkit.store.getMetrics().recentLogs;
    return logs[logs.length - 1];
  };
  return { app, lastLog };
}

const settle = () => new Promise((r) => setTimeout(r, 20));

describe("Logger request body capture", () => {
  it("should not capture bodies by default", async () => {
    const { app, lastLog } = makeApp({});
    await request(app).post("/echo").send({ username: "bob", password: "x" });
    await settle();
    expect(lastLog().body).toBeUndefined();
  });

  it("should mask sensitive keys at any depth when enabled", async () => {
    const { app, lastLog } = makeApp({ captureBody: true });
    await request(app)
      .post("/echo")
      .send({
        username: "bob",
        password: "hunter2",
        profile: { apiKey: "k", tags: [{ accessToken: "t", name: "n" }] },
      });
    await settle();
    expect(lastLog().body).toEqual({
      username: "bob",
      password: "[REDACTED]",
      profile: {
        apiKey: "[REDACTED]",
        tags: [{ accessToken: "[REDACTED]", name: "n" }],
      },
    });
  });

  it("should omit bodies over the size limit", async () => {
    const { app, lastLog } = makeApp({ captureBody: true });
    await request(app)
      .post("/echo")
      .send({ data: "x".repeat(10_000) });
    await settle();
    expect(lastLog().body).toMatch(/^\[body omitted: \d+ bytes/);
  });

  it("should not store empty bodies", async () => {
    const { app, lastLog } = makeApp({ captureBody: true });
    await request(app).get("/search");
    await settle();
    expect(lastLog().body).toBeUndefined();
  });
});

describe("Logger path redaction", () => {
  it("should mask sensitive query values and keep the rest", async () => {
    const { app, lastLog } = makeApp({});
    await request(app).get("/search?q=shoes&token=abc123&page=2");
    await settle();
    expect(lastLog().path).toBe("/search?q=shoes&token=REDACTED&page=2");
  });

  it("should leave paths without sensitive params untouched", async () => {
    const { app, lastLog } = makeApp({});
    await request(app).get("/search?q=a%20b");
    await settle();
    expect(lastLog().path).toBe("/search?q=a%20b");
  });
});

describe("Logger file output", () => {
  it("should survive an unwritable log file instead of crashing", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ept-log-"));
    const error = jest.spyOn(console, "error").mockImplementation(() => {});

    // The log "file" is a directory, so opening it fails asynchronously (EISDIR).
    const { app } = makeApp({ file: dir });
    await request(app).get("/search").expect(200);
    await settle();
    await request(app).get("/search").expect(200);

    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("File logging stopped"),
    );
    expect(
      error.mock.calls.filter((c) =>
        String(c[0]).includes("File logging stopped"),
      ),
    ).toHaveLength(1);

    error.mockRestore();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("Logger route keys and exclusions", () => {
  function setup(logging: LoggerOptions = {}) {
    const toolkit = performanceToolkit({
      logging: { console: false, ...logging },
      dashboard: false,
    });
    const app = express();
    app.use(toolkit.middleware);
    return { app, toolkit };
  }

  it("prefixes route patterns with the router's mount path", async () => {
    const { app, toolkit } = setup();
    const users = express.Router();
    users.get("/:id", (_req, res) => res.send("u"));
    const posts = express.Router();
    posts.get("/:id", (_req, res) => res.send("p"));
    app.use("/users", users);
    app.use("/posts", posts);

    await request(app).get("/users/1");
    await request(app).get("/users/2");
    await request(app).get("/posts/1");
    await settle();

    const routes = toolkit.store.getMetrics().routes;
    expect(Object.keys(routes).sort()).toEqual([
      "GET /posts/:id",
      "GET /users/:id",
    ]);
    expect(routes["GET /users/:id"].count).toBe(2);
    await toolkit.close();
  });

  it("logs app paths that merely contain toolkit path names", async () => {
    const { app, toolkit } = setup();
    app.get("/v1/api/metrics", (_req, res) => res.send("app metrics"));
    app.get("/reports/ept", (_req, res) => res.send("report"));

    await request(app).get("/v1/api/metrics");
    await request(app).get("/reports/ept");
    await settle();

    expect(toolkit.store.getMetrics().totalRequests).toBe(2);
    await toolkit.close();
  });

  it("counts a slow request once", async () => {
    const { app, toolkit } = setup({ slowRequestThreshold: 0 });
    app.get("/s", (_req, res) => res.send("s"));
    await request(app).get("/s");
    await settle();
    expect(toolkit.store.getMetrics().slowRequests).toBe(1);
    await toolkit.close();
  });

  it("keeps at most 4KB of an error response body", async () => {
    const { app, toolkit } = setup();
    app.get("/boom", (_req, res) => res.status(500).send("x".repeat(20_000)));
    await request(app).get("/boom").set("Accept-Encoding", "identity");
    await settle();
    const [log] = toolkit.store.getMetrics().recentLogs;
    expect(log.error).toBe("x".repeat(4096));
    await toolkit.close();
  });

  it("does not log compressed error bodies as the error message", async () => {
    const { app, toolkit } = setup();
    app.get("/boom", (_req, res) => res.status(500).send("x".repeat(20_000)));
    await request(app).get("/boom").set("Accept-Encoding", "gzip");
    await settle();
    const [log] = toolkit.store.getMetrics().recentLogs;
    expect(log.statusCode).toBe(500);
    expect(log.error).toBeUndefined();
    await toolkit.close();
  });

  it("logs a small JSON error message", async () => {
    const { app, toolkit } = setup();
    app.get("/bad", (_req, res) => res.status(400).json({ error: "bad id" }));
    await request(app).get("/bad").set("Accept-Encoding", "gzip");
    await settle();
    expect(toolkit.store.getMetrics().recentLogs[0].error).toBe("bad id");
    await toolkit.close();
  });
});
