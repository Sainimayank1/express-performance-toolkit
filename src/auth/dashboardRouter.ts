import express, { Router, Request, Response, NextFunction } from "express";
import * as path from "path";
import * as fs from "fs";
import { MetricsStore } from "../store";
import { DashboardOptions } from "../types";
import {
  DEFAULT_AUTH_OPTIONS,
  DEFAULT_SESSION_TTL,
  DEFAULT_MAX_SESSIONS,
  API_METRICS_PATH,
  API_RESET_PATH,
  DEFAULT_METRICS_PATH,
} from "../constants";
import { SessionStore } from "./session";
import { PrometheusExporter } from "../tools/exporter";

/**
 * Create the dashboard Express router.
 * Serves the HTML dashboard and JSON metrics API.
 */
export function createDashboardRouter(
  store: MetricsStore,
  options: DashboardOptions = {},
): Router {
  const router = Router();
  const exporter = new PrometheusExporter();

  // Each toolkit instance gets its own session store (no shared state)
  const sessionStore = new SessionStore({
    ttl: DEFAULT_SESSION_TTL,
    maxSessions: DEFAULT_MAX_SESSIONS,
  });

  // Default auth settings if none provided (Security by default)
  // To explicitly disable auth, pass auth: null or a falsy value in the config
  const auth =
    options.auth === null ? null : options.auth || DEFAULT_AUTH_OPTIONS;

  const metricsExportConfig = {
    enabled: options.exporter?.enabled || false,
    path: options.exporter?.path || DEFAULT_METRICS_PATH,
    requireAuth: options.exporter?.requireAuth || false,
  };

  router.use(express.json());

  // Helper to extract session ID from cookie
  const getSessionId = (req: Request): string | null => {
    const cookie = req.headers.cookie || "";
    const match = cookie.match(/ept-auth=([^;]+)/);
    return match ? match[1] : null;
  };

  // Authentication Middleware
  const requireAuth = (req: Request, res: Response, next: NextFunction) => {
    if (!auth) {
      return next();
    }

    const sessionId = getSessionId(req);
    const session = sessionId ? sessionStore.get(sessionId) : null;

    if (session && session.authenticated) {
      return next();
    }

    res.status(401).json({ success: false, message: "Unauthorized" });
  };

  // Login Endpoint
  router.post("/api/login", (req: Request, res: Response) => {
    if (!auth) {
      return res.json({ success: true, message: "Auth disabled" });
    }

    const { username, password } = req.body;
    const defaultUser = auth.username;
    const defaultPass = auth.password;

    if (username === defaultUser && password === defaultPass) {
      // Create session and get ID
      const sessionId = sessionStore.create();

      // Set cookie with HttpOnly and reasonable maxAge
      // Use req.baseUrl for the cookie path to match exactly where the router is mounted
      const cookiePath = req.baseUrl || "/";
      res.setHeader(
        "Set-Cookie",
        `ept-auth=${sessionId}; Path=${cookiePath}; HttpOnly; Max-Age=86400; SameSite=Lax`,
      );
      return res.json({ success: true });
    }

    res.status(401).json({ success: false, message: "Invalid credentials" });
  });

  // Logout Endpoint
  router.post("/api/logout", (req: Request, res: Response) => {
    const sessionId = getSessionId(req);
    if (sessionId) {
      sessionStore.destroy(sessionId);
    }

    const cookiePath = req.baseUrl || "/";
    res.setHeader(
      "Set-Cookie",
      `ept-auth=; Path=${cookiePath}; HttpOnly; Max-Age=0`,
    );
    res.json({ success: true });
  });

  // Check auth status endpoint
  router.get("/api/auth-check", (req: Request, res: Response) => {
    if (!auth) return res.json({ authenticated: true, required: false });

    const sessionId = getSessionId(req);
    const session = sessionId ? sessionStore.get(sessionId) : null;
    const authenticated = !!(session && session.authenticated);

    res.json({ authenticated, required: true });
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

    const onLog = (log: any) => {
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
      if (logConfig.rotation !== false) {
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

  // Prometheus metrics export endpoint
  if (metricsExportConfig.enabled) {
    const metricsHandler = (_req: Request, res: Response) => {
      const metricsData = store.getMetrics();
      const prometheusData = exporter.export(metricsData);
      res.set("Content-Type", "text/plain; version=0.0.4");
      res.send(prometheusData);
    };

    if (metricsExportConfig.requireAuth) {
      router.get(metricsExportConfig.path, requireAuth, metricsHandler);
    } else {
      router.get(metricsExportConfig.path, metricsHandler);
    }
  }

  // Reset metrics endpoint (Protected)
  router.post(API_RESET_PATH, requireAuth, (_req: Request, res: Response) => {
    store.reset();
    res.json({ success: true, message: "Metrics reset" });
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
    res.sendFile(indexPath);
  });

  return router;
}
