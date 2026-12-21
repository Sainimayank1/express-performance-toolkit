import request from "supertest";
import express from "express";
import * as http from "http";
import { performanceToolkit } from "../src/index";

describe("Dashboard Authentication", () => {
  it("should require login if auth is enabled", async () => {
    const app = express();
    const toolkit = performanceToolkit({
      dashboard: {
        enabled: true,
        auth: {
          username: "testuser",
          password: "testpassword",
        },
      },
    });

    app.use(toolkit.middleware);

    // Should return 401 for protected data
    const resp = await request(app).get("/ept/api/metrics");
    expect(resp.status).toBe(401);

    // Try login
    const loginResp = await request(app)
      .post("/ept/api/login")
      .send({ username: "testuser", password: "testpassword" });

    expect(loginResp.status).toBe(200);
    expect(loginResp.headers["set-cookie"]).toBeDefined();

    // With cookie, should work
    const cookie = loginResp.headers["set-cookie"];
    const metricsResp = await request(app)
      .get("/ept/api/metrics")
      .set("Cookie", cookie);

    expect(metricsResp.status).toBe(200);
  });

  it("should handle invalid credentials", async () => {
    const app = express();
    const toolkit = performanceToolkit({
      dashboard: {
        enabled: true,
        auth: {
          username: "admin",
          password: "password",
        },
      },
    });

    app.use(toolkit.middleware);

    const loginResp = await request(app)
      .post("/ept/api/login")
      .send({ username: "admin", password: "wrong" });

    expect(loginResp.status).toBe(401);
  });

  it("should lock the dashboard when no credentials are configured", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const app = express();
    app.use(performanceToolkit({ logging: false }).middleware);

    const api = await request(app).get("/ept/api/metrics");
    expect(api.status).toBe(403);
    expect(api.body.message).toContain("no credentials are configured");

    const page = await request(app).get("/ept/");
    expect(page.status).toBe(403);

    // The old built-in credentials must not work anymore
    const login = await request(app)
      .post("/ept/api/login")
      .send({ username: "admin", password: "ept-toolkit" });
    expect(login.status).toBe(403);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining("is locked"));
    warn.mockRestore();
  });

  it("should throttle repeated failed logins per IP", async () => {
    const app = express();
    app.use(
      performanceToolkit({
        logging: false,
        dashboard: { auth: { username: "u", password: "p" } },
      }).middleware,
    );

    for (let i = 0; i < 5; i++) {
      const r = await request(app)
        .post("/ept/api/login")
        .send({ username: "u", password: "wrong" });
      expect(r.status).toBe(401);
    }

    // Locked out now, even with the right password
    const blocked = await request(app)
      .post("/ept/api/login")
      .send({ username: "u", password: "p" });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("should reject logins without a body and non-string credentials", async () => {
    const app = express();
    app.use(
      performanceToolkit({
        logging: false,
        dashboard: { auth: { username: "u", password: "p" } },
      }).middleware,
    );

    expect((await request(app).post("/ept/api/login")).status).toBe(401);
    const arr = await request(app)
      .post("/ept/api/login")
      .send({ username: ["u"], password: ["p"] });
    expect(arr.status).toBe(401);
  });

  it("should set a strict HttpOnly cookie, Secure behind HTTPS", async () => {
    const app = express();
    app.set("trust proxy", true);
    app.use(
      performanceToolkit({
        logging: false,
        dashboard: { auth: { username: "u", password: "p" } },
      }).middleware,
    );

    const plain = await request(app)
      .post("/ept/api/login")
      .send({ username: "u", password: "p" });
    const plainCookie = plain.headers["set-cookie"][0];
    expect(plainCookie).toContain("HttpOnly");
    expect(plainCookie).toContain("SameSite=Strict");
    expect(plainCookie).not.toContain("Secure");

    const https = await request(app)
      .post("/ept/api/login")
      .set("X-Forwarded-Proto", "https")
      .send({ username: "u", password: "p" });
    expect(https.headers["set-cookie"][0]).toContain("; Secure");
  });

  it("should not accept a cookie whose name only ends in ept-auth", async () => {
    const app = express();
    app.use(
      performanceToolkit({
        logging: false,
        dashboard: { auth: { username: "u", password: "p" } },
      }).middleware,
    );
    const login = await request(app)
      .post("/ept/api/login")
      .send({ username: "u", password: "p" });
    const sessionId = /ept-auth=([^;]+)/.exec(
      login.headers["set-cookie"][0],
    )![1];

    const spoofed = await request(app)
      .get("/ept/api/metrics")
      .set("Cookie", `xept-auth=${sessionId}`);
    expect(spoofed.status).toBe(401);
  });

  it("should end the live log stream after logout", async () => {
    const app = express();
    const toolkit = performanceToolkit({
      logging: { console: false },
      dashboard: { auth: { username: "u", password: "p" } },
    });
    app.use(toolkit.middleware);
    app.get("/ping", (_req, res) => res.send("pong"));

    const login = await request(app)
      .post("/ept/api/login")
      .send({ username: "u", password: "p" });
    const cookie = login.headers["set-cookie"][0].split(";")[0];

    const server = app.listen(0);
    const port = (server.address() as any).port;
    const ended = new Promise<void>((resolve, reject) => {
      http
        .get(
          {
            port,
            path: "/ept/api/logs/stream",
            headers: { Cookie: cookie },
          },
          (res) => {
            expect(res.statusCode).toBe(200);
            res.resume();
            res.on("end", () => resolve());
          },
        )
        .on("error", reject);
    });

    await new Promise((r) => setTimeout(r, 50));
    await request(server).post("/ept/api/logout").set("Cookie", cookie);
    await request(server).get("/ping"); // emits a log; the stream should close
    await ended;
    server.close();
  });

  it("should allow access if auth is disabled", async () => {
    const app = express();
    const toolkit = performanceToolkit({
      dashboard: {
        enabled: true,
        auth: null,
      },
    });

    app.use(toolkit.middleware);

    const resp = await request(app).get("/ept/api/metrics");
    expect(resp.status).toBe(200);
  });
});

