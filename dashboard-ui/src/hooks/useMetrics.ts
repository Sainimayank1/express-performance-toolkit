import { useCallback, useEffect, useState } from "react";
import { api, type Metrics } from "../api";

const POLL_MS = 3000;

/**
 * Polls the metrics API. A failed poll keeps the last good data and reports
 * the error, so a blip shows a banner instead of replacing the dashboard.
 */
export function useMetrics(enabled: boolean) {
  const [data, setData] = useState<Metrics | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const m = await api<Metrics>("metrics");
        if (!live) return;
        setData(m);
        setError(null);
        setUpdatedAt(Date.now());
      } catch (e) {
        if (live) setError(e as Error);
      }
      if (live) timer = setTimeout(poll, POLL_MS);
    };
    poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [enabled, tick]);

  return { data, error, updatedAt, refresh };
}
