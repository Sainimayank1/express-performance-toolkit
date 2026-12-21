import express, { Router, Request, Response, NextFunction } from "express";
import * as crypto from "crypto";
import * as path from "path";
import * as fs from "fs";
import { MetricsStore } from "../store";
import { CacheMiddleware, DashboardOptions } from "../types";
import {
  DEFAULT_SESSION_TTL,
  DEFAULT_MAX_SESSIONS,
  API_METRICS_PATH,
  API_RESET_PATH,
  DEFAULT_DASHBOARD_PATH,
  DEFAULT_METRICS_PATH,
  LOGIN_MAX_ATTEMPTS,
  LOGIN_LOCKOUT_MS,
  MAX_TRACKED_LOGIN_IPS,
  DEFAULT_LOG_OPTIONS,
} from "../constants";
import { SessionStore } from "./session";
import { PrometheusExporter } from "../tools/exporter";

const LOG_PREFIX = "[Express Performance Toolkit]";

// Hashing first gives timingSafeEqual equal-length inputs, so length isn't leaked either.
const sha256 = (value: string): Buffer =>
  crypto.createHash("sha256").update(value).digest();

const safeEqual = (input: unknown, expected: Buffer): boolean =>
  typeof input === "string" && crypto.timingSafeEqual(sha256(input), expected);

/**
 * Create the dashboard Express router.
 * Serves the HTML dashboard and JSON metrics API.
 */