describe("Prometheus exporter access", () => {
  const makeApp = (exporter: object, auth: object | null | undefined) => {
    const app = express();
    app.use(
      performanceToolkit({
        logging: false,
        dashboard: {
          auth: auth as any,
          exporter: { enabled: true, ...exporter },
        },
      }).middleware,
    );
    return app;
  };

  it("should require the bearer token when one is configured", async () => {
    const app = makeApp({ token: "s3cret" }, { username: "u", password: "p" });

    const none = await request(app).get("/ept/metrics");
    expect(none.status).toBe(401);
    expect(none.headers["www-authenticate"]).toBe("Bearer");

    const wrong = await request(app)
      .get("/ept/metrics")
      .set("Authorization", "Bearer nope");
    expect(wrong.status).toBe(401);

    const ok = await request(app)
      .get("/ept/metrics")
      .set("Authorization", "Bearer s3cret");
    expect(ok.status).toBe(200);
    expect(ok.text).toContain("ept_total_requests_total");
  });

  it("should accept a dashboard session instead of the token", async () => {
    const app = makeApp({ token: "s3cret" }, { username: "u", password: "p" });
    const login = await request(app)
      .post("/ept/api/login")
      .send({ username: "u", password: "p" });
    const res = await request(app)
      .get("/ept/metrics")
      .set("Cookie", login.headers["set-cookie"]);
    expect(res.status).toBe(200);
  });

  it("should still serve token-protected metrics when the dashboard is locked", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const app = makeApp({ token: "s3cret" }, undefined);
    const ok = await request(app)
      .get("/ept/metrics")
      .set("Authorization", "Bearer s3cret");
    expect(ok.status).toBe(200);
    expect((await request(app).get("/ept/api/metrics")).status).toBe(403);
    warn.mockRestore();
  });

  it("should warn when metrics are public", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const app = makeApp({}, { username: "u", password: "p" });
    expect((await request(app).get("/ept/metrics")).status).toBe(200);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("are public"));
    warn.mockRestore();
  });
});
