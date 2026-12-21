import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import {
  api,
  isFeatureOn,
  type BlockedEvent,
  type CompressedEvent,
  type Metrics,
} from "../api";
import { usePagedList } from "../hooks/usePagedList";
import {
  Card,
  ConfirmDialog,
  FeatureOff,
  MethodBadge,
  Pager,
  SearchBox,
  SortHeader,
} from "../components/ui";
import { fBytes, fDuration, fNum, fTime } from "../utils/format";

function CacheCard({
  data,
  onCleared,
}: {
  data: Metrics;
  onCleared: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = data.settings?.cache;

  const clear = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("cache/clear", { method: "POST" });
      setConfirm(false);
      onCleared();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Cache"
      right={
        isFeatureOn(data, "cache") && (
          <button type="button" class="btn" onClick={() => setConfirm(true)}>
            <Trash2 size={14} aria-hidden="true" /> Clear cache
          </button>
        )
      }
    >
      {isFeatureOn(data, "cache") ? (
        <>
          <div class="big">{data.cacheHitRate}% hit rate</div>
          <div class="meter" style={{ margin: "10px 0 14px" }}>
            <span style={{ width: `${data.cacheHitRate}%` }} />
          </div>
          <dl class="stat-list">
            <dt>Hits / misses</dt>
            <dd>
              {fNum(data.cacheHits)} / {fNum(data.cacheMisses)}
            </dd>
            <dt>Entries</dt>
            <dd>
              {fNum(data.cacheSize)}
              {s ? ` of ${fNum(s.maxSize)}` : ""}
            </dd>
            {s && (
              <>
                <dt>TTL</dt>
                <dd>{fDuration(s.ttl)}</dd>
                <dt>Store</dt>
                <dd>{s.store === "redis" ? "Redis" : "In memory"}</dd>
              </>
            )}
          </dl>
        </>
      ) : (
        <FeatureOff what="Caching" option="cache: {}" />
      )}
      <ConfirmDialog
        open={confirm}
        title="Clear the response cache?"
        message="Every cached response is removed. The next request to each route goes to your handlers."
        confirmLabel={busy ? "Clearing…" : "Clear cache"}
        busy={busy}
        error={error}
        onConfirm={clear}
        onCancel={() => {
          setConfirm(false);
          setError(null);
        }}
      />
    </Card>
  );
}

function CompressionCard({ data }: { data: Metrics }) {
  const c = data.compression;
  const s = data.settings?.compression;
  return (
    <Card title="Compression">
      {isFeatureOn(data, "compression") && c ? (
        <>
          <div class="big">{fBytes(c.bytesSaved)} saved</div>
          <dl class="stat-list" style={{ marginTop: 14 }}>
            <dt>Responses compressed</dt>
            <dd>{fNum(c.responses)}</dd>
            <dt>Before / after</dt>
            <dd>
              {fBytes(c.originalBytes)} / {fBytes(c.compressedBytes)}
            </dd>
            <dt>Saved</dt>
            <dd>{c.ratio}%</dd>
            {s && (
              <>
                <dt>Threshold</dt>
                <dd>{fBytes(s.threshold)}</dd>
              </>
            )}
          </dl>
        </>
      ) : (
        <FeatureOff what="Compression" option="compression: true" />
      )}
    </Card>
  );
}

function RateLimitCard({ data }: { data: Metrics }) {
  const s = data.settings?.rateLimit;
  const top = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of data.blockedEvents)
      counts.set(e.ip, (counts.get(e.ip) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1])[0];
  }, [data.blockedEvents]);
  return (
    <Card title="Rate limiting">
      {isFeatureOn(data, "rateLimit") ? (
        <>
          <div class="big">{fNum(data.rateLimitHits)} blocked</div>
          <dl class="stat-list" style={{ marginTop: 14 }}>
            {s && (
              <>
                <dt>Limit</dt>
                <dd>
                  {fNum(s.max)} per {fDuration(s.windowMs)} per IP
                </dd>
              </>
            )}
            <dt>Top IP (latest {data.blockedEvents.length})</dt>
            <dd>{top ? `${top[0]} · ${fNum(top[1])}` : "—"}</dd>
          </dl>
        </>
      ) : (
        <FeatureOff what="Rate limiting" option="rateLimit: {}" />
      )}
    </Card>
  );
}

