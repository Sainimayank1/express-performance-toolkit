import { Fragment, useMemo, useState } from "react";
import { Copy, Download, Pause, Play } from "lucide-react";
import { isFeatureOn, type LogEntry, type Metrics } from "../api";
import { useLiveLogs } from "../hooks/useLiveLogs";
import { usePagedList } from "../hooks/usePagedList";
import {
  Dialog,
  FeatureOff,
  MethodBadge,
  Pager,
  SearchBox,
  Segmented,
  StatusBadge,
} from "../components/ui";
import { fBytes, fMs, fNum, fTime } from "../utils/format";

const STATUS = ["All", "2xx", "3xx", "4xx", "5xx"] as const;
const METHODS = [
  "",
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
];

const show = (v: unknown) =>
  typeof v === "string" ? v : JSON.stringify(v, null, 2);

function ErrorView({ error }: { error: LogEntry["error"] }) {
  if (error && typeof error === "object" && "message" in error) {
    return (
      <>
        <p class="alert" style={{ margin: 0 }}>
          {error.message}
        </p>
        {error.stack && (
          <details>
            <summary>Stack trace</summary>
            <pre class="code">{error.stack}</pre>
          </details>
        )}
      </>
    );
  }
  if (typeof error === "string") {
    return (
      <p class="alert" style={{ margin: 0 }}>
        {error}
      </p>
    );
  }
  return <pre class="code">{show(error)}</pre>;
}

function LogDetail({ log }: { log: LogEntry }) {
  const rows: [string, string | undefined][] = [
    ["Request ID", log.requestId],
    ["Time", new Date(log.timestamp).toLocaleString()],
    ["IP", log.ip],
    ["User agent", log.userAgent],
    ["Route pattern", log.routePattern],
    [
      "Queries",
      log.queryCount !== undefined
        ? `${log.queryCount}${log.highQueries ? " (high)" : ""}`
        : undefined,
    ],
    ["Bytes sent", fBytes(log.bytesSent)],
    ["Cache", log.cached ? "hit" : undefined],
  ];
  return (
    <>
      <dl class="stat-list">
        {rows
          .filter(([, v]) => v !== undefined && v !== "")
          .map(([k, v]) => (
            <Fragment key={k}>
              <dt>{k}</dt>
              <dd style={{ textAlign: "left" }}>{v}</dd>
            </Fragment>
          ))}
      </dl>
      {log.body !== undefined && (
        <section>
          <h3>Request body</h3>
          <pre class="code">{show(log.body)}</pre>
          <p class="faint" style={{ margin: "6px 0 0" }}>
            Sensitive keys are redacted. Capture is opt-in (
            <code>logging.captureBody</code>).
          </p>
        </section>
      )}
      {log.error !== undefined && (
        <section style={{ display: "grid", gap: 8 }}>
          <h3>Error</h3>
          <ErrorView error={log.error} />
        </section>
      )}
    </>
  );
}

