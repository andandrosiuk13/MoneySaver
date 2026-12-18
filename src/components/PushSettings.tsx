// Увімкнення push-сповіщень на цьому пристрої.
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { api } from "../api";
import { disablePush, enablePush, pushState, type PushState } from "../push";

const HINT: Record<PushState, string> = {
  unsupported: "Цей браузер не підтримує сповіщення.",
  install: "Спершу додай застосунок на екран «Додому» і відкрий його з іконки: у Safari сповіщення не працюють.",
  denied: "Сповіщення заборонено. Дозволь їх у Налаштуваннях iPhone → Сповіщення → MoneySaver.",
  off: "Телефон повідомить про кожне нове списання з Monobank, щоб одразу обрати категорію.",
  on: "Увімкнено на цьому пристрої.",
};

export function PushSettings() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    pushState().then(setState);
  }, []);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setState(await pushState());
      setBusy(false);
    }
  }

  if (!state) return null;
  return (
    <div className="card mono-card">
      <p className="muted small">{HINT[state]}</p>
      {state === "off" && (
        <button className="btn primary" disabled={busy} onClick={() => run(enablePush)}>
          <Bell size={18} /> Увімкнути сповіщення
        </button>
      )}
      {state === "on" && (
        <>
          <button className="btn" disabled={busy} onClick={() => run(api.pushTest)}>
            <Bell size={18} /> Надіслати пробне
          </button>
          <button className="link-btn danger-text" disabled={busy} onClick={() => run(disablePush)}>
            Вимкнути на цьому пристрої
          </button>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
