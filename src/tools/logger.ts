import { Request, Response, NextFunction } from "express";
import onFinished from "on-finished";
import * as fs from "fs";
import * as path from "path";
import { LoggerOptions, LogEntry } from "../types";
import { MetricsStore } from "../store";
import {
  DEFAULT_LOG_OPTIONS,
  API_METRICS_PATH,
  API_RESET_PATH,
  DEFAULT_DASHBOARD_PATH,
  SENSITIVE_KEY_PATTERN,
  MAX_CAPTURED_BODY_BYTES,
} from "../constants";

const REDACTED = "[REDACTED]";

/** Copy a parsed body, masking values whose key looks sensitive. */
function redactValue(value: unknown, depth = 0): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Buffer.isBuffer(value)) return `[binary body: ${value.length} bytes]`;
  if (depth >= 8) return "[nested too deep]";
  if (Array.isArray(value)) return value.map((v) => redactValue(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    out[key] = SENSITIVE_KEY_PATTERN.test(key)
      ? REDACTED
      : redactValue(v, depth + 1);
  }
  return out;
}

/** Redacted, size-capped copy of req.body for a log entry (undefined if empty). */
function captureRequestBody(body: unknown): unknown {
  if (body === undefined || body === null || body === "") return undefined;
  if (
    typeof body === "object" &&
    !Buffer.isBuffer(body) &&
    Object.keys(body).length === 0
  ) {
    return undefined;
  }
  const redacted = redactValue(body);
  const size = Buffer.byteLength(JSON.stringify(redacted) ?? "");
  return size > MAX_CAPTURED_BODY_BYTES
    ? `[body omitted: ${size} bytes exceeds the ${MAX_CAPTURED_BODY_BYTES} byte limit]`
    : redacted;
}

/** Mask values of sensitive query parameters, e.g. ?token=abc → ?token=REDACTED. */
function redactQuery(url: string): string {
  const q = url.indexOf("?");
  if (q === -1) return url;
  const params = new URLSearchParams(url.slice(q + 1));
  let changed = false;
  for (const key of new Set(params.keys())) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      params.set(key, "REDACTED");
      changed = true;
    }
  }
  return changed ? `${url.slice(0, q)}?${params.toString()}` : url;
}

/**
 * Helper class for managing log file rotation and cleanup.
 */
class LogRotator {
  private currentStream: fs.WriteStream | null = null;
  private currentDateStr: string = "";
  private basePath: string;
  private logDir: string;
  private rotation: boolean;
  private maxDays: number;
  private failed = false;

  constructor(filePath: string, rotation: boolean, maxDays: number) {
    this.basePath = path.resolve(process.cwd(), filePath);
    this.logDir = path.dirname(this.basePath);
    this.rotation = rotation;
    this.maxDays = maxDays;

    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }

    this.getStream(); // Initialize
  }

  private getDateStr(date: Date = new Date()): string {
    return date.toISOString().split("T")[0];
  }

  private getRotatedPath(dateStr: string): string {
    if (!this.rotation) return this.basePath;
    const ext = path.extname(this.basePath);
    const base = path.basename(this.basePath, ext);
    return path.join(this.logDir, `${base}-${dateStr}${ext}`);
  }

  private open(filePath: string): fs.WriteStream {
    const stream = fs.createWriteStream(filePath, { flags: "a" });
    // Without an error listener, EACCES/ENOSPC/EISDIR would crash the host app.
    stream.on("error", (err) => {
      if (this.failed) return;
      this.failed = true;
      console.error(
        `[Express Performance Toolkit] File logging stopped, cannot write ${filePath}: ${err.message}`,
      );
    });
    return stream;
  }

  /** The stream to write to, or null once file logging has failed. */
  public getStream(): fs.WriteStream | null {
    if (this.failed) return null;

    if (!this.rotation) {
      if (!this.currentStream) {
        this.currentStream = this.open(this.basePath);
      }
      return this.currentStream;
    }

    const todayStr = this.getDateStr();
    if (this.currentDateStr !== todayStr) {
      if (this.currentStream) {
        this.currentStream.end();
      }
      this.currentDateStr = todayStr;
      const newPath = this.getRotatedPath(todayStr);
      this.currentStream = this.open(newPath);

      // Run cleanup asynchronously in the background
      this.cleanupOldLogs();
    }
    return this.currentStream!;
  }

  private cleanupOldLogs() {
    if (!this.rotation || this.maxDays <= 0) return;

    fs.readdir(this.logDir, (err, files) => {
      if (err) return;

      const ext = path.extname(this.basePath);
      const base = path.basename(this.basePath, ext);
      const prefix = `${base}-`;

      const now = Date.now();
      const maxAgeMs = this.maxDays * 24 * 60 * 60 * 1000;

      files.forEach((file) => {
        if (file.startsWith(prefix) && file.endsWith(ext)) {
          const datePart = file.slice(prefix.length, -ext.length);
          const fileDate = new Date(datePart).getTime();

          if (!isNaN(fileDate) && now - fileDate > maxAgeMs) {
            fs.unlink(path.join(this.logDir, file), (unlinkErr) => {
              if (unlinkErr)
                console.error(
                  `[Express Performance Toolkit] Failed to delete old log: ${file}`,
                );
            });
          }
        }
      });
    });
  }
}

