import { useState } from "react";
import { api, ApiError } from "../api";

export function Login({ onSuccess }: { onSuccess: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("login", { method: "POST", body: { username, password } });
      onSuccess();
    } catch (err) {
      const ae = err instanceof ApiError ? err : null;
      if (ae?.status === 429) {
        const mins = ae.retryAfter ? Math.ceil(ae.retryAfter / 60) : null;
        setError(
          `Too many failed attempts. Try again${mins ? ` in ${mins} minute${mins === 1 ? "" : "s"}` : " later"}.`,
        );
      } else if (ae?.status === 401) {
        setError("Wrong username or password.");
      } else {
        setError("Can't reach the server. Check that the app is running.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <main class="signin">
      <form class="card" onSubmit={submit} style={{ padding: 32 }}>
        <div>
          <div class="brand" style={{ padding: 0 }}>
            EPT
          </div>
          <p class="muted" style={{ margin: "4px 0 0" }}>
            Sign in to the performance dashboard
          </p>
        </div>
        <label>
          Username
          <input
            class="input"
            autoComplete="username"
            required
            value={username}
            onInput={(e) => setUsername(e.currentTarget.value)}
          />
        </label>
        <label>
          Password
          <input
            class="input"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onInput={(e) => setPassword(e.currentTarget.value)}
          />
        </label>
        {error && (
          <p class="alert" role="alert" style={{ margin: 0 }}>
            {error}
          </p>
        )}
        <button class="btn primary" type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
