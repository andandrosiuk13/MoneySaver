import { useEffect, useMemo, useState } from "react";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import type { Expense, User, Who } from "../../shared/types";
import { api } from "../api";
import type { Catalog } from "../App";
import { Donut } from "../components/Donut";
import { CategoryIcon } from "../icons";
import { formatUah, monthRange, shiftMonth, todayIso } from "../format";

type Preset = "month" | "prev" | "3m" | "year" | "custom";
type TagMode = "include" | "exclude";

interface Filters {
  off: number[]; // вимкнені категорії
  tags: Record<string, TagMode>;
}

const STORE = "ms.overview.filters";

/** Відтінки кольору групи, щоб категорії однієї групи розрізнялися. */
export function shade(hex: string, i: number) {
  if (i === 0) return hex;
  const n = parseInt(hex.slice(1), 16);
  const k = [0, 0.28, -0.22, 0.48, -0.38][i % 5];
  const ch = (v: number) => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k));
  const r = ch(n >> 16), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

function rangeFor(p: Preset, custom: { from: string; to: string }) {
  const m = todayIso().slice(0, 7);
  if (p === "month") return monthRange(m);
  if (p === "prev") return monthRange(shiftMonth(m, -1));
  if (p === "3m") return { from: monthRange(shiftMonth(m, -2)).from, to: todayIso() };
  if (p === "year") return { from: monthRange(shiftMonth(m, -11)).from, to: todayIso() };
  return custom;
}

