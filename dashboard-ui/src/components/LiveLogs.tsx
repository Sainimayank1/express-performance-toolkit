import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import type { LogEntry } from "../hooks/useMetrics";
import { downloadCSV } from "../utils/exportUtils";
import { fTime, getStatusClass, getTimeClass } from "../utils/formatters";
import { LogDetailsModal } from "./LogDetailsModal";

export function LiveLogs({
  logs,
  loggingInfo,
}: {
  logs: LogEntry[];
  loggingInfo?: {
    enabled: boolean;
    fileEnabled: boolean;
    fileName?: string;
  };
}) {
  const [filter, setFilter] = useState<"all" | "slow" | "cached" | "errors">("all");
  const [methodFilter, setMethodFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [isLive, setIsLive] = useState(true);
  const [localLogs, setLocalLogs] = useState<LogEntry[]>([]);
  const [selectedLog, setSelectedLog] = useState<LogEntry | null>(null);

  const handleDownloadServerLog = () => {
    if (!loggingInfo?.fileEnabled) return;
    const a = document.createElement("a");
    a.href = "./api/logs/download";
    a.download = "";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // Sync with logs prop but keep streamed logs
  useEffect(() => {
    setLocalLogs((prev) => {
      const existing = new Set(prev.map((l) => `${l.timestamp}-${l.requestId || l.path}`));
      const newItems = logs.filter((l) => !existing.has(`${l.timestamp}-${l.requestId || l.path}`));
      if (newItems.length === 0) return prev;

      const merged = [...newItems, ...prev];
      merged.sort((a, b) => b.timestamp - a.timestamp);
      return merged.slice(0, 200);
    });
  }, [logs]);

  // Set up EventSource for SSE live streaming
  useEffect(() => {
    if (!isLive) return;

    const url = "./api/logs/stream";
    const eventSource = new EventSource(url, { withCredentials: true });

    eventSource.onmessage = (event) => {
      try {
        const log: LogEntry = JSON.parse(event.data);
        setLocalLogs((prev) => {
          const key = `${log.timestamp}-${log.requestId || log.path}`;
          if (prev.some((l) => `${l.timestamp}-${l.requestId || l.path}` === key)) {
            return prev;
          }
          const merged = [log, ...prev];
          return merged.slice(0, 200);
        });
      } catch (err) {
        console.error("Failed to parse live log:", err);
      }
    };

    eventSource.onerror = (err) => {
      console.warn("EventSource failed, reconnecting...", err);
    };

    return () => {
      eventSource.close();
    };
  }, [isLive]);

  let filtered = localLogs;
  if (filter === "slow") filtered = localLogs.filter((l) => l.slow);
  else if (filter === "cached") filtered = localLogs.filter((l) => l.cached);
  else if (filter === "errors") filtered = localLogs.filter((l) => l.statusCode >= 400);

  if (methodFilter !== "ALL") {
    filtered = filtered.filter((l) => l.method === methodFilter);
  }

  if (search) {
    const terms = search.toLowerCase().split(" ").filter(Boolean);
    filtered = filtered.filter((l) => {
      const logStr = `${l.method} ${l.path} ${l.requestId || ""} ${l.statusCode}`.toLowerCase();
      return terms.every((term) => logStr.includes(term));
    });
  }

  const handleExportCSV = () => {
    downloadCSV(filtered, `ept-logs-${new Date().getTime()}`);
  };

  const methods = ["ALL", "GET", "POST", "PUT", "DELETE", "PATCH"];

  return (
    <div className="panel animate-in delay-5" style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div className="panel-header" style={{ flexWrap: "wrap", gap: "12px" }}>
        <div className="panel-title" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span>📋 Live Request Stream</span>
          <button
            onClick={() => setIsLive(!isLive)}
            className="nav-btn"
            style={{
              width: "auto",
              height: "26px",
              borderRadius: "6px",
              padding: "3px 8px",
              fontSize: "11px",
              display: "flex",
              alignItems: "center",
              gap: "5px",
              background: isLive ? "rgba(16,185,129,0.15)" : "var(--bg-300)",
              border: isLive ? "1px solid var(--accent-emerald)" : "1px solid var(--border)",
              color: isLive ? "var(--accent-emerald)" : "var(--text-300)",
              cursor: "pointer",
            }}
          >
            {isLive ? (
              <>
                <span className="pulse-dot" style={{ margin: 0, width: "6px", height: "6px", background: "var(--accent-emerald)" }}></span>
                Streaming
              </>
            ) : (
              <>
                <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "var(--text-400)" }}></span>
                Paused
              </>
            )}
          </button>
        </div>

        <div className="filters">
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter((e.target as HTMLSelectElement).value)}
            className="filter-select"
            style={{
              padding: "4px 8px",
              borderRadius: "4px",
              border: "1px solid var(--border)",
              background: "var(--bg-200)",
              color: "var(--text-100)",
              fontSize: "12px",
              marginRight: "8px",
            }}
          >
            {methods.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <button className={`filter-btn ${filter === "all" ? "active" : ""}`} onClick={() => setFilter("all")}>
            All
          </button>
          <button className={`filter-btn ${filter === "slow" ? "active" : ""}`} onClick={() => setFilter("slow")}>
            Slow
          </button>
          <button className={`filter-btn ${filter === "cached" ? "active" : ""}`} onClick={() => setFilter("cached")}>
            Cached
          </button>
          <button className={`filter-btn ${filter === "errors" ? "active" : ""}`} onClick={() => setFilter("errors")}>
            Errors
          </button>
        </div>

        <div className="search-box">
          <input
            type="text"
            placeholder="Search logs..."
            value={search}
            onChange={(e) => setSearch((e.target as HTMLInputElement).value)}
            style={{
              padding: "4px 8px",
              borderRadius: "4px",
              border: "1px solid var(--border)",
              background: "var(--bg-200)",
              color: "var(--text-100)",
              fontSize: "12px",
              width: "180px",
            }}
          />
        </div>

        <button
          onClick={handleDownloadServerLog}
          className="nav-btn"
          disabled={!loggingInfo?.fileEnabled}
          title={
            !loggingInfo?.enabled
              ? "Logging is disabled"
              : !loggingInfo?.fileEnabled
                ? "File logging is not configured"
                : `Download server log file (${loggingInfo.fileName})`
          }
          style={{
            width: "auto",
            height: "28px",
            padding: "0 12px",
            fontSize: "12px",
            display: "flex",
            alignItems: "center",
            gap: "6px",
            opacity: loggingInfo?.fileEnabled ? 1 : 0.5,
            cursor: loggingInfo?.fileEnabled ? "pointer" : "not-allowed",
            marginRight: "8px",
            whiteSpace: "nowrap",
            borderRadius: "6px",
          }}
        >
          <Download size={14} /> Download Server Log
        </button>

        <button
          onClick={handleExportCSV}
          className="nav-btn"
          title="Export as CSV"
          style={{
            width: "auto",
            height: "28px",
            padding: "0 12px",
            fontSize: "12px",
            display: "flex",
            alignItems: "center",
            gap: "6px",
            whiteSpace: "nowrap",
            borderRadius: "6px",
          }}
        >
          <Download size={14} /> Export CSV
        </button>
      </div>
      <div className="panel-body" style={{ padding: 0, flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>
        {loggingInfo && !loggingInfo.enabled && (
          <div style={{
            background: "rgba(244, 63, 94, 0.08)",
            borderBottom: "1px solid rgba(244, 63, 94, 0.15)",
            color: "var(--accent-rose)",
            padding: "10px 16px",
            fontSize: "12px",
            fontWeight: 500,
            display: "flex",
            alignItems: "center",
            gap: "8px"
          }}>
            <span>⚠️ Request logging middleware is disabled in configuration. Enable it by passing <code>logging: true</code> in the toolkit options.</span>
          </div>
        )}
        {loggingInfo && loggingInfo.enabled && !loggingInfo.fileEnabled && (
          <div style={{
            background: "rgba(245, 158, 11, 0.08)",
            borderBottom: "1px solid rgba(245, 158, 11, 0.15)",
            color: "var(--accent-amber)",
            padding: "10px 16px",
            fontSize: "12px",
            fontWeight: 500,
            display: "flex",
            alignItems: "center",
            gap: "8px"
          }}>
            <span>⚠️ File logging is disabled. Configure <code>logging: {`{ file: "path/to/file.log" }`}</code> to save logs to a file.</span>
          </div>
        )}
        <div className="table-container" style={{ flex: 1, overflowY: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Method</th>
                <th style={{ width: "35%" }}>Path</th>
                <th>Request ID</th>
                <th>Status</th>
                <th>Latency</th>
                <th>Cache</th>
                <th>Captured</th>
                <th>Flags</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="empty-state">
                    <div className="empty-icon">✨</div>
                    <p>No matching requests found</p>
                  </td>
                </tr>
              ) : (
                filtered.map((log, i) => {
                  const flag = log.slow ? (
                    <span className="fire-icon" title="Slow Request">
                      ⚠️
                    </span>
                  ) : log.highQueries ? (
                    <span style={{ color: "var(--accent-amber)" }} title="High DB Queries">
                      ⚠️
                    </span>
                  ) : (
                    "-"
                  );

                  const captures = [];
                  if (log.body && Object.keys(log.body).length > 0) {
                    captures.push(
                      <span
                        key="body"
                        style={{
                          background: "rgba(6,182,212,0.1)",
                          color: "var(--accent-cyan)",
                          padding: "2px 4px",
                          borderRadius: "4px",
                          fontSize: "9px",
                          fontWeight: 600,
                          marginRight: "4px",
                        }}
                        title="Captured Request Body"
                      >
                        BODY
                      </span>
                    );
                  }
                  if (log.error) {
                    captures.push(
                      <span
                        key="error"
                        style={{
                          background: "rgba(244,63,94,0.1)",
                          color: "var(--accent-rose)",
                          padding: "2px 4px",
                          borderRadius: "4px",
                          fontSize: "9px",
                          fontWeight: 600,
                        }}
                        title="Captured Error Details"
                      >
                        ERR
                      </span>
                    );
                  }

                  return (
                    <tr
                      key={i}
                      onClick={() => setSelectedLog(log)}
                      style={{
                        cursor: "pointer",
                        transition: "background 0.1s ease",
                        ...(log.statusCode >= 500
                          ? { background: "rgba(244,63,94,0.02)" }
                          : log.slow
                            ? { background: "rgba(245,158,11,0.02)" }
                            : {}),
                      }}
                      className="log-row"
                    >
                      <td style={{ color: "var(--text-300)", fontFamily: "var(--font-mono)", fontSize: "11px" }}>
                        {fTime(log.timestamp)}
                      </td>
                      <td>
                        <span className={`badge badge-${log.method}`}>{log.method}</span>
                      </td>
                      <td className="route-path" style={{ wordBreak: "break-all" }}>
                        {log.path}
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: "11px", color: "var(--text-400)" }}>
                        {log.requestId || "-"}
                      </td>
                      <td className={`status-code ${getStatusClass(log.statusCode)}`} style={{ textAlign: "left" }}>
                        {log.statusCode}
                      </td>
                      <td className={getTimeClass(log.responseTime)} style={{ fontWeight: 600 }}>
                        {log.responseTime}ms
                      </td>
                      <td>
                        {log.cached ? (
                          <span className="badge cache-hit">HIT</span>
                        ) : (
                          <span className="badge cache-miss">MISS</span>
                        )}
                      </td>
                      <td>{captures.length > 0 ? captures : "-"}</td>
                      <td>{flag}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <LogDetailsModal isOpen={!!selectedLog} onClose={() => setSelectedLog(null)} log={selectedLog} />
    </div>
  );
}
