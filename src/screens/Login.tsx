import { useState, type FormEvent } from "react";
import type { User } from "../../shared/types";
import { api } from "../api";

export function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onLogin(await api.login(login, password));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <img src="/icon.svg" alt="" width={72} height={72} />
      <h1>MoneySaver</h1>
      <p className="muted">Облік витрат на двох</p>
      <form onSubmit={submit} className="card form">
        <label>
          Логін
          <input value={login} onChange={(e) => setLogin(e.target.value)} autoCapitalize="none" autoComplete="username" />
        </label>
        <label>
          Пароль
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy || !login || !password}>
          {busy ? "Входжу…" : "Увійти"}
        </button>
      </form>
    </div>
  );
}
