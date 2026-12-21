import { useMemo, useState } from "react";
import { Braces, Download } from "lucide-react";
import type { Metrics, RouteStats } from "../api";
import { usePagedList } from "../hooks/usePagedList";
import {
  MethodBadge,
  Pager,
  SearchBox,
  Segmented,
  SortHeader,
} from "../components/ui";
import {
  downloadCSV,
  downloadJSON,
  fBytes,
  fNum,
  splitRouteKey,
} from "../utils/format";

const METHODS = ["ALL", "GET", "POST", "PUT", "PATCH", "DELETE"] as const;

interface Row extends RouteStats {
  key: string;
  method: string;
  path: string;
  errors: number;
  errorPct: number;
}

const sortValue = (r: Row, key: string) =>
  key === "path" ? r.path : (r[key as keyof Row] as number);

export function RoutesPage({ data }: { data: Metrics }) {
  const [query, setQuery] = useState("");
  const [method, setMethod] = useState<(typeof METHODS)[number]>("ALL");
  const [errorsOnly, setErrorsOnly] = useState(false);

  const rows = useMemo(() => {
    const q = query.toLowerCase();
    return Object.entries(data.routes)
      .map(([key, r]): Row => {
        const [m, path] = splitRouteKey(key);
        const errors = r.errorCount ?? 0;
        return {
          ...r,
          key,
          method: m,
          path,
          errors,
          errorPct: r.count ? Math.round((errors / r.count) * 1000) / 10 : 0,
        };
      })
      .filter(
        (r) =>
          (method === "ALL" || r.method === method) &&
          (!errorsOnly || r.errors > 0) &&
          (!q || r.path.toLowerCase().includes(q)),
      );
  }, [data.routes, query, method, errorsOnly]);

  const list = usePagedList(rows, {
    resetKey: `${query}|${method}|${errorsOnly}`,
    defaultSort: { key: "avgTime", dir: "desc" },
    sortValue,
  });

  const exportRows = () =>
    rows.map((r) => ({
      method: r.method,
      route: r.path,
      requests: r.count,
      avgMs: r.avgTime,
      errors: r.errors,
      errorPct: r.errorPct,
      slow: r.slowCount,
      highQuery: r.highQueryCount,
      rateLimited: r.rateLimitHits,
      avgBytes: r.avgSize,
    }));
  const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");

  return (
    <>
      <div class="toolbar">
        <SearchBox
          value={query}
          onInput={setQuery}
          placeholder="Filter routes…"
        />
        <Segmented
          label="Method"
          options={METHODS}
          value={method}
          onChange={setMethod}
          format={(m) => (m === "ALL" ? "All" : m)}
        />
        <label class="switch">
          <input
            type="checkbox"
            checked={errorsOnly}
            onChange={(e) => setErrorsOnly(e.currentTarget.checked)}
          />
          Errors only
        </label>
        <div class="right">
          <button
            type="button"
            class="btn"
            disabled={!rows.length}
            onClick={() => downloadCSV(exportRows(), `ept-routes-${stamp}`)}
          >
            <Download size={14} aria-hidden="true" /> CSV
          </button>
          <button
            type="button"
            class="btn"
            disabled={!rows.length}
            onClick={() => downloadJSON(exportRows(), `ept-routes-${stamp}`)}
          >
            <Braces size={14} aria-hidden="true" /> JSON
          </button>
        </div>
      </div>
      <p class="faint" style={{ margin: 0 }}>
        Grouped by route pattern. Up to 200 routes are tracked; later ones are
        counted under <code>[Other]</code>. Unmatched 404s share{" "}
        <code>[unmatched]</code>.
      </p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Method</th>
              <SortHeader list={list} col="path">
                Route
              </SortHeader>
              <SortHeader list={list} col="count" num>
                Requests
              </SortHeader>
              <SortHeader list={list} col="avgTime" num>
                Avg ms
              </SortHeader>
              <SortHeader list={list} col="errors" num>
                Errors
              </SortHeader>
              <SortHeader list={list} col="errorPct" num>
                Error %
              </SortHeader>
              <SortHeader list={list} col="slowCount" num>
                Slow
              </SortHeader>
              <SortHeader list={list} col="highQueryCount" num>
                High-query
              </SortHeader>
              <SortHeader list={list} col="rateLimitHits" num>
                Rate-limited
              </SortHeader>
              <SortHeader list={list} col="avgSize" num>
                Avg size
              </SortHeader>
            </tr>
          </thead>
          <tbody>
            {list.pageItems.map((r) => (
              <tr key={r.key}>
                <td>
                  <MethodBadge method={r.method} />
                </td>
                <td class="path" title={r.path}>
                  {r.path}
                </td>
                <td class="num">{fNum(r.count)}</td>
                <td class="num">{fNum(r.avgTime)}</td>
                <td class="num">{fNum(r.errors)}</td>
                <td
                  class={`num ${r.errorPct >= 5 ? "t-error" : r.errorPct >= 1 ? "t-warning" : ""}`}
                >
                  {r.errorPct}%
                </td>
                <td class="num">{fNum(r.slowCount)}</td>
                <td class="num">{fNum(r.highQueryCount)}</td>
                <td class="num">{fNum(r.rateLimitHits)}</td>
                <td class="num">{fBytes(r.avgSize)}</td>
              </tr>
            ))}
            {!list.total && (
              <tr>
                <td class="empty" colSpan={10}>
                  {Object.keys(data.routes).length
                    ? "No routes match these filters."
                    : "No requests recorded yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <Pager list={list} noun="routes" />
      </div>
    </>
  );
}