export function Overview({ me, partner, catalog, version }: {
  me: User;
  partner: User | null;
  catalog: Catalog;
  version: number;
}) {
  const [preset, setPreset] = useState<Preset>("month");
  const [custom, setCustom] = useState(monthRange(todayIso().slice(0, 7)));
  const [who, setWho] = useState<Who>("all");
  const [items, setItems] = useState<Expense[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState<Filters>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? "");
      if (saved?.off && saved?.tags) return saved;
    } catch {}
    // за замовчуванням як у BI: заощадження не є витратами
    return { off: catalog.categories.filter((c) => c.type === "saving").map((c) => c.id), tags: {} };
  });

  useEffect(() => localStorage.setItem(STORE, JSON.stringify(filters)), [filters]);

  const range = rangeFor(preset, custom);
  useEffect(() => {
    let alive = true;
    setItems(null);
    api.expenses({ ...range, who }).then((r) => alive && setItems(r));
    return () => {
      alive = false;
    };
  }, [range.from, range.to, who, version]);

  const included = useMemo(() => {
    const off = new Set(filters.off);
    const inc = Object.entries(filters.tags).filter(([, m]) => m === "include").map(([t]) => t.toLowerCase());
    const exc = Object.entries(filters.tags).filter(([, m]) => m === "exclude").map(([t]) => t.toLowerCase());
    return (items ?? []).filter((e) => {
      if (e.compensated) return false; // компенсовані не є витратами
      if (off.has(e.categoryId ?? -1)) return false;
      const tags = e.tags.map((t) => t.toLowerCase());
      if (inc.length && !tags.some((t) => inc.includes(t))) return false;
      if (exc.length && tags.some((t) => exc.includes(t))) return false;
      return true;
    });
  }, [items, filters]);

  const total = included.reduce((s, e) => s + e.amount, 0);

  const rows = useMemo(() => {
    const byCat = new Map<number, { amount: number; tags: Map<string, number>; count: number }>();
    for (const e of included) {
      const id = e.categoryId ?? -1;
      const r = byCat.get(id) ?? { amount: 0, tags: new Map(), count: 0 };
      r.amount += e.amount;
      r.count++;
      const keys = e.tags.length ? e.tags : ["—"];
      for (const t of keys) r.tags.set(t, (r.tags.get(t) ?? 0) + e.amount);
      byCat.set(id, r);
    }
    const groupIndex = new Map<number, number>();
    return [...byCat.entries()]
      .map(([id, r]) => {
        const cat = catalog.byId.get(id);
        const group = cat ? catalog.groupById.get(cat.groupId) : undefined;
        const idx = groupIndex.get(cat?.groupId ?? -1) ?? 0;
        groupIndex.set(cat?.groupId ?? -1, idx + 1);
        return {
          id,
          name: cat?.name ?? "Без категорії",
          icon: cat?.icon ?? "circle",
          color: shade(group?.color ?? "#8E959E", idx),
          amount: r.amount,
          count: r.count,
          tags: [...r.tags.entries()].sort((a, b) => b[1] - a[1]),
        };
      })
      .sort((a, b) => b.amount - a.amount);
  }, [included, catalog]);

  const activeFilters =
    filters.off.filter((id) => catalog.byId.get(id)?.type !== "saving").length +
    catalog.categories.filter((c) => c.type === "saving" && !filters.off.includes(c.id)).length +
    Object.keys(filters.tags).length;

  const presets: [Preset, string][] = [
    ["month", "Цей місяць"],
    ["prev", "Минулий"],
    ["3m", "3 міс"],
    ["year", "Рік"],
    ["custom", "Період"],
  ];

  return (
    <>
      <header className="screen-head">
        <div className="head-row">
          <h1>Огляд</h1>
          <button className={`btn small ${activeFilters ? "accent" : ""}`} onClick={() => setShowFilters(true)}>
            <SlidersHorizontal size={16} /> Фільтри{activeFilters ? ` · ${activeFilters}` : ""}
          </button>
        </div>
        <div className="chips scroll">
          {presets.map(([k, l]) => (
            <button key={k} className={preset === k ? "on" : ""} onClick={() => setPreset(k)}>
              {l}
            </button>
          ))}
        </div>
        {preset === "custom" && (
          <div className="field-row">
            <input type="date" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} aria-label="Від" />
            <span className="muted">—</span>
            <input type="date" value={custom.to} min={custom.from} onChange={(e) => setCustom({ ...custom, to: e.target.value })} aria-label="До" />
          </div>
        )}
        {partner && (
          <div className="segmented">
            {([["me", "Я"], ["partner", partner.name], ["all", "Разом"]] as [Who, string][]).map(([k, l]) => (
              <button key={k} className={who === k ? "on" : ""} onClick={() => setWho(k)}>
                {l}
              </button>
            ))}
          </div>
        )}
      </header>

      <div className="donut-wrap">
        {items === null ? (
          <div className="donut-skeleton" />
        ) : (
          <Donut
            slices={rows.map((r) => ({ key: r.id, value: r.amount, color: r.color }))}
            total={total}
            label={who === "me" ? "Мої витрати" : who === "partner" ? `Витрати: ${partner?.name}` : "Витрати"}
            selected={open}
            onSelect={(k) => setOpen(open === k ? null : (k as number))}
          />
        )}
      </div>

      {items !== null && rows.length === 0 && <p className="empty">За цей період немає витрат з такими фільтрами.</p>}

      {rows.length > 0 && (
        <div className="card list">
          {rows.map((r) => (
            <div key={r.id} className={`breakdown ${open === r.id ? "open" : ""}`}>
              <button className="row" onClick={() => setOpen(open === r.id ? null : r.id)}>
                <CategoryIcon name={r.icon} color={r.color} size={18} />
                <span className="row-main">
                  <span className="row-title">{r.name}</span>
                  <span className="bar">
                    <span style={{ width: `${(r.amount / rows[0].amount) * 100}%`, background: r.color }} />
                  </span>
                </span>
                <span className="row-right">
                  <span className="row-amount">{formatUah(r.amount)}</span>
                  <span className="row-sub">{total ? ((r.amount / total) * 100).toFixed(1).replace(".", ",") : 0}%</span>
                </span>
                <ChevronDown size={16} className="chev muted" />
              </button>
              {open === r.id && (
                <div className="tag-rows">
                  {r.tags.map(([t, v]) => (
                    <div key={t} className="tag-row">
                      <span>{t === "—" ? "без хештегу" : `#${t}`}</span>
                      <span>{formatUah(v)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {rows.some((r) => r.tags.length > 1) && (
        <p className="muted small pad-note">Витрата з кількома хештегами враховується в кожному з них.</p>
      )}

      {showFilters && (
        <FilterSheet
          catalog={catalog}
          filters={filters}
          tagsInData={[...new Set((items ?? []).flatMap((e) => e.tags))].sort((a, b) => a.localeCompare(b, "uk"))}
          onChange={setFilters}
          onClose={() => setShowFilters(false)}
        />
      )}
    </>
  );
}

function FilterSheet({ catalog, filters, tagsInData, onChange, onClose }: {
  catalog: Catalog;
  filters: Filters;
  tagsInData: string[];
  onChange: (f: Filters) => void;
  onClose: () => void;
}) {
  const off = new Set(filters.off);
  const toggleCat = (id: number) =>
    onChange({ ...filters, off: off.has(id) ? filters.off.filter((x) => x !== id) : [...filters.off, id] });
  const toggleGroup = (ids: number[]) => {
    const allOn = ids.every((id) => !off.has(id));
    onChange({ ...filters, off: allOn ? [...new Set([...filters.off, ...ids])] : filters.off.filter((x) => !ids.includes(x)) });
  };
  const cycleTag = (t: string) => {
    const next = { ...filters.tags };
    if (!next[t]) next[t] = "include";
    else if (next[t] === "include") next[t] = "exclude";
    else delete next[t];
    onChange({ ...filters, tags: next });
  };
  const tags = [...new Set([...tagsInData, ...Object.keys(filters.tags)])];

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Фільтри</h2>
          <button className="icon-btn" aria-label="Закрити" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <p className="section-label">Категорії</p>
        {catalog.groups.map((g) => {
          const cats = catalog.categories.filter((c) => c.groupId === g.id && !c.archived);
          if (!cats.length) return null;
          return (
            <div key={g.id} className="filter-group">
              <button className="filter-group-name" onClick={() => toggleGroup(cats.map((c) => c.id))} style={{ color: g.color }}>
                {g.name}
              </button>
              <div className="chips">
                {cats.map((c) => (
                  <button
                    key={c.id}
                    className={off.has(c.id) ? "" : "on"}
                    style={off.has(c.id) ? undefined : { background: g.color, borderColor: g.color, color: "#fff" }}
                    onClick={() => toggleCat(c.id)}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
          );
        })}

        <p className="section-label">Хештеги</p>
        <p className="muted small hint">Тап: показати лише з ним → виключити → скинути</p>
        {tags.length ? (
          <div className="chips">
            {tags.map((t) => (
              <button key={t} className={`tag-filter ${filters.tags[t] ?? ""}`} onClick={() => cycleTag(t)}>
                {filters.tags[t] === "exclude" ? "−" : filters.tags[t] === "include" ? "+" : ""}#{t}
              </button>
            ))}
          </div>
        ) : (
          <p className="muted small">У цьому періоді хештегів немає</p>
        )}

        <div className="sheet-actions">
          <button
            className="btn"
            onClick={() => onChange({ off: catalog.categories.filter((c) => c.type === "saving").map((c) => c.id), tags: {} })}
          >
            Скинути
          </button>
          <button className="btn primary grow" onClick={onClose}>
            Готово
          </button>
        </div>
      </div>
    </div>
  );
}
