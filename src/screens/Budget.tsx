import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Copy, Sigma, X } from "lucide-react";
import type { BudgetMonth } from "../../shared/types";
import { api } from "../api";
import type { Catalog } from "../App";
import { CategoryIcon } from "../icons";
import { formatUah, monthLabel, shiftMonth, todayIso } from "../format";

const WARN = 0.85; // від 85% ліміту — жовтий

export function Budget({ catalog, version }: { catalog: Catalog; version: number }) {
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const [data, setData] = useState<BudgetMonth | null>(null);
  const [edit, setEdit] = useState<number | null>(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    api.budget(month).then((d) => alive && setData(d)).catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [month, version, reload]);

  const rows = useMemo(() => {
    if (!data) return { limited: [], free: [] };
    const expenseCats = catalog.categories.filter((c) => c.type === "expense");
    const limited = expenseCats
      .filter((c) => data.limits[c.id])
      .map((c) => ({ cat: c, limit: data.limits[c.id], spent: data.spent[c.id] ?? 0 }))
      .sort((a, b) => b.spent / b.limit - a.spent / a.limit);
    const free = expenseCats
      .filter((c) => !data.limits[c.id] && (data.spent[c.id] || !c.archived))
      .map((c) => ({ cat: c, spent: data.spent[c.id] ?? 0 }))
      .sort((a, b) => b.spent - a.spent);
    return { limited, free };
  }, [data, catalog]);

  const totalLimit = rows.limited.reduce((s, r) => s + r.limit, 0);
  const spentLimited = rows.limited.reduce((s, r) => s + r.spent, 0);
  const spentFree = rows.free.reduce((s, r) => s + r.spent, 0);
  const left = totalLimit - spentLimited;
  const over = rows.limited.filter((r) => r.spent > r.limit);
  const isCurrent = month === todayIso().slice(0, 7);

  async function fill(from: "previous" | "avg3") {
    setError("");
    try {
      await api.fillBudget(month, from);
      setReload((x) => x + 1);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <header className="screen-head">
        <div className="month-switch">
          <button aria-label="Попередній місяць" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft size={22} />
          </button>
          <h1>Бюджет · {monthLabel(month)}</h1>
          <button aria-label="Наступний місяць" disabled={month > todayIso().slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight size={22} />
          </button>
        </div>
      </header>

      {error && <p className="error pad">{error}</p>}

      {data && totalLimit > 0 && (
        <div className="card budget-summary">
          <div>
            <span className="muted small">{left >= 0 ? "Ще доступно" : "Перевищено"}</span>
            <span className={`big ${left < 0 ? "neg" : ""}`}>{formatUah(Math.abs(left))}</span>
          </div>
          <Progress spent={spentLimited} limit={totalLimit} />
          <div className="summary-row muted small">
            <span>Витрачено {formatUah(spentLimited)} з {formatUah(totalLimit)}</span>
            {over.length > 0 && <span className="neg">переліміт: {over.length}</span>}
          </div>
          {spentFree > 0 && <div className="muted small">Ще {formatUah(spentFree)} у категоріях без ліміту</div>}
        </div>
      )}

      {data && totalLimit === 0 && (
        <div className="card budget-empty">
          <p>На {monthLabel(month).toLowerCase()} лімітів ще немає.</p>
          <div className="sheet-actions">
            <button className="btn grow" onClick={() => fill("avg3")}>
              <Sigma size={16} /> За середнім 3 міс
            </button>
            <button className="btn grow" onClick={() => fill("previous")}>
              <Copy size={16} /> Як минулого місяця
            </button>
          </div>
          <p className="muted small">Або тапни категорію нижче і задай ліміт вручну.</p>
        </div>
      )}

      {rows.limited.length > 0 && (
        <section className="day">
          <div className="day-head">
            <span>З лімітом</span>
            {isCurrent && <span>{daysLeftLabel()}</span>}
          </div>
          <div className="card list">
            {rows.limited.map(({ cat, limit, spent }) => {
              const g = catalog.groupById.get(cat.groupId);
              const rest = limit - spent;
              return (
                <button key={cat.id} className="row budget-row" onClick={() => setEdit(cat.id)}>
                  <CategoryIcon name={cat.icon} color={g?.color ?? "#8E959E"} size={18} />
                  <span className="row-main">
                    <span className="row-line">
                      <span className="row-title">{cat.name}</span>
                      <span className={`rest ${rest < 0 ? "neg" : spent / limit >= WARN ? "warn" : "pos"}`}>
                        {rest < 0 ? `−${formatUah(-rest)}` : formatUah(rest)}
                      </span>
                    </span>
                    <Progress spent={spent} limit={limit} />
                    <span className="row-sub">
                      {formatUah(spent)} з {formatUah(limit)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {data && rows.free.length > 0 && (
        <section className="day">
          <div className="day-head">
            <span>Без ліміту</span>
          </div>
          <div className="card list">
            {rows.free.map(({ cat, spent }) => {
              const g = catalog.groupById.get(cat.groupId);
              return (
                <button key={cat.id} className="row" onClick={() => setEdit(cat.id)}>
                  <CategoryIcon name={cat.icon} color={g?.color ?? "#8E959E"} size={18} />
                  <span className="row-main">
                    <span className="row-title">{cat.name}</span>
                    {data.avg3[cat.id] ? <span className="row-sub">сер. 3 міс {formatUah(data.avg3[cat.id])}</span> : null}
                  </span>
                  <span className="row-amount">{spent ? formatUah(spent) : "—"}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {edit !== null && data && (
        <LimitSheet
          name={catalog.byId.get(edit)?.name ?? ""}
          month={month}
          current={data.limits[edit] ?? 0}
          spent={data.spent[edit] ?? 0}
          avg3={data.avg3[edit] ?? 0}
          onClose={() => setEdit(null)}
          onSave={async (amount) => {
            await api.setLimit(month, edit, amount);
            setEdit(null);
            setReload((x) => x + 1);
          }}
        />
      )}
    </>
  );
}

function daysLeftLabel() {
  const d = new Date();
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const n = last - d.getDate() + 1;
  return `ще ${n} ${n % 10 === 1 && n !== 11 ? "день" : n % 10 >= 2 && n % 10 <= 4 && (n < 12 || n > 14) ? "дні" : "днів"}`;
}

function Progress({ spent, limit }: { spent: number; limit: number }) {
  const share = limit ? spent / limit : 0;
  const cls = share > 1 ? "neg" : share >= WARN ? "warn" : "pos";
  return (
    <span className={`progress ${cls}`}>
      <span style={{ width: `${Math.min(share, 1) * 100}%` }} />
    </span>
  );
}

function LimitSheet(props: {
  name: string;
  month: string;
  current: number;
  spent: number;
  avg3: number;
  onClose: () => void;
  onSave: (amount: number) => Promise<void>;
}) {
  const [value, setValue] = useState(props.current ? String(props.current) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(amount: number) {
    setBusy(true);
    try {
      await props.onSave(amount);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={props.onClose}>
      <form
        className="sheet"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          save(Math.round(Number(value.replace(/\s/g, "").replace(",", ".")) || 0));
        }}
      >
        <div className="sheet-head">
          <h2>Ліміт: {props.name}</h2>
          <button type="button" className="icon-btn" aria-label="Закрити" onClick={props.onClose}>
            <X size={20} />
          </button>
        </div>
        <p className="muted small">
          {monthLabel(props.month)} · витрачено {formatUah(props.spent)}
        </p>
        <label className="amount">
          <input inputMode="numeric" placeholder="0" value={value} autoFocus onChange={(e) => setValue(e.target.value.replace(/[^\d\s]/g, ""))} aria-label="Ліміт" />
          <span>₴</span>
        </label>
        {props.avg3 > 0 && (
          <button type="button" className="btn" onClick={() => setValue(String(Math.ceil(props.avg3 / 100) * 100))}>
            <Sigma size={16} /> Середнє за 3 міс: {formatUah(props.avg3)}
          </button>
        )}
        {error && <p className="error">{error}</p>}
        <div className="sheet-actions">
          {props.current > 0 && (
            <button type="button" className="btn danger" disabled={busy} onClick={() => save(0)}>
              Прибрати
            </button>
          )}
          <button className="btn primary grow" disabled={busy}>
            Зберегти
          </button>
        </div>
      </form>
    </div>
  );
}
