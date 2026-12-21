// «Аналітика»: одна вкладка з прокруткою — огляд, порівняння з середнім, накопичення, бюджет.
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, SlidersHorizontal, X } from "lucide-react";
import type { AnalyticsData, User, Who } from "../../shared/types";
import { api } from "../api";
import type { Catalog } from "../App";
import { MonthChart } from "../components/MonthChart";
import { WhoSwitch } from "./Overview";
import { CategoryIcon } from "../icons";
import { formatUah, monthLabel, shiftMonth, todayIso } from "../format";

const SERIES = ["var(--s1)", "var(--s2)", "var(--s3)"];
const NONE = -1; // без категорії
const SHORT = 8; // рядків у згорнутому списку

const pct = (v: number, sign = false) =>
  `${sign && v > 0 ? "+" : v < 0 ? "−" : ""}${(Math.abs(v) * 100).toLocaleString("uk-UA", { maximumFractionDigits: Math.abs(v) < 0.1 ? 1 : 0 })}%`;
const delta = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${formatUah(Math.abs(v))}`;
const tone = (v: number) => (v > 0 ? "neg" : v < 0 ? "pos" : "muted");

interface Row {
  key: number;
  name: string;
  icon?: string;
  color: string;
  cur: number;
  avg: number;
  children?: Row[];
}

export function Analytics({ me, partner, catalog, version, who, onWho }: {
  me: User;
  partner: User | null;
  catalog: Catalog;
  version: number;
  who: Who;
  onWho: (w: Who) => void;
}) {
  const current = todayIso().slice(0, 7);
  const lastClosed = shiftMonth(current, -1);
  const [month, setMonth] = useState(lastClosed);
  const [end, setEnd] = useState(lastClosed); // останній місяць вікна графіків
  const [showWho, setShowWho] = useState(false);
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState("");
  const [by, setBy] = useState<"category" | "group">("category");
  const [open, setOpen] = useState<number | null>(null);
  const [allRows, setAllRows] = useState(false);
  const [allPlans, setAllPlans] = useState(false);

  useEffect(() => {
    let alive = true;
    setError("");
    api.analytics(who).then((d) => alive && setData(d)).catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [who, version]);

  function pick(m: string) {
    setMonth(m);
    if (m > end) setEnd(m);
    else if (m < shiftMonth(end, -11)) setEnd(shiftMonth(m, 11));
  }

  const savings = useMemo(() => catalog.categories.filter((c) => c.type === "saving"), [catalog]);

  const calc = useMemo(() => {
    if (!data) return null;
    const isSaving = new Set(savings.map((c) => c.id));
    const cell = (m: string, c: number) => data.months[m]?.[c] ?? 0;
    const spent = (m: string) =>
      Object.entries(data.months[m] ?? {}).reduce((s, [c, a]) => s + (isSaving.has(Number(c)) ? 0 : a), 0);
    const saved = (m: string) => savings.reduce((s, c) => s + cell(m, c.id), 0);
    const prev3 = (m: string) => [1, 2, 3].map((k) => shiftMonth(m, -k));
    const first = Object.keys(data.months).sort()[0] ?? month;
    const avg = (m: string) => (shiftMonth(m, -3) < first ? null : prev3(m).reduce((s, x) => s + spent(x), 0) / 3);
    const avgCell = (m: string, c: number) => prev3(m).reduce((s, x) => s + cell(x, c), 0) / 3;

    const ids = new Set<number>();
    for (const m of [month, ...prev3(month)]) for (const c of Object.keys(data.months[m] ?? {})) ids.add(Number(c));
    const cats: (Row & { groupId: number })[] = [...ids]
      .filter((c) => !isSaving.has(c))
      .map((c) => {
        const cat = catalog.byId.get(c);
        const g = cat && catalog.groupById.get(cat.groupId);
        return {
          key: c, name: cat?.name ?? "Без категорії", icon: cat?.icon ?? "circle", color: g?.color ?? "#8E959E",
          cur: cell(month, c), avg: avgCell(month, c), groupId: cat?.groupId ?? NONE,
        };
      });
    const order = (a: Row, b: Row) => b.cur - a.cur || b.avg - a.avg;
    const groups: Row[] = [...new Set(cats.map((c) => c.groupId))].map((id) => {
      const g = catalog.groupById.get(id);
      const children = cats.filter((c) => c.groupId === id).sort(order);
      return {
        key: id, name: g?.name ?? "Без категорії", color: g?.color ?? "#8E959E", icon: children[0].icon,
        cur: children.reduce((s, c) => s + c.cur, 0), avg: children.reduce((s, c) => s + c.avg, 0), children,
      };
    });

    // дні без витрат: у поточному місяці рахуємо лише дні, що вже минули
    const [y, mm] = month.split("-").map(Number);
    const days = month === current ? Number(todayIso().slice(8)) : new Date(y, mm, 0).getDate();
    const window = Array.from({ length: 12 }, (_, i) => shiftMonth(end, i - 11));
    const limits = data.limits[month] ?? {};
    const budget = catalog.categories
      .filter((c) => c.type === "expense" && (limits[c.id] || cell(month, c.id)))
      .map((c) => ({
        key: c.id, name: c.name, icon: c.icon, color: catalog.groupById.get(c.groupId)?.color ?? "#8E959E",
        fact: cell(month, c.id), plan: limits[c.id] ?? 0,
      }));
    const noCategory = cell(month, NONE);

    return {
      spent: spent(month), avg: avg(month), saved: saved(month),
      freeDays: Math.max(0, days - (data.spendDays[month] ?? 0)), days,
      spendChart: window.map((m) => ({ month: m, parts: [spent(m)], line: avg(m) })),
      saveChart: window.map((m) => ({ month: m, parts: savings.map((c) => cell(m, c.id)) })),
      cats: cats.sort(order), groups: groups.sort(order),
      planned: budget.filter((b) => b.plan).sort((a, b) => b.fact - b.plan - (a.fact - a.plan)),
      unplanned: budget.filter((b) => !b.plan).reduce((s, b) => s + b.fact, 0) + noCategory,
    };
  }, [data, month, end, catalog, savings, current]);

  const rows = by === "category" ? calc?.cats : calc?.groups;
  const diff = calc?.avg == null ? null : calc.spent - calc.avg;
  const saved12 = calc?.saveChart.reduce((s, d) => s + d.parts.reduce((a, b) => a + b, 0), 0) ?? 0;
  const planTotal = calc?.planned.reduce((s, b) => s + b.plan, 0) ?? 0;
  const factPlanned = calc?.planned.reduce((s, b) => s + b.fact, 0) ?? 0;

  return (
    <>
      <header className="screen-head">
        <div className="month-switch">
          <button aria-label="Попередній місяць" onClick={() => pick(shiftMonth(month, -1))}>
            <ChevronLeft size={22} />
          </button>
          <h1>{monthLabel(month)}</h1>
          <button aria-label="Наступний місяць" disabled={month >= current} onClick={() => pick(shiftMonth(month, 1))}>
            <ChevronRight size={22} />
          </button>
        </div>
        {partner && (
          <button className={`btn small filter-btn ${who !== "all" ? "accent" : ""}`} onClick={() => setShowWho(true)}>
            <SlidersHorizontal size={16} /> {who === "all" ? "Разом" : who === "me" ? me.name : partner.name}
          </button>
        )}
        {month === current && <p className="muted small note">Місяць ще триває, тому порівняння попереднє.</p>}
      </header>

      {error && <p className="error">{error}</p>}
      {!calc && !error && <div className="donut-skeleton chart-skeleton" />}

      {calc && (
        <>
          <div className="kpis">
            <Kpi label="Витрати" value={formatUah(calc.spent)} sub={diff === null || !calc.avg ? "" : `${pct(diff / calc.avg, true)} до середнього`} cls={diff === null ? "" : tone(diff)} />
            <Kpi label="Середнє за 3 міс" value={calc.avg === null ? "—" : formatUah(calc.avg)} sub={diff === null ? "" : `різниця ${delta(Math.round(diff))}`} cls={diff === null ? "" : tone(diff)} />
            <Kpi label="Заощадження" value={formatUah(calc.saved)} sub={calc.spent ? `${pct(calc.saved / calc.spent)} від витрат` : ""} />
            <Kpi label="Дні без витрат" value={String(calc.freeDays)} sub={`${pct(calc.freeDays / calc.days)} з ${calc.days} днів`} />
          </div>

          <section className="card chart-card">
            <h2>Витрати за 12 місяців</h2>
            <div className="legend">
              <span><i style={{ background: SERIES[0] }} /> Витрати</span>
              <span><i className="dash" /> Середнє за 3 попередні міс</span>
            </div>
            <MonthChart
              data={calc.spendChart} colors={SERIES} selected={month} onSelect={pick}
              describe={(d) => `${formatUah(d.parts[0])}${d.line == null ? "" : `, середнє ${formatUah(d.line)}`}`}
            />
            <p className="muted small">Тапни стовпчик, щоб обрати місяць.</p>
          </section>

          <section className="analytics-section">
            <h2>Порівняння з середнім</h2>
            <p className="muted small">{monthLabel(month)} проти середнього за три попередні місяці</p>
            <div className="segmented">
              {([["category", "Категорії"], ["group", "Групи"]] as const).map(([k, l]) => (
                <button key={k} className={by === k ? "on" : ""} onClick={() => (setBy(k), setOpen(null))}>
                  {l}
                </button>
              ))}
            </div>
            {rows?.length ? (
              <div className="card list">
                {(allRows ? rows : rows.slice(0, SHORT)).map((r) => {
                  const scale = Math.max(...rows.map((x) => Math.max(x.cur, x.avg)));
                  const kids = r.children && r.children.length > 1 ? r.children : null;
                  return (
                    <div key={r.key} className={`breakdown ${open === r.key ? "open" : ""}`}>
                      <CompareRow row={r} scale={scale} expandable={!!kids} onClick={kids ? () => setOpen(open === r.key ? null : r.key) : undefined} />
                      {kids && open === r.key && (
                        <div className="tag-rows">
                          {kids.map((c) => (
                            <div key={c.key} className="tag-row">
                              <span>{c.name} · {formatUah(c.cur)}</span>
                              <span className={tone(Math.round(c.cur - c.avg))}>{delta(Math.round(c.cur - c.avg))}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="empty">За цей місяць витрат немає.</p>
            )}
            {rows && rows.length > SHORT && (
              <button className="link-btn" onClick={() => setAllRows(!allRows)}>
                {allRows ? "Згорнути" : `Показати всі (${rows.length})`}
              </button>
            )}
            <p className="muted small">Смужка — обраний місяць, риска — середнє. Відсортовано за сумою витрат.</p>
          </section>

          <section className="card chart-card">
            <h2>Накопичення за 12 місяців</h2>
            <p className="chart-total">{formatUah(saved12)}</p>
            <MonthChart
              data={calc.saveChart} colors={SERIES} selected={month} onSelect={pick}
              describe={(d) => savings.map((c, i) => `${c.name} ${formatUah(d.parts[i])}`).join(", ")}
            />
            <div className="legend-rows">
              <span className="muted small">{monthLabel(month)}</span>
              {savings.map((c, i) => (
                <div key={c.id}>
                  <span><i style={{ background: SERIES[i] }} /> {c.name}</span>
                  <strong>{formatUah(calc.saveChart.find((d) => d.month === month)?.parts[i] ?? 0)}</strong>
                </div>
              ))}
            </div>
          </section>

          <section className="analytics-section">
            <h2>Факт проти бюджету</h2>
            {who !== "all" ? (
              <div className="card chart-card">
                <p className="muted small">Бюджет у вас спільний, тому тут потрібні витрати обох.</p>
                <button className="btn" onClick={() => onWho("all")}>Показати разом</button>
              </div>
            ) : calc.planned.length === 0 ? (
              <div className="card chart-card">
                <p className="muted small">На {monthLabel(month).toLowerCase()} лімітів не було. Задати їх можна у вкладці «Бюджет».</p>
              </div>
            ) : (
              <>
                <div className="card budget-summary">
                  <div>
                    <span className="muted small">{factPlanned > planTotal ? "Перевищено" : "Зекономлено"}</span>
                    <span className={`big ${factPlanned > planTotal ? "neg" : ""}`}>{formatUah(Math.abs(planTotal - factPlanned))}</span>
                  </div>
                  <PlanBar fact={factPlanned} plan={planTotal} />
                  <div className="summary-row muted small">
                    <span>{formatUah(factPlanned)} з {formatUah(planTotal)}</span>
                    <span>{pct(factPlanned / planTotal)}</span>
                  </div>
                  {calc.unplanned > 0 && <div className="muted small">Ще {formatUah(calc.unplanned)} у категоріях без ліміту</div>}
                </div>
                <div className="card list">
                  {(allPlans ? calc.planned : calc.planned.slice(0, SHORT)).map((b) => (
                    <div key={b.key} className="row budget-row">
                      <CategoryIcon name={b.icon} color={b.color} size={18} />
                      <span className="row-main">
                        <span className="row-line">
                          <span className="row-title">{b.name}</span>
                          <span className={`rest ${tone(b.fact - b.plan)}`}>{delta(b.fact - b.plan)}</span>
                        </span>
                        <PlanBar fact={b.fact} plan={b.plan} />
                        <span className="row-sub">{formatUah(b.fact)} з {formatUah(b.plan)} · {pct(b.fact / b.plan)}</span>
                      </span>
                    </div>
                  ))}
                </div>
                {calc.planned.length > SHORT && (
                  <button className="link-btn" onClick={() => setAllPlans(!allPlans)}>
                    {allPlans ? "Згорнути" : `Показати всі (${calc.planned.length})`}
                  </button>
                )}
              </>
            )}
          </section>
        </>
      )}

      {showWho && partner && (
        <div className="sheet-backdrop" onClick={() => setShowWho(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <h2>Фільтри</h2>
              <button className="icon-btn" aria-label="Закрити" onClick={() => setShowWho(false)}>
                <X size={20} />
              </button>
            </div>
            <p className="section-label">Чиї витрати</p>
            <WhoSwitch who={who} onWho={(w) => (onWho(w), setShowWho(false))} me={me} partner={partner} />
          </div>
        </div>
      )}
    </>
  );
}

function Kpi({ label, value, sub, cls = "" }: { label: string; value: string; sub: string; cls?: string }) {
  return (
    <div className="card kpi">
      <span className="muted small">{label}</span>
      <strong>{value}</strong>
      <span className={`small ${cls || "muted"}`}>{sub}</span>
    </div>
  );
}

function PlanBar({ fact, plan }: { fact: number; plan: number }) {
  return (
    <span className={`progress ${fact > plan ? "neg" : "pos"}`}>
      <span style={{ width: `${Math.min(1, fact / plan) * 100}%` }} />
    </span>
  );
}

function CompareRow({ row, scale, expandable, onClick }: { row: Row; scale: number; expandable: boolean; onClick?: () => void }) {
  const d = Math.round(row.cur - row.avg);
  const body = (
    <>
      <CategoryIcon name={row.icon ?? "circle"} color={row.color} size={18} />
      <span className="row-main">
        <span className="row-line">
          <span className="row-title">{row.name}</span>
          <span className={`rest ${tone(d)}`}>{delta(d)}</span>
        </span>
        <span className="compare-bar">
          <span style={{ width: `${(row.cur / scale) * 100}%`, background: row.color }} />
          <i style={{ left: `${(row.avg / scale) * 100}%` }} />
        </span>
        <span className="row-line row-sub">
          <span>{formatUah(row.cur)} · середнє {formatUah(Math.round(row.avg))}</span>
          <span>{row.avg ? pct(d / row.avg, true) : "нове"}</span>
        </span>
      </span>
      {expandable && <ChevronDown size={16} className="chev muted" />}
    </>
  );
  return onClick ? <button className="row budget-row" onClick={onClick}>{body}</button> : <div className="row budget-row">{body}</div>;
}
