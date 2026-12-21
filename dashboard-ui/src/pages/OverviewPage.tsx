import { useState } from "react";
import { historyWindow, isFeatureOn, type Metrics } from "../api";
import { LineChart } from "../components/LineChart";
import { InsightRow } from "./InsightsPage";
import {
  Card,
  FeatureOff,
  Kpi,
  MethodBadge,
  Segmented,
} from "../components/ui";
import {
  fBytes,
  fDuration,
  fMs,
  fNum,
  fTime,
  splitRouteKey,
} from "../utils/format";

const SERIES = ["Requests", "Errors", "Latency"] as const;

export function StatusCodes({ codes }: { codes: Record<string, number> }) {
  const groups = [
    { label: "2xx", name: "Success", color: "var(--c-success)", n: 0 },
    { label: "3xx", name: "Redirect", color: "var(--c-info)", n: 0 },
    { label: "4xx", name: "Client error", color: "var(--c-warning)", n: 0 },
    { label: "5xx", name: "Server error", color: "var(--c-error)", n: 0 },
  ];
  for (const [code, n] of Object.entries(codes)) {
    const g = groups[Math.floor(Number(code) / 100) - 2];
    if (g) g.n += n;
  }
  const total = groups.reduce((s, g) => s + g.n, 0);
  return (
    <>
      <div class="stack" aria-hidden="true">
        {total === 0 ? (
          <span style={{ flex: 1, background: "var(--surface-2)" }} />
        ) : (
          groups
            .filter((g) => g.n)
            .map((g) => (
              <span
                key={g.label}
                title={`${g.label} · ${fNum(g.n)}`}
                style={{ flex: g.n, background: g.color }}
              />
            ))
        )}
      </div>
      <ul class="legend">
        {groups.map((g) => (
          <li key={g.label}>
            <span class="sw" style={{ background: g.color }} />
            <span class="num">{g.label}</span>
            <span class="muted">{g.name}</span>
            <span class="v">{fNum(g.n)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function OverviewPage({ data }: { data: Metrics }) {
  const [series, setSeries] = useState<(typeof SERIES)[number]>("Requests");
  const history = data.history ?? [];
  const intervalMs = data.settings?.history.intervalMs ?? 30000;
  const last = history[history.length - 1];
  const historyOn = isFeatureOn(data, "history");
  const rate =
    historyOn && last
      ? `${(last.requests / (intervalMs / 1000)).toFixed(1)} req/s, last ${fDuration(intervalMs)}`
      : `${(data.totalRequests / Math.max(data.uptime / 1000, 1)).toFixed(1)} req/s since start`;
  const pct = data.responseTimePercentiles;
  const errorRate = data.errorRate ?? 0;
  const loggingOn = isFeatureOn(data, "logging");

  const slowest = Object.entries(data.routes)
    .sort(([, a], [, b]) => b.avgTime - a.avgTime)
    .slice(0, 5);

  const points = history.map((h) => ({
    t: h.timestamp,
    v:
      series === "Requests"
        ? h.requests
        : series === "Errors"
          ? h.errors
          : h.avgResponseTime,
  }));
  const lastBlock = data.blockedEvents[data.blockedEvents.length - 1];

  return (
    <>
      <div class="grid cols-5">
        <Kpi label="Requests" value={fNum(data.totalRequests)} sub={rate} />
        <Kpi
          label="Avg response"
          value={fMs(data.avgResponseTime)}
          sub={
            pct?.sampleSize
              ? `p95 ${fMs(pct.p95)} · p99 ${fMs(pct.p99)}`
              : "Percentiles need logging"
          }
        />
        <Kpi
          label="Error rate"
          value={`${errorRate}%`}
          tone={
            errorRate >= 5 ? "error" : errorRate >= 1 ? "warning" : undefined
          }
          sub={`${fNum(data.totalErrors ?? 0)} responses ≥ 400`}
        />
        <Kpi
          label="Slow requests"
          value={loggingOn ? fNum(data.slowRequests) : "—"}
          sub={
            loggingOn
              ? `≥ ${fMs(data.settings?.slowRequestThreshold ?? 1000)}`
              : "Logging is off"
          }
        />
        <Kpi
          label="Event loop lag"
          value={fMs(data.eventLoopLag)}
          tone={
            data.eventLoopLag >= 100
              ? "error"
              : data.eventLoopLag >= 50
                ? "warning"
                : undefined
          }
          sub="last second"
        />
      </div>

      <Card
        title={`Traffic, last ${historyWindow(data)}`}
        right={
          historyOn && (
            <Segmented
              label="Series"
              options={SERIES}
              value={series}
              onChange={setSeries}
            />
          )
        }
      >
        {historyOn ? (
          <LineChart
            points={points}
            label={`${series} per ${fDuration(intervalMs)}`}
            format={series === "Latency" ? fMs : (v) => fNum(Math.round(v))}
          />
        ) : (
          <FeatureOff what="History" option="history: true" />
        )}
      </Card>

      <div class="grid cols-2">
        <Card title="Status codes">
          <StatusCodes codes={data.statusCodes} />
        </Card>
        <Card
          title="Slowest routes"
          right={<a href="#/routes">All routes →</a>}
        >
          {slowest.length ? (
            <div class="scroll-x">
              <table>
                <thead>
                  <tr>
                    <th>Route</th>
                    <th class="num">Avg</th>
                    <th class="num">Calls</th>
                  </tr>
                </thead>
                <tbody>
                  {slowest.map(([key, r]) => {
                    const [method, path] = splitRouteKey(key);
                    return (
                      <tr key={key}>
                        <td class="path">
                          <MethodBadge method={method} /> {path}
                        </td>
                        <td class="num">{fMs(r.avgTime)}</td>
                        <td class="num">{fNum(r.count)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p class="muted">No requests yet.</p>
          )}
        </Card>
      </div>

      <div class="grid cols-4">
        <Card title="Cache">
          {isFeatureOn(data, "cache") ? (
            <>
              <div class="big">{data.cacheHitRate}% hit rate</div>
              <div class="meter" style={{ margin: "10px 0" }}>
                <span style={{ width: `${data.cacheHitRate}%` }} />
              </div>
              <div class="faint num">
                {fNum(data.cacheHits)} hits · {fNum(data.cacheMisses)} misses ·{" "}
                {fNum(data.cacheSize)} entries
              </div>
            </>
          ) : (
            <FeatureOff what="Caching" option="cache: {}" />
          )}
        </Card>
        <Card title="Compression">
          {isFeatureOn(data, "compression") && data.compression ? (
            <>
              <div class="big">{fBytes(data.compression.bytesSaved)} saved</div>
              <div class="faint num" style={{ marginTop: 10 }}>
                {data.compression.ratio}% smaller ·{" "}
                {fNum(data.compression.responses)} responses
              </div>
            </>
          ) : (
            <FeatureOff what="Compression" option="compression: true" />
          )}
        </Card>
        <Card title="Rate limiting">
          {isFeatureOn(data, "rateLimit") ? (
            <>
              <div class="big">{fNum(data.rateLimitHits)} blocked</div>
              <div class="faint num" style={{ marginTop: 10 }}>
                {lastBlock
                  ? `last block at ${fTime(lastBlock.timestamp)} · `
                  : "nothing blocked · "}
                <a href="#/traffic">details</a>
              </div>
            </>
          ) : (
            <FeatureOff what="Rate limiting" option="rateLimit: {}" />
          )}
        </Card>
        <Card title="Query helper">
          {isFeatureOn(data, "queryHelper") ? (
            <>
              <div class="big">{fNum(data.highQueryRequests)} high-query</div>
              <div class="faint" style={{ marginTop: 10 }}>
                requests over the query threshold
              </div>
            </>
          ) : (
            <FeatureOff what="Query tracking" option="queryHelper: true" />
          )}
        </Card>
      </div>

      <Card title="Insights" right={<a href="#/insights">All insights →</a>}>
        {data.insights.length ? (
          data.insights
            .slice(0, 3)
            .map((i) => <InsightRow key={i.key} insight={i} />)
        ) : (
          <p class="muted">No issues found.</p>
        )}
      </Card>
    </>
  );
}
