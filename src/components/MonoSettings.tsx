// Налаштування Monobank: токен, вибір карток, webhook.
import { useEffect, useState } from "react";
import type { BackfillResult } from "../../shared/types";
import { shiftIso, todayIso } from "../format";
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
      <Backfill accounts={(status.accounts ?? []).filter((a) => selected.has(a.id))} />
      {note && <p className="ok small">{note}</p>}
      {error && <p className="error">{error}</p>}
      <button className="link-btn danger-text" disabled={busy} onClick={() => run(() => api.monoDisconnect())}>
        Відключити Monobank
      </button>
    </div>
  );
}


/** Підтягнути операції за минулі дні: по одній картці на хвилину (обмеження Monobank). */
function Backfill({ accounts }: { accounts: { id: string; type: string; pan: string }[] }) {
  const today = todayIso();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [log, setLog] = useState<string[]>([]);
  const [result, setResult] = useState<BackfillResult | null>(null);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);

  async function pause(sec: number) {
    for (let s = sec; s > 0; s--) {
      setWait(s);
      await new Promise((r) => setTimeout(r, 1000));
    }
    setWait(0);
  }

  async function run() {
    setBusy(true);
    setLog([]);
    const total: BackfillResult = { added: 0, known: 0, skipped: [], doubtful: [] };
    setResult(null);
    for (let i = 0; i < accounts.length; i++) {
      const a = accounts[i];
      const name = `${TYPES[a.type] ?? a.type} ${a.pan.slice(-4)}`;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const r = await api.monoBackfill(a.id, from);
          total.added += r.added;
          total.known += r.known;
          total.skipped.push(...r.skipped);
          total.doubtful.push(...r.doubtful);
          setLog((l) => [...l, `${name}: нових ${r.added}`]);
          break;
        } catch (e) {
          const err = e as Error & { status?: number };
          if (err.status !== 429 || attempt === 2) {
            setLog((l) => [...l, `${name}: ${err.message}`]);
            break;
          }
          await pause(61);
        }
      }
      setResult({ ...total });
      if (i < accounts.length - 1) await pause(61);
    }
    setBusy(false);
  }

  return (
    <div className="backfill">
      <p className="section-label">Операції за минулі дні</p>
      <p className="muted small">
        Те, що було до підключення. Витрату з такою самою сумою і датою, яку вже записано (тобою чи партнером), не додаю.
      </p>
      <div className="field-row">
        <input type="date" value={from} min={shiftIso(today, -30)} max={today} onChange={(e) => e.target.value && setFrom(e.target.value)} aria-label="З дати" />
        <button className="btn primary" disabled={busy || !accounts.length} onClick={run}>
          {busy ? (wait ? `Чекаю ${wait} с` : "Завантажую…") : "Підтягнути"}
        </button>
      </div>
      {busy && accounts.length > 1 && <p className="muted small">Monobank дозволяє одну картку на хвилину, тож не закривай екран.</p>}
      {log.map((l) => <p key={l} className="small">{l}</p>)}
      {result && !busy && (
        <div className="small">
          <p className="ok">Додано у «Вхідні»: {result.added}. Уже були: {result.known}.</p>
          {result.doubtful.length > 0 && (
            <details open>
              <summary>Можливі дублі, перевір ({result.doubtful.length})</summary>
              {result.doubtful.map((d) => <p key={d} className="muted">{d}</p>)}
            </details>
          )}
          {result.skipped.length > 0 && (
            <details>
              <summary>Не додано, бо вже записано ({result.skipped.length})</summary>
              {result.skipped.map((d) => <p key={d} className="muted">{d}</p>)}
            </details>
          )}
        </div>
      )}
    </div>
  );
}
