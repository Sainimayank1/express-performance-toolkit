import { AlertCircle, Check, Clipboard, Clock, Globe, Terminal, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { LogEntry } from "../hooks/useMetrics";
import { fTime, getStatusClass, getTimeClass } from "../utils/formatters";

interface LogDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  log: LogEntry | null;
}

export function LogDetailsModal({ isOpen, onClose, log }: LogDetailsModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  if (!isOpen || !log) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(JSON.stringify(log, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const hasBody = log.body && Object.keys(log.body).length > 0;
  const hasError = !!log.error;

  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content animate-in"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: "700px", width: "90%" }}
      >
        <div className="modal-header">
          <div className="modal-title">
            <Terminal size={20} className="val-cyan" style={{ marginRight: 10 }} />
            Request Details
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button className="nav-btn" onClick={handleCopy} title="Copy Log JSON" style={{ padding: "6px" }}>
              {copied ? <Check size={16} className="val-emerald" /> : <Clipboard size={16} />}
            </button>
            <button className="modal-close" onClick={onClose}>
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {/* Metadata Grid */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
              gap: "12px",
              padding: "12px",
              borderRadius: "8px",
              background: "var(--bg-200)",
              border: "1px solid var(--border)",
            }}
          >
            <div>
              <div style={{ fontSize: "11px", color: "var(--text-400)" }}>METHOD & PATH</div>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "4px" }}>
                <span className={`badge badge-${log.method}`} style={{ fontSize: "10px" }}>
                  {log.method}
                </span>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: "12px", wordBreak: "break-all" }}>
                  {log.path}
                </span>
              </div>
            </div>

            <div>
              <div style={{ fontSize: "11px", color: "var(--text-400)" }}>STATUS</div>
              <div
                className={`status-code ${getStatusClass(log.statusCode)}`}
                style={{ fontSize: "13px", fontWeight: "600", marginTop: "4px" }}
              >
                {log.statusCode}
              </div>
            </div>

            <div>
              <div style={{ fontSize: "11px", color: "var(--text-400)" }}>LATENCY</div>
              <div
                className={getTimeClass(log.responseTime)}
                style={{ fontSize: "13px", fontWeight: "600", marginTop: "4px" }}
              >
                {log.responseTime}ms
              </div>
            </div>

            <div>
              <div style={{ fontSize: "11px", color: "var(--text-400)" }}>TIMESTAMP</div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                  fontSize: "12px",
                  color: "var(--text-200)",
                  marginTop: "4px",
                }}
              >
                <Clock size={12} />
                {fTime(log.timestamp)}
              </div>
            </div>

            <div>
              <div style={{ fontSize: "11px", color: "var(--text-400)" }}>CLIENT IP</div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                  fontSize: "12px",
                  color: "var(--text-200)",
                  marginTop: "4px",
                }}
              >
                <Globe size={12} />
                {log.ip || "unknown"}
              </div>
            </div>

            <div>
              <div style={{ fontSize: "11px", color: "var(--text-400)" }}>REQUEST ID</div>
              <div
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: "11px",
                  color: "var(--text-300)",
                  marginTop: "4px",
                }}
              >
                {log.requestId || "-"}
              </div>
            </div>
          </div>

          {/* User Agent */}
          {log.userAgent && (
            <div>
              <div style={{ fontSize: "12px", color: "var(--text-300)", marginBottom: "4px", fontWeight: "600" }}>
                User Agent
              </div>
              <div
                style={{
                  fontSize: "12px",
                  color: "var(--text-400)",
                  background: "var(--bg-200)",
                  padding: "8px 12px",
                  borderRadius: "6px",
                  border: "1px solid var(--border)",
                  fontFamily: "var(--font-mono)",
                }}
              >
                {log.userAgent}
              </div>
            </div>
          )}

          {/* Error Section */}
          {hasError && (
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "var(--accent-rose)", fontWeight: "600", fontSize: "12px", marginBottom: "6px" }}>
                <AlertCircle size={14} />
                Error Details
              </div>
              <pre
                style={{
                  margin: 0,
                  padding: "12px",
                  borderRadius: "6px",
                  background: "rgba(244,63,94,0.05)",
                  border: "1px solid rgba(244,63,94,0.2)",
                  color: "var(--accent-rose)",
                  fontFamily: "var(--font-mono)",
                  fontSize: "11px",
                  maxHeight: "220px",
                  overflowY: "auto",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-all",
                }}
              >
                {typeof log.error === "object"
                  ? log.error.stack || log.error.message || JSON.stringify(log.error, null, 2)
                  : String(log.error)}
              </pre>
            </div>
          )}

          {/* Request Body */}
          {hasBody && (
            <div>
              <div style={{ fontSize: "12px", color: "var(--text-300)", marginBottom: "4px", fontWeight: "600" }}>
                Request Body
              </div>
              <pre
                style={{
                  margin: 0,
                  padding: "12px",
                  borderRadius: "6px",
                  background: "var(--bg-200)",
                  border: "1px solid var(--border)",
                  color: "var(--text-200)",
                  fontFamily: "var(--font-mono)",
                  fontSize: "11px",
                  maxHeight: "180px",
                  overflowY: "auto",
                  whiteSpace: "pre-wrap",
                }}
              >
                {JSON.stringify(log.body, null, 2)}
              </pre>
            </div>
          )}

          {!hasBody && !hasError && (
            <div style={{ textAlign: "center", color: "var(--text-400)", padding: "12px 0", fontSize: "12px" }}>
              No request body or error context captured for this request.
            </div>
          )}
        </div>

        <div className="modal-footer" style={{ padding: "12px 20px" }}>
          <button className="btn btn-secondary" onClick={onClose} style={{ marginLeft: "auto", padding: "6px 16px" }}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
