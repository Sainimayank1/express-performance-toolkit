import type { LogEntry } from "../api";

// Servers older than 4.0 send no id; fall back to a composite key.
export const keyOf = (l: LogEntry) =>
  l.id ?? `${l.timestamp}|${l.method}|${l.path}|${l.requestId ?? ""}`;

export const newestFirst = (logs: LogEntry[]) =>
  [...logs].sort((a, b) => b.timestamp - a.timestamp);

/**
 * Adds `incoming` logs not already in `base`, newest first, keeping `max`.
 * Returns `base` itself when nothing new arrived, so React can skip a render.
 */
export function mergeLogs(
  base: LogEntry[],
  incoming: LogEntry[],
  max: number,
): LogEntry[] {
  const seen = new Set(base.map(keyOf));
  const add = incoming.filter((l) => {
    const k = keyOf(l);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (!add.length) return base;
  return newestFirst([...add, ...base]).slice(0, max);
}
