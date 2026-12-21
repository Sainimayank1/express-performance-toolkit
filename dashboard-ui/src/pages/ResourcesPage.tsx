import { CircleCheck, CircleX } from "lucide-react";
import { historyWindow, isFeatureOn, type Metrics } from "../api";
import { LineChart } from "../components/LineChart";
import { Card, FeatureOff, Kpi } from "../components/ui";
import { fBytes, fMs, fTime } from "../utils/format";

const pct = (v: number) => `${Math.round(v)}%`;
const mb = (v: number) => `${Math.round(v)} MB`;

function HealthCard({ data }: { data: Metrics }) {
  const s = data.settings?.health;
  const last = data.lastHealthCheck;
  if (!isFeatureOn(data, "health")) {
    return (
      <Card title="Health endpoint">
        <FeatureOff what="The health endpoint" option="health: true" />
      </Card>
    );
  }
  return (
    <Card title="Health endpoint">
      <dl class="stat-list">
        {s && (
          <>
            <dt>Path</dt>
            <dd>{s.path}</dd>
          </>
        )}
        <dt>Last request</dt>
        <dd>
          {last
            ? `${last.statusCode} ${last.status === "ok" ? "OK" : "Error"} · at ${fTime(last.timestamp)}`
            : "None yet"}
        </dd>
      </dl>
      {s && s.checks.length > 0 && (
        <ul class="legend">
          {s.checks.map((name) => {
            const r = last?.checks[name];
            return (
              <li key={name}>
                {r === "ok" ? (
                  <CircleCheck
                    size={14}
                    className="t-success"
                    aria-hidden="true"
                  />
                ) : r === "failed" ? (
                  <CircleX size={14} className="t-error" aria-hidden="true" />
                ) : (
                  <span class="sw" style={{ background: "var(--text-3)" }} />
                )}
                <span class="num">{name}</span>
                <span class={`v ${r === "failed" ? "t-error" : ""}`}>
                  {r ?? "not run yet"}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p class="faint" style={{ marginBottom: 0 }}>
        Results come from the last request a load balancer or probe made; the
        dashboard doesn't call it.
      </p>
    </Card>
  );
}

export function ResourcesPage({ data }: { data: Metrics }) {
  const mem = data.memoryUsage;
  const sys = data.systemInfo;
  const cpu = data.cpuUsage;
  const history = data.history ?? [];
  const heapPct = mem.heapLimit ? (mem.heapUsed / mem.heapLimit) * 100 : 0;
  const historyOn = isFeatureOn(data, "history");
  const chart = (
    title: string,
    key: "cpuPercent" | "memoryUsed" | "eventLoopLag",
    format: (v: number) => string,
  ) => (
    <Card title={`${title}, last ${historyWindow(data)}`}>
      {historyOn ? (
        <LineChart
          points={history.map((h) => ({ t: h.timestamp, v: h[key] }))}
          label={title}
          format={format}
          height={160}
        />
      ) : (
        <FeatureOff what="History" option="history: true" />
      )}
    </Card>
  );

  return (
    <>
      <div class="grid cols-4">
        <Kpi
          label="Process CPU"
          value={pct(cpu.user + cpu.system)}
          sub={`of one core · user ${pct(cpu.user)} · system ${pct(cpu.system)}`}
        />
        <Kpi
          label="Machine CPU"
          value={pct(cpu.percent)}
          sub={`all ${sys.cpus} cores, last second`}
        />
        <Kpi
          label="Heap used"
          value={fBytes(mem.heapUsed)}
          tone={heapPct >= 90 ? "error" : heapPct >= 75 ? "warning" : undefined}
          sub={`${pct(heapPct)} of ${fBytes(mem.heapLimit)} limit`}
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
          sub="mean delay, last second"
        />
      </div>
      <div class="grid cols-3">
        {chart("Machine CPU", "cpuPercent", pct)}
        {chart("Heap used", "memoryUsed", mb)}
        {chart("Event loop lag", "eventLoopLag", fMs)}
      </div>
      <div class="grid cols-3">
        <Card title="Memory">
          <dl class="stat-list">
            <dt>RSS</dt>
            <dd>{fBytes(mem.rss)}</dd>
            <dt>Heap used / total</dt>
            <dd>
              {fBytes(mem.heapUsed)} / {fBytes(mem.heapTotal)}
            </dd>
            <dt>Heap limit</dt>
            <dd>{fBytes(mem.heapLimit)}</dd>
            <dt>External</dt>
            <dd>{fBytes(mem.external)}</dd>
          </dl>
        </Card>
        <Card title="System">
          <dl class="stat-list">
            <dt>Host</dt>
            <dd>{sys.hostname}</dd>
            <dt>Node</dt>
            <dd>{sys.nodeVersion}</dd>
            <dt>Platform</dt>
            <dd>
              {sys.platform} / {sys.arch}
            </dd>
            <dt>CPUs</dt>
            <dd>{sys.cpus}</dd>
            <dt>Machine memory free</dt>
            <dd>
              {fBytes(sys.freeMemory)} of {fBytes(sys.totalMemory)}
            </dd>
            <dt>Process ID</dt>
            <dd>{sys.processId}</dd>
          </dl>
        </Card>
        <HealthCard data={data} />
      </div>
    </>
  );
}
