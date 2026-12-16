// Налаштування Monobank: токен, вибір карток, webhook.
import { useEffect, useState } from "react";
import { CreditCard, ExternalLink } from "lucide-react";
import type { MonoStatus } from "../../shared/types";
import { api } from "../api";

const TYPES: Record<string, string> = {
  black: "Чорна", white: "Біла", platinum: "Platinum", iron: "Iron", fop: "ФОП", yellow: "Дитяча", eAid: "єПідтримка", madeInUkraine: "Зроблено в Україні",
};
const CUR: Record<number, string> = { 980: "₴", 840: "$", 978: "€", 985: "zł" };

export function MonoSettings() {
  const [status, setStatus] = useState<MonoStatus | null>(null);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    api.mono().then(setStatus).catch((e) => setError(e.message));
  }, []);

  async function run(fn: () => Promise<MonoStatus>, ok?: string) {
    setBusy(true);
    setError("");
    setNote("");
    try {
      setStatus(await fn());
      if (ok) setNote(ok);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!status) return <div className="card mono-card muted small">{error || "Завантажую…"}</div>;

  if (!status.connected) {
    return (
      <div className="card mono-card">
        <p className="muted small">
          Списання з обраних карток зʼявлятимуться у «Вхідних» одразу після оплати. Токен лише для читання, зберігається
          зашифрованим на сервері й нікуди не передається.
        </p>
        <a className="link" href="https://api.monobank.ua/" target="_blank" rel="noreferrer">
          Отримати токен на api.monobank.ua <ExternalLink size={14} />
        </a>
        <form
          className="field-row"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => api.monoConnect(token), "Підключено. Обери картки нижче.");
            setToken("");
          }}
        >
          <input
            className="text"
            type="password"
            placeholder="Вставити токен"
            value={token}
            onChange={(e) => setToken(e.target.value.trim())}
            autoComplete="off"
          />
          <button className="btn primary" disabled={busy || token.length < 20}>
            Підключити
          </button>
        </form>
        {error && <p className="error">{error}</p>}
      </div>
    );
  }

  const selected = new Set(status.selected ?? []);
  return (
    <div className="card mono-card">
      <div className="mono-head">
        <span>
          <strong>{status.clientName}</strong>
          <span className="muted small">
            {status.webhookSetAt ? "Автоімпорт увімкнено" : "Автоімпорт ще не увімкнено"}
            {status.lastEventAt ? ` · остання операція ${status.lastEventAt.slice(0, 16)}` : ""}
          </span>
        </span>
      </div>
      <p className="section-label">Картки для автоімпорту</p>
      <div className="mono-accounts">
        {status.accounts?.map((a) => (
          <label key={a.id} className="switch">
            <input
              type="checkbox"
              checked={selected.has(a.id)}
              disabled={busy}
              onChange={(e) => {
                const next = new Set(selected);
                if (e.target.checked) next.add(a.id);
                else next.delete(a.id);
                run(() => api.monoSelect([...next]));
              }}
            />
            <span>
              <span className="acc-name">
                <CreditCard size={16} /> {TYPES[a.type] ?? a.type} {CUR[a.currencyCode] ?? a.currencyCode}
              </span>
              <small>{a.pan}</small>
            </span>
          </label>
        ))}
      </div>
      {!status.webhookSetAt && (
        <button className="btn primary" disabled={busy} onClick={() => run(() => api.monoWebhook(), "Готово: нові списання приходитимуть автоматично.")}>
          Увімкнути автоімпорт
        </button>
      )}
      {note && <p className="ok small">{note}</p>}
      {error && <p className="error">{error}</p>}
      <button className="link-btn danger-text" disabled={busy} onClick={() => run(() => api.monoDisconnect())}>
        Відключити Monobank
      </button>
    </div>
  );
}
