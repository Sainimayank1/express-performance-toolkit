import { useCallback, useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { api, setUnauthorizedHandler } from "./api";
import { useMetrics } from "./hooks/useMetrics";
import { useHashRoute } from "./hooks/useHashRoute";
import { Login } from "./components/Login";
import { Shell } from "./components/Shell";
import { ConfirmDialog } from "./components/ui";
import { fTime } from "./utils/format";
import { OverviewPage } from "./pages/OverviewPage";
import { RoutesPage } from "./pages/RoutesPage";
import { LogsPage } from "./pages/LogsPage";
import { TrafficPage } from "./pages/TrafficPage";
import { ResourcesPage } from "./pages/ResourcesPage";
import { InsightsPage } from "./pages/InsightsPage";

type Auth = "checking" | "unreachable" | "signedOut" | "signedIn";
type Theme = "light" | "dark";

const initialTheme = (): Theme => {
  const saved = localStorage.getItem("ept-theme");
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";
};

export default function App() {
  const page = useHashRoute();
  const [auth, setAuth] = useState<Auth>("checking");
  const [authRequired, setAuthRequired] = useState(false);
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, error, updatedAt, refresh } = useMetrics(auth === "signedIn");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("ept-theme", theme);
  }, [theme]);

  useEffect(() => {
    document.title = `${page[0].toUpperCase()}${page.slice(1)} · EPT`;
  }, [page]);

  const checkAuth = useCallback(async () => {
    try {
      const r = await api<{ authenticated: boolean; required: boolean }>(
        "auth-check",
      );
      setAuthRequired(r.required);
      setAuth(r.authenticated ? "signedIn" : "signedOut");
    } catch {
      setAuth("unreachable");
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setAuth("signedOut"));
    checkAuth();
  }, [checkAuth]);

  const reset = async () => {
    setBusy(true);
    setResetError(null);
    try {
      await api("reset", { method: "POST" });
      setConfirmReset(false);
      refresh();
    } catch (e) {
      setResetError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    await api("logout", { method: "POST" }).catch(() => {});
    setAuth("signedOut");
  };

  if (auth === "checking") {
    return <div class="center-state">Connecting…</div>;
  }
  if (auth === "unreachable") {
    return (
      <div class="center-state">
        <div>
          <p>Can't reach the dashboard API. Check that the app is running.</p>
          <button
            type="button"
            class="btn"
            onClick={() => {
              setAuth("checking");
              checkAuth();
            }}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (auth === "signedOut") {
    return <Login onSuccess={() => setAuth("signedIn")} />;
  }
  if (!data) {
    return (
      <div class="center-state" role="status">
        {error
          ? `Can't load metrics: ${error.message}. Retrying…`
          : "Loading metrics…"}
      </div>
    );
  }

  const banner = error && (
    <div class="banner" role="status">
      <WifiOff size={16} aria-hidden="true" />
      Can't reach the server. Retrying; showing data from{" "}
      {updatedAt ? fTime(updatedAt) : "earlier"}.
    </div>
  );

  return (
    <Shell
      page={page}
      data={data}
      connected={!error}
      updatedAt={updatedAt}
      banner={banner}
      theme={theme}
      onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
      onReset={() => setConfirmReset(true)}
      onSignOut={authRequired ? signOut : undefined}
    >
      {page === "overview" && <OverviewPage data={data} />}
      {page === "routes" && <RoutesPage data={data} />}
      {page === "logs" && <LogsPage data={data} />}
      {page === "traffic" && <TrafficPage data={data} refresh={refresh} />}
      {page === "resources" && <ResourcesPage data={data} />}
      {page === "insights" && <InsightsPage data={data} />}
      <ConfirmDialog
        open={confirmReset}
        title="Reset all metrics?"
        message="Counters, route stats, logs and history are cleared for everyone using this dashboard. The cache itself is kept."
        confirmLabel={busy ? "Resetting…" : "Reset metrics"}
        busy={busy}
        error={resetError}
        onConfirm={reset}
        onCancel={() => {
          setConfirmReset(false);
          setResetError(null);
        }}
      />
    </Shell>
  );
}