/**
 * Create request logging & slow API detection middleware.
 */
export function createLoggerMiddleware(
  options: LoggerOptions = {},
  store: MetricsStore,
  dashboardPath: string = DEFAULT_DASHBOARD_PATH,
): (req: Request, res: Response, next: NextFunction) => void {
  const {
    slowRequestThreshold = DEFAULT_LOG_OPTIONS.slowRequestThreshold,
    console: logToConsole = DEFAULT_LOG_OPTIONS.console,
    file: logFilePath = DEFAULT_LOG_OPTIONS.file,
    rotation = DEFAULT_LOG_OPTIONS.rotation,
    maxDays = DEFAULT_LOG_OPTIONS.maxDays,
    exclude = DEFAULT_LOG_OPTIONS.exclude,
    formatter = DEFAULT_LOG_OPTIONS.formatter,
    captureBody = DEFAULT_LOG_OPTIONS.captureBody,
  } = options;

  let rotator: LogRotator | null = null;
  if (logFilePath) {
    try {
      rotator = new LogRotator(logFilePath, rotation, maxDays);
    } catch (err) {
      console.error(
        `[Express Performance Toolkit] Failed to initialize log rotator: ${err}`,
      );
    }
  }

  return (req: Request, res: Response, next: NextFunction): void => {
    const startTime = Date.now();
    const reqPath = req.originalUrl || req.url;

    // Check exclusions
    const isExcluded = exclude.some((pattern) => {
      if (pattern instanceof RegExp) return pattern.test(reqPath);
      if (typeof pattern === "string") {
        return (
          reqPath === pattern ||
          reqPath.startsWith(pattern + "/") ||
          reqPath.startsWith(pattern + "?")
        );
      }
      return false;
    });

    if (
      isExcluded ||
      reqPath.includes(API_METRICS_PATH) ||
      reqPath.includes(API_RESET_PATH) ||
      reqPath.includes(dashboardPath)
    ) {
      return next();
    }

    // Snapshot socket bytes at the start of the request.
    // After the response finishes, the difference gives us the actual
    // bytes written to the wire (compressed body + headers).
    const socketBytesStart = res.socket?.bytesWritten ?? 0;

    // Body-level byte counting via res.write/res.end interception.
    // This is the fallback for environments where socket tracking isn't available
    // (e.g. supertest) and also accurately counts per-response body bytes.
    let bodyBytesSent = 0;
    const originalWrite = res.write;
    const originalEnd = res.end;
    const responseBodyChunks: Buffer[] = [];

    res.write = function (...args: any[]) {
      const [chunk, encoding] = args;
      if (chunk) {
        bodyBytesSent += Buffer.isBuffer(chunk)
          ? chunk.length
          : Buffer.byteLength(
              chunk,
              (typeof encoding === "string"
                ? encoding
                : "utf8") as BufferEncoding,
            );
        if (res.statusCode >= 400) {
          responseBodyChunks.push(
            Buffer.isBuffer(chunk)
              ? chunk
              : Buffer.from(
                  chunk,
                  (typeof encoding === "string"
                    ? encoding
                    : "utf8") as BufferEncoding,
                ),
          );
        }
      }
      return originalWrite.apply(res, args as any);
    };

    res.end = function (...args: any[]): Response {
      const [chunk, encoding] = args;
      if (chunk && typeof chunk !== "function") {
        bodyBytesSent += Buffer.isBuffer(chunk)
          ? chunk.length
          : Buffer.byteLength(
              chunk,
              (typeof encoding === "string"
                ? encoding
                : "utf8") as BufferEncoding,
            );
        if (res.statusCode >= 400) {
          responseBodyChunks.push(
            Buffer.isBuffer(chunk)
              ? chunk
              : Buffer.from(
                  chunk,
                  (typeof encoding === "string"
                    ? encoding
                    : "utf8") as BufferEncoding,
                ),
          );
        }
      }
      return originalEnd.apply(res, args as any);
    };

    // Attach ept data to request safely
    if (!req.ept) {
      (req as any).ept = {};
    }

    const ept = req.ept!;
    if (!ept.startTime) ept.startTime = startTime;
    if (ept.queryCount === undefined) ept.queryCount = 0;
    if (!ept.trackQuery) {
      ept.trackQuery = () => {
        ept.queryCount = (ept.queryCount || 0) + 1;
      };
    }

    // Wrap next to intercept error
    const originalNext = next;
    next = (err?: any) => {
      if (err) {
        if (!req.ept) (req as any).ept = {};
        req.ept!.error =
          err instanceof Error
            ? { message: err.message, name: err.name, stack: err.stack }
            : err;
      }
      originalNext(err);
    };

    onFinished(res, (_err, finishedRes) => {
      const responseTime = Date.now() - startTime;
      const isSlow = responseTime >= slowRequestThreshold;

      // Extract route pattern if available (e.g. /users/:id)
      const routePattern = (req as any).route?.path;

      // Prefer socket-level bytes (includes headers + compressed body).
      // Fall back to body-level counting if socket tracking is unavailable.
      const socketBytesEnd = finishedRes.socket?.bytesWritten ?? 0;
      const socketDelta = socketBytesEnd - socketBytesStart;
      const bytesSent = socketDelta > 0 ? socketDelta : bodyBytesSent;

      // Request bodies are opt-in: they often hold passwords, tokens and PII.
      const body = captureBody ? captureRequestBody(req.body) : undefined;

      // Extract error
      let error: any = undefined;
      if (_err) {
        error =
          _err instanceof Error
            ? { message: _err.message, name: _err.name, stack: _err.stack }
            : _err;
      } else if (req.ept?.error) {
        error = req.ept.error;
      } else if ((req as any).error) {
        const reqErr = (req as any).error;
        error =
          reqErr instanceof Error
            ? {
                message: reqErr.message,
                name: reqErr.name,
                stack: reqErr.stack,
              }
            : reqErr;
      } else if ((res as any).error) {
        const resErr = (res as any).error;
        error =
          resErr instanceof Error
            ? {
                message: resErr.message,
                name: resErr.name,
                stack: resErr.stack,
              }
            : resErr;
      } else if (res.locals?.error) {
        const localsErr = res.locals.error;
        error =
          localsErr instanceof Error
            ? {
                message: localsErr.message,
                name: localsErr.name,
                stack: localsErr.stack,
              }
            : localsErr;
      } else if (
        finishedRes.statusCode >= 400 &&
        responseBodyChunks.length > 0
      ) {
        try {
          const bodyBuffer = Buffer.concat(responseBodyChunks);
          const bodyStr = bodyBuffer.toString("utf8");
          try {
            const parsed = JSON.parse(bodyStr);
            error = parsed.error || parsed.message || parsed;
          } catch {
            if (bodyStr.includes("<pre>")) {
              const match = bodyStr.match(/<pre>([\s\S]*?)<\/pre>/);
              error = match ? match[1].trim() : bodyStr.trim();
            } else {
              error = bodyStr.trim();
            }
          }
        } catch {
          // Ignore
        }
      }

      const entry: LogEntry = {
        method: req.method,
        path: redactQuery(reqPath),
        routePattern,
        statusCode: finishedRes.statusCode,
        responseTime,
        timestamp: Date.now(),
        slow: isSlow,
        cached: res.getHeader("X-Cache") === "HIT",
        highQueries: req.ept?.highQueries || false,
        queryCount: req.ept?.queryCount,
        bytesSent,
        userAgent: req.get("user-agent"),
        ip:
          req.ip === "::1" || req.ip === "::ffff:127.0.0.1"
            ? "127.0.0.1"
            : req.ip,
        requestId: req.ept?.requestId,
        body,
        error,
      };

      // Record in store
      store.recordLog(entry);

      if (isSlow) {
        store.recordSlowRequest();
      }

      // Console output
      if (logToConsole) {
        const message = formatter(entry);
        if (isSlow) {
          console.warn(message);
        } else {
          console.log(message);
        }
      }

      // File output
      if (rotator) {
        const logLine = JSON.stringify(entry) + "\n";
        rotator.getStream()?.write(logLine);
      }
    });

    next();
  };
}
