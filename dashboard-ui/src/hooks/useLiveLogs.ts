import { useEffect, useRef, useState } from "react";
import type { LogEntry } from "../api";

const FLUSH_MS = 1000;
export type StreamState = "connecting" | "open" | "error";

// Servers older than 4.0 send no id; fall back to a composite key.
const keyOf = (l: LogEntry) =>
  l.id ?? `${l.timestamp}|${l.method}|${l.path}|${l.requestId ?? ""}`;

const newestFirst = (logs: LogEntry[]) =>
  [...logs].sort((a, b) => b.timestamp - a.timestamp);

/**
 * Logs from the polled buffer (`seed`) plus the live stream, merged once a
 * second. Paused: nothing changes on screen; `pending` counts what's waiting.
 * A new `resetKey` (the metrics window start) drops rows from before a reset.
 */
export function useLiveLogs(
  enabled: boolean,
  seed: LogEntry[],
  resetKey: number | undefined,
  max: number,
) {
  const [logs, setLogs] = useState(() => newestFirst(seed));
  const [paused, setPaused] = useState(false);
  const [pending, setPending] = useState(0);
  const [stream, setStream] = useState<StreamState>("connecting");
  const buffer = useRef<LogEntry[]>([]);
  const shown = useRef(new Set(logs.map(keyOf)));
  const resetPending = useRef(false);
  const pausedRef = useRef(paused);
  const lastReset = useRef(resetKey);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  // The poll covers anything the stream missed (reconnects, proxies).
  useEffect(() => {
    if (lastReset.current !== resetKey) {
      lastReset.current = resetKey;
      resetPending.current = true;
      buffer.current = [];
    }
    if (!pausedRef.current || resetPending.current) {
      buffer.current.push(...seed);
    }
  }, [seed, resetKey]);

  useEffect(() => {
    if (!enabled) return;
    const es = new EventSource("./api/logs/stream");
    es.onopen = () => setStream("open");
    es.onerror = () => setStream("error");
    es.onmessage = (e) => {
      try {
        buffer.current.push(JSON.parse(e.data));
        if (buffer.current.length > max * 2) {
          buffer.current = buffer.current.slice(-max);
        }
      } catch {
        // Ignore a malformed event; the next poll fills any gap.
      }
    };

    const timer = setInterval(() => {
      if (pausedRef.current && !resetPending.current) {
        const fresh = new Set(
          buffer.current.map(keyOf).filter((k) => !shown.current.has(k)),
        );
        setPending(fresh.size);
        return;
      }
      if (!buffer.current.length && !resetPending.current) return;
      const incoming = buffer.current;
      const reset = resetPending.current;
      buffer.current = [];
      resetPending.current = false;
      setPending(0);
      setLogs((prev) => {
        const base = reset ? [] : prev;
        const seen = new Set(base.map(keyOf));
        const add = incoming.filter((l) => {
          const k = keyOf(l);
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        if (!add.length && !reset) return prev;
        const next = newestFirst([...add, ...base]).slice(0, max);
        shown.current = new Set(next.map(keyOf));
        return next;
      });
    }, FLUSH_MS);

    return () => {
      es.close();
      clearInterval(timer);
    };
  }, [enabled, max]);

  return { logs, paused, setPaused, pending, stream };
}