export function LogsPage({ data }: { data: Metrics }) {
  const enabled = isFeatureOn(data, "logging");
  const max = data.settings?.maxLogs ?? 1000;
  const live = useLiveLogs(enabled, data.recentLogs, data.startTime, max);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<(typeof STATUS)[number]>("All");
  const [method, setMethod] = useState("");
  const [slowOnly, setSlowOnly] = useState(false);
  const [selected, setSelected] = useState<LogEntry | null>(null);
  const [copied, setCopied] = useState(false);

  const rows = useMemo(() => {
    const q = query.toLowerCase();
    const cls = status === "All" ? 0 : Number(status[0]);
    return live.logs.filter(
      (l) =>
        (!cls || Math.floor(l.statusCode / 100) === cls) &&
        (!method || l.method === method) &&
        (!slowOnly || l.slow) &&
        (!q ||
          l.path.toLowerCase().includes(q) ||
          (l.requestId ?? "").toLowerCase().includes(q)),
    );
  }, [live.logs, query, status, method, slowOnly]);

  const list = usePagedList(rows, {
    resetKey: `${query}|${status}|${method}|${slowOnly}`,
    pageSize: 50,
  });

  if (!enabled) {
    return (
      <section class="card">
        <FeatureOff what="Request logging" option="logging: true" />
      </section>
    );
  }

  const copy = async () => {
    if (!selected) return;
    await navigator.clipboard.writeText(JSON.stringify(selected, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <>
      <div class="toolbar">
        <SearchBox
          value={query}
          onInput={setQuery}
          placeholder="Search path or request ID…"
        />
        <Segmented
          label="Status class"
          options={STATUS}
          value={status}
          onChange={setStatus}
        />
        <label>
          <span class="sr-only">Method</span>
          <select
            class="select"
            value={method}
            onChange={(e) => setMethod(e.currentTarget.value)}
          >
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {m || "All methods"}
              </option>
            ))}
          </select>
        </label>
        <label class="switch">
          <input
            type="checkbox"
            checked={slowOnly}
            onChange={(e) => setSlowOnly(e.currentTarget.checked)}
          />
          Slow only
        </label>
        <div class="right">
          <button
            type="button"
            class="btn"
            aria-pressed={live.paused}
            onClick={() => live.setPaused(!live.paused)}
          >
            {live.paused ? (
              <Play size={14} aria-hidden="true" />
            ) : (
              <Pause size={14} aria-hidden="true" />
            )}
            {live.paused
              ? `Resume${live.pending ? ` (${fNum(live.pending)} new)` : ""}`
              : "Pause"}
          </button>
          {data.loggingInfo?.fileEnabled && (
            <a class="btn" href="./api/logs/download" download>
              <Download size={14} aria-hidden="true" /> Log file
            </a>
          )}
        </div>
      </div>
      <p class="faint" style={{ margin: 0 }} aria-live="polite">
        {live.paused
          ? "Paused. New requests are held until you resume."
          : live.stream === "open"
            ? "Live. New requests appear within a second."
            : live.stream === "error"
              ? "Live stream unavailable; updating every few seconds instead."
              : "Connecting to the live stream…"}{" "}
        The server keeps the latest {fNum(max)} requests.
      </p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>Method</th>
              <th>Path</th>
              <th>Status</th>
              <th class="num">Duration</th>
              <th class="num">Size</th>
            </tr>
          </thead>
          <tbody>
            {list.pageItems.map((l) => (
              <tr
                key={l.id ?? `${l.timestamp}${l.path}`}
                class="clickable"
                tabIndex={0}
                aria-selected={selected === l}
                onClick={() => setSelected(l)}
                onKeyDown={(e) =>
                  (e.key === "Enter" || e.key === " ") &&
                  (e.preventDefault(), setSelected(l))
                }
              >
                <td class="mono">{fTime(l.timestamp, true)}</td>
                <td>
                  <MethodBadge method={l.method} />
                </td>
                <td class="path" title={l.path}>
                  {l.path}
                </td>
                <td>
                  <StatusBadge code={l.statusCode} />
                </td>
                <td class={`num ${l.slow ? "t-warning" : ""}`}>
                  {fMs(l.responseTime)}
                </td>
                <td class="num">{fBytes(l.bytesSent)}</td>
              </tr>
            ))}
            {!list.total && (
              <tr>
                <td class="empty" colSpan={6}>
                  {live.logs.length
                    ? "No requests match these filters."
                    : "No requests logged yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <Pager list={list} noun="requests" />
      </div>

      <Dialog
        open={selected !== null}
        onClose={() => setSelected(null)}
        drawer
        labelId="log-title"
        title={
          selected && (
            <div style={{ display: "grid", gap: 6 }}>
              <h2 class="mono" style={{ overflowWrap: "anywhere" }}>
                {selected.method} {selected.path}
              </h2>
              <div style={{ display: "flex", gap: 8 }}>
                <StatusBadge code={selected.statusCode} />
                <span class={`num ${selected.slow ? "t-warning" : ""}`}>
                  {fMs(selected.responseTime)}
                </span>
              </div>
            </div>
          )
        }
        footer={
          <button type="button" class="btn" onClick={copy}>
            <Copy size={14} aria-hidden="true" />{" "}
            {copied ? "Copied" : "Copy as JSON"}
          </button>
        }
      >
        {selected && <LogDetail log={selected} />}
      </Dialog>
    </>
  );
}