const blockedSort = (e: BlockedEvent, key: string) =>
  key === "timestamp" ? e.timestamp : key === "ip" ? e.ip : e.path;

function BlockedTable({ events }: { events: BlockedEvent[] }) {
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    const q = query.toLowerCase();
    return events.filter(
      (e) => !q || e.ip.includes(q) || e.path.toLowerCase().includes(q),
    );
  }, [events, query]);
  const list = usePagedList(rows, {
    resetKey: query,
    defaultSort: { key: "timestamp", dir: "desc" },
    sortValue: blockedSort,
  });
  return (
    <Card
      title="Blocked requests"
      right={
        <SearchBox
          value={query}
          onInput={setQuery}
          placeholder="Filter by IP or path…"
        />
      }
    >
      <p class="faint" style={{ marginTop: 0 }}>
        The latest 100 blocked requests.
      </p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <SortHeader list={list} col="timestamp">
                Time
              </SortHeader>
              <SortHeader list={list} col="ip">
                IP
              </SortHeader>
              <th>Method</th>
              <SortHeader list={list} col="path">
                Path
              </SortHeader>
            </tr>
          </thead>
          <tbody>
            {list.pageItems.map((e, i) => (
              <tr key={`${e.timestamp}-${i}`}>
                <td class="mono">{fTime(e.timestamp)}</td>
                <td class="mono">{e.ip}</td>
                <td>
                  <MethodBadge method={e.method} />
                </td>
                <td class="path" title={e.path}>
                  {e.path}
                </td>
              </tr>
            ))}
            {!list.total && (
              <tr>
                <td class="empty" colSpan={4}>
                  {events.length
                    ? "No blocked requests match."
                    : "No requests have been blocked."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <Pager list={list} noun="blocked requests" />
      </div>
    </Card>
  );
}

const compressedSort = (e: CompressedEvent, key: string) =>
  key === "path" ? e.path : (e[key as keyof CompressedEvent] as number);

function CompressedTable({ events }: { events: CompressedEvent[] }) {
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    const q = query.toLowerCase();
    return events.filter((e) => !q || e.path.toLowerCase().includes(q));
  }, [events, query]);
  const list = usePagedList(rows, {
    resetKey: query,
    defaultSort: { key: "timestamp", dir: "desc" },
    sortValue: compressedSort,
  });
  return (
    <Card
      title="Compressed responses"
      right={
        <SearchBox
          value={query}
          onInput={setQuery}
          placeholder="Filter by path…"
        />
      }
    >
      <p class="faint" style={{ marginTop: 0 }}>
        The latest 100 compressed responses. Totals above count all of them.
      </p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <SortHeader list={list} col="timestamp">
                Time
              </SortHeader>
              <th>Method</th>
              <SortHeader list={list} col="path">
                Path
              </SortHeader>
              <SortHeader list={list} col="originalSize" num>
                Original
              </SortHeader>
              <SortHeader list={list} col="compressedSize" num>
                Compressed
              </SortHeader>
              <SortHeader list={list} col="ratio" num>
                Saved
              </SortHeader>
            </tr>
          </thead>
          <tbody>
            {list.pageItems.map((e, i) => (
              <tr key={`${e.timestamp}-${i}`}>
                <td class="mono">{fTime(e.timestamp)}</td>
                <td>
                  <MethodBadge method={e.method} />
                </td>
                <td class="path" title={e.path}>
                  {e.path}
                </td>
                <td class="num">{fBytes(e.originalSize)}</td>
                <td class="num">{fBytes(e.compressedSize)}</td>
                <td class="num">{e.ratio}%</td>
              </tr>
            ))}
            {!list.total && (
              <tr>
                <td class="empty" colSpan={6}>
                  {events.length
                    ? "No responses match."
                    : "Nothing compressed yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <Pager list={list} noun="responses" />
      </div>
    </Card>
  );
}

export function TrafficPage({
  data,
  refresh,
}: {
  data: Metrics;
  refresh: () => void;
}) {
  return (
    <>
      <div class="grid cols-3">
        <CacheCard data={data} onCleared={refresh} />
        <CompressionCard data={data} />
        <RateLimitCard data={data} />
      </div>
      {isFeatureOn(data, "rateLimit") && (
        <BlockedTable events={data.blockedEvents} />
      )}
      {isFeatureOn(data, "compression") && (
        <CompressedTable events={data.compressedEvents} />
      )}
    </>
  );
}
