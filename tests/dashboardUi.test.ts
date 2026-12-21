import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import request from "supertest";
import type { Express } from "express";

/**
 * Builds an app whose dashboard serves its UI from `uiDir`, so these tests
 * don't depend on whether `npm run build:ui` has run.
 */
function appWithUi(uiDir: string): {
  app: Express;
  close: () => Promise<void>;
} {
  let result!: { app: Express; close: () => Promise<void> };
  jest.isolateModules(() => {
    jest.doMock("path", () => {
      const actual = jest.requireActual<typeof path>("path");
      return {
        ...actual,
        resolve: (...parts: string[]) =>
          String(parts[parts.length - 1]).includes("dashboard-ui")
            ? uiDir
            : actual.resolve(...parts),
      };
    });
    const express = require("express");
    const { performanceToolkit } = require("../src/index");
    const toolkit = performanceToolkit({
      dashboard: { auth: null },
      logging: false,
    });
    const app = express();
    app.use(toolkit.middleware);
    result = { app, close: () => toolkit.close() };
  });
  return result;
}

describe("Dashboard UI serving", () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  it("serves the built UI, with index.html as the fallback for app paths", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ept-ui-"));
    fs.writeFileSync(
      path.join(dir, "index.html"),
      "<!doctype html><title>EPT fixture</title>",
    );
    const { app, close } = appWithUi(dir);

    const root = await request(app).get("/ept/").expect(200);
    expect(root.text).toContain("EPT fixture");
    const deep = await request(app).get("/ept/logs").expect(200);
    expect(deep.text).toContain("EPT fixture");

    await close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("answers 503 with instructions when the UI build is missing, and the API still works", async () => {
    const { app, close } = appWithUi(
      path.join(os.tmpdir(), "ept-ui-missing-" + process.pid),
    );

    const res = await request(app).get("/ept/").expect(503);
    expect(res.text).toContain("Dashboard UI files are missing");
    await request(app).get("/ept/api/metrics").expect(200);

    await close();
  });
});
