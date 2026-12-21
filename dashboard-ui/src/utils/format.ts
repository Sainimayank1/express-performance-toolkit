const nf = new Intl.NumberFormat();

export const fNum = (n: number | undefined) => nf.format(n ?? 0);

export function fBytes(bytes: number | undefined): string {
  const b = bytes ?? 0;
  if (b < 1024) return `${b} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = b / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}

export function fMs(ms: number | undefined): string {
  const v = ms ?? 0;
  if (v >= 10_000) return `${(v / 1000).toFixed(1)} s`;
  return `${nf.format(Math.round(v))} ms`;
}

/** A duration such as "2h 31m" or "45s". */
export function fDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return s % 60 ? `${m}m ${s % 60}s` : `${m}m`;
  return `${s}s`;
}

/** Local wall-clock time; milliseconds when precise is set (log rows). */
export const fTime = (ts: number, precise = false) =>
  new Date(ts).toLocaleTimeString(undefined, {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    ...(precise && { fractionalSecondDigits: 3 }),
  });

export const fClock = (ts: number) =>
  new Date(ts).toLocaleTimeString(undefined, {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
  });

/** "GET /users/:id" -> ["GET", "/users/:id"] */
export function splitRouteKey(key: string): [string, string] {
  const i = key.indexOf(" ");
  return i < 0 ? ["", key] : [key.slice(0, i), key.slice(i + 1)];
}

export const statusClass = (code: number) =>
  code >= 500
    ? "error"
    : code >= 400
      ? "warning"
      : code >= 300
        ? "info"
        : "success";

function download(content: string, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const downloadJSON = (data: unknown, filename: string) =>
  download(
    JSON.stringify(data, null, 2),
    "application/json",
    `${filename}.json`,
  );

// Values come from request data; a leading = + - @ would run as a spreadsheet formula.
const csvCell = (v: unknown) => {
  const s = String(v ?? "");
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** CSV text with a header row taken from the first row's keys. */
export function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  return [
    headers.map(csvCell).join(","),
    ...rows.map((r) => headers.map((h) => csvCell(r[h])).join(",")),
  ].join("\n");
}

export function downloadCSV(
  rows: Record<string, unknown>[],
  filename: string,
): void {
  if (!rows.length) return;
  download(toCSV(rows), "text/csv;charset=utf-8", `${filename}.csv`);
}
