import { useState } from "react";
import type { ComponentChildren } from "preact";
import {
  ArrowLeftRight,
  Cpu,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Menu,
  Moon,
  RotateCcw,
  Route,
  ScrollText,
  Sun,
} from "lucide-react";
import type { Metrics } from "../api";
import type { Page } from "../hooks/useHashRoute";
import { useNow } from "../hooks/useNow";
import { fClock, fDuration } from "../utils/format";

const NAV: { page: Page; label: string; Icon: typeof Route }[] = [
  { page: "overview", label: "Overview", Icon: LayoutDashboard },
  { page: "routes", label: "Routes", Icon: Route },
  { page: "logs", label: "Logs", Icon: ScrollText },
  { page: "traffic", label: "Traffic", Icon: ArrowLeftRight },
  { page: "resources", label: "Resources", Icon: Cpu },
  { page: "insights", label: "Insights", Icon: Lightbulb },
];

export function Shell(props: {
  page: Page;
  data: Metrics;
  connected: boolean;
  updatedAt: number | null;
  banner?: ComponentChildren;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onReset: () => void;
  onSignOut?: () => void;
  children: ComponentChildren;
}) {
  const { data, page } = props;
  const [navOpen, setNavOpen] = useState(false);
  const now = useNow();
  const issues = data.insights.filter((i) => i.type !== "info").length;
  const start = data.startTime ?? (props.updatedAt ?? now) - data.uptime;

  return (
    <div class={`app ${navOpen ? "nav-open" : ""}`}>
      <aside class="sidebar" aria-label="Main">
        <div class="brand">EPT</div>
        <div class="brand-sub">Performance toolkit</div>
        <nav class="nav">
          {NAV.map(({ page: p, label, Icon }) => (
            <a
              key={p}
              href={`#/${p}`}
              aria-current={p === page ? "page" : undefined}
              onClick={() => setNavOpen(false)}
            >
              <Icon size={16} aria-hidden="true" />
              {label}
              {p === "insights" && issues > 0 && (
                <span class="count" aria-label={`${issues} warnings`}>
                  {issues}
                </span>
              )}
            </a>
          ))}
        </nav>
        <div class="sidebar-foot">
          <span title="Host name">{data.systemInfo.hostname}</span>
          <span>Node {data.systemInfo.nodeVersion}</span>
          <span>
            <span class={`dot ${props.connected ? "ok" : "bad"}`} />{" "}
            {props.connected ? "Connected" : "Disconnected"}
          </span>
        </div>
      </aside>

      <div class="main" onClick={() => navOpen && setNavOpen(false)}>
        <header class="topbar">
          <button
            type="button"
            class="btn ghost icon menu-btn"
            aria-label="Open menu"
            aria-expanded={navOpen}
            onClick={(e) => {
              e.stopPropagation();
              setNavOpen(true);
            }}
          >
            <Menu size={18} />
          </button>
          <h1>{NAV.find((n) => n.page === page)?.label}</h1>
          <div class="meta" aria-live="polite">
            <span class={`dot ${props.connected ? "ok" : "bad"}`} />
            {props.updatedAt
              ? `Updated ${fDuration(now - props.updatedAt)} ago`
              : "Waiting for data"}
            <span class="since">
              · Since {fClock(start)} ({fDuration(data.uptime)})
            </span>
          </div>
          <div class="actions">
            <button
              type="button"
              class="btn ghost icon"
              aria-label={`Switch to ${props.theme === "dark" ? "light" : "dark"} theme`}
              onClick={props.onToggleTheme}
            >
              {props.theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button type="button" class="btn" onClick={props.onReset}>
              <RotateCcw size={14} aria-hidden="true" />
              <span class="hide-sm">Reset metrics</span>
            </button>
            {props.onSignOut && (
              <button type="button" class="btn ghost" onClick={props.onSignOut}>
                <LogOut size={14} aria-hidden="true" />
                <span class="hide-sm">Sign out</span>
              </button>
            )}
          </div>
        </header>
        {props.banner}
        <main class="content">{props.children}</main>
      </div>
    </div>
  );
}