export function createDashboardRouter(
  store: MetricsStore,
  options: DashboardOptions = {},
  /** Toolkit parts the dashboard can act on (e.g. clearing the cache). */
  controls: { cache?: CacheMiddleware | null } = {},
): Router {
  const router = Router();
  const exporter = new PrometheusExporter();
  const dashboardPath = options.path || DEFAULT_DASHBOARD_PATH;

  // Each toolkit instance gets its own session store (no shared state)
  const sessionStore = new SessionStore({
    ttl: DEFAULT_SESSION_TTL,
    maxSessions: DEFAULT_MAX_SESSIONS,
  });

  // There are no built-in credentials. `auth: null` disables auth explicitly;
  // anything without a username and password leaves the dashboard locked.
  const auth = options.auth;
  const authMode: "on" | "off" | "locked" =
    auth === null ? "off" : auth?.username && auth?.password ? "on" : "locked";
  const userHash = authMode === "on" ? sha256(auth!.username!) : null;
  const passHash = authMode === "on" ? sha256(auth!.password!) : null;

  if (authMode === "off") {
    console.warn(
      `${LOG_PREFIX} Dashboard authentication is disabled (auth: null). Anyone who can reach ${dashboardPath} can read your metrics and logs.`,
    );
  } else if (authMode === "locked") {
    console.warn(
      `${LOG_PREFIX} Dashboard at ${dashboardPath} is locked because no credentials are configured. Set dashboard.auth = { username, password } to enable it.`,
    );
  }

  const metricsExportConfig = {
    enabled: options.exporter?.enabled || false,
    path: options.exporter?.path || DEFAULT_METRICS_PATH,
    requireAuth: options.exporter?.requireAuth || false,
    tokenHash: options.exporter?.token ? sha256(options.exporter.token) : null,
  };

  // Helper to extract session ID from cookie
  const getSessionId = (req: Request): string | null => {
    const cookie = req.headers.cookie || "";
    const match = cookie.match(/(?:^|;\s*)ept-auth=([^;]+)/);
    return match ? match[1] : null;
  };

  const hasSession = (req: Request): boolean => {
    const sessionId = getSessionId(req);
    return !!(sessionId && sessionStore.get(sessionId)?.authenticated);
  };

  // Authentication Middleware
  const requireAuth = (req: Request, res: Response, next: NextFunction) => {
    if (authMode === "off" || hasSession(req)) {
      return next();
    }

    res.status(401).json({ success: false, message: "Unauthorized" });
  };

  // Prometheus metrics export endpoint. Registered before the lock below so
  // scrapers keep working with a token, or publicly when configured that way.
  if (metricsExportConfig.enabled) {
    const { tokenHash } = metricsExportConfig;
    if (!tokenHash && !metricsExportConfig.requireAuth) {
      console.warn(
        `${LOG_PREFIX} Prometheus metrics at ${dashboardPath}${metricsExportConfig.path} are public. Set dashboard.exporter.token to protect them.`,
      );
    }

    const exporterGuard = (req: Request, res: Response, next: NextFunction) => {
      if (!tokenHash) {
        return metricsExportConfig.requireAuth
          ? requireAuth(req, res, next)
          : next();
      }
      const header = req.headers.authorization || "";
      const tokenOk =
        header.startsWith("Bearer ") && safeEqual(header.slice(7), tokenHash);
      if (tokenOk || (authMode === "on" && hasSession(req))) return next();
      res
        .status(401)
        .set("WWW-Authenticate", "Bearer")
        .json({ success: false, message: "Unauthorized" });
    };

    router.get(
      metricsExportConfig.path,
      exporterGuard,
      (_req: Request, res: Response) => {
        res.set("Content-Type", "text/plain; version=0.0.4");
        res.send(exporter.export(store.getMetrics()));
      },
    );
  }

  if (authMode === "locked") {
    const message = `The EPT dashboard is locked because no credentials are configured. Pass dashboard: { auth: { username, password } } to performanceToolkit() to enable it.`;
    router.use((req: Request, res: Response) => {
      if (req.path.startsWith("/api/")) {
        return res.status(403).json({ success: false, message });
      }
      res.status(403).type("text/plain").send(message);
    });
    return router;
  }

  console.info(`${LOG_PREFIX} Dashboard available at: ${dashboardPath}`);

  router.use(express.json());

  // SameSite=Strict blocks cross-site POSTs (reset/logout) from carrying the cookie.
  const cookieAttributes = (req: Request): string =>
    `Path=${req.baseUrl || "/"}; HttpOnly; SameSite=Strict${req.secure ? "; Secure" : ""}`;

  // Failed logins per client IP, to slow down password guessing.
  const failedLogins = new Map<string, { count: number; resetAt: number }>();

  // Login Endpoint
  router.post("/api/login", (req: Request, res: Response) => {
    if (authMode === "off") {
      return res.json({ success: true, message: "Auth disabled" });
    }

    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const attempts = failedLogins.get(ip);
    if (
      attempts &&
      attempts.resetAt > now &&
      attempts.count >= LOGIN_MAX_ATTEMPTS
    ) {
      res.setHeader("Retry-After", Math.ceil((attempts.resetAt - now) / 1000));
      return res.status(429).json({
        success: false,
        message: "Too many failed login attempts. Try again later.",
      });
    }

    // Express 5 leaves req.body undefined when there is no body.
    const { username, password } = req.body ?? {};
    // Evaluate both comparisons so timing doesn't reveal which one failed.
    const userOk = safeEqual(username, userHash!);
    const passOk = safeEqual(password, passHash!);

    if (userOk && passOk) {
      failedLogins.delete(ip);
      const sessionId = sessionStore.create();
      res.setHeader(
        "Set-Cookie",
        `ept-auth=${sessionId}; ${cookieAttributes(req)}; Max-Age=86400`,
      );
      return res.json({ success: true });
    }

    if (!attempts || attempts.resetAt <= now) {
      if (failedLogins.size >= MAX_TRACKED_LOGIN_IPS) {
        failedLogins.delete(failedLogins.keys().next().value!);
      }
      failedLogins.set(ip, { count: 1, resetAt: now + LOGIN_LOCKOUT_MS });
    } else {
      attempts.count++;
    }

    res.status(401).json({ success: false, message: "Invalid credentials" });
  });

  // Logout Endpoint
  router.post("/api/logout", (req: Request, res: Response) => {
    const sessionId = getSessionId(req);
    if (sessionId) {
      sessionStore.destroy(sessionId);
    }

    res.setHeader(
      "Set-Cookie",
      `ept-auth=; ${cookieAttributes(req)}; Max-Age=0`,
    );
    res.json({ success: true });
  });

  // Check auth status endpoint
  router.get("/api/auth-check", (req: Request, res: Response) => {
    if (authMode === "off") {
      return res.json({ authenticated: true, required: false });
    }

    res.json({ authenticated: hasSession(req), required: true });
  });

  // JSON metrics API endpoint (Protected)
  router.get(API_METRICS_PATH, requireAuth, (_req: Request, res: Response) => {
    res.json(store.getMetrics());
  });

  // SSE endpoint for streaming logs live (Protected)
  router.get("/api/logs/stream", requireAuth, (req: Request, res: Response) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    const sessionId = getSessionId(req);
    const onLog = (log: any) => {
      // Stop streaming once the session ends (logout or expiry).
      if (authMode === "on" && !(sessionId && sessionStore.get(sessionId))) {
        store.off("log", onLog);
        res.end();
        return;
      }
      res.write(`data: ${JSON.stringify(log)}\n\n`);
      if (typeof (res as any).flush === "function") {
        (res as any).flush();
      }
    };

    store.on("log", onLog);

    req.on("close", () => {
      store.off("log", onLog);
    });
  });

  // Download log file endpoint (Protected)
  router.get(
    "/api/logs/download",
    requireAuth,
    (_req: Request, res: Response) => {
      const logConfig = store.loggingConfig;
      if (!logConfig || logConfig.enabled === false) {
        return res.status(400).json({ error: "Logging is disabled." });
      }
      if (!logConfig.file) {
        return res
          .status(400)
          .json({ error: "File logging is not configured." });
      }

      const basePath = path.resolve(process.cwd(), logConfig.file);
      let activePath = basePath;

      // Support rotation log filename matching LogRotator
      if (logConfig.rotation ?? DEFAULT_LOG_OPTIONS.rotation) {
        const ext = path.extname(basePath);
        const base = path.basename(basePath, ext);
        const logDir = path.dirname(basePath);
        const dateStr = new Date().toISOString().split("T")[0];
        activePath = path.join(logDir, `${base}-${dateStr}${ext}`);
      }

      if (!fs.existsSync(activePath)) {
        if (fs.existsSync(basePath)) {
          activePath = basePath;
        } else {
          return res.status(404).json({
            error:
              "Log file does not exist yet (no requests have been logged).",
          });
        }
      }

      res.download(activePath, path.basename(activePath));
    },
  );

  // Reset metrics endpoint (Protected)
  router.post(API_RESET_PATH, requireAuth, (_req: Request, res: Response) => {
    store.reset();
    res.json({ success: true, message: "Metrics reset" });
  });

  // Clear the response cache (Protected)
  router.post(
    "/api/cache/clear",
    requireAuth,
    async (_req: Request, res: Response) => {
      if (!controls.cache) {
        return res.status(409).json({ error: "Cache is not enabled." });
      }
      try {
        await controls.cache.clear();
        res.json({ success: true });
      } catch (err) {
        console.error(
          `[Express Performance Toolkit] Cache clear failed: ${(err as Error).message}`,
        );
        res.status(500).json({ error: "Cache clear failed." });
      }
    },
  );

  // Unknown API paths get a JSON 404 rather than the SPA's index.html.
  router.use("/api", (_req: Request, res: Response) => {
    res.status(404).json({ error: "Not found" });
  });

  // Lazy-load dashboard UI assets to reduce initial middleware overhead
  let resolvedUiPath: string | null = null;

  const getUiPath = (): string => {
    if (!resolvedUiPath) {
      // Robust UI path resolution:
      // 1. When running from 'dist/auth/dashboardRouter.js', UI is at '../dashboard-ui'
      // 2. When running from 'src/auth/dashboardRouter.ts' (ts-node), UI is at '../../dashboard-ui/dist'
      const distPath = path.resolve(__dirname, "../dashboard-ui");
      const devPath = path.resolve(__dirname, "../../dashboard-ui/dist");
      resolvedUiPath = fs.existsSync(distPath) ? distPath : devPath;
    }
    return resolvedUiPath;
  };

  let staticHandler: ReturnType<typeof express.static> | null = null;

  router.use("/", (req, res, next) => {
    if (!staticHandler) {
      staticHandler = express.static(getUiPath());
    }
    staticHandler(req, res, next);
  });

  // SPA fallback: serve index.html for any route not matched above
  // (e.g. /routes, /logs, /insights — handled by React Router on the client)
  router.use((_req, res) => {
    const indexPath = path.join(getUiPath(), "index.html");
    res.sendFile(indexPath, (err) => {
      if (err && !res.headersSent) {
        res
          .status(503)
          .type("text/plain")
          .send(
            "Dashboard UI files are missing. Reinstall express-performance-toolkit, " +
              "or run `npm run build:ui` when working from a source checkout.",
          );
      }
    });
  });

  return router;
}
