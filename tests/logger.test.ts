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
