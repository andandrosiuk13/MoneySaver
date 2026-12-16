import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Receipt, Search } from "lucide-react";
import type { Expense, User, Who } from "../../shared/types";
import { api } from "../api";
import type { Catalog } from "../App";
import { CategoryIcon } from "../icons";
import { dayLabel, formatUah, monthLabel, monthRange, plural, shiftMonth, todayIso } from "../format";

interface Props {
  me: User;
  partner: User | null;
  users: User[];
  catalog: Catalog;
  version: number;
  onOpen: (e: Expense) => void;
}

export function Register({ me, partner, users, catalog, version, onOpen }: Props) {
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const [who, setWho] = useState<Who>("all");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Expense[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      api
        .expenses({ ...monthRange(month), who, q })
        .then((r) => alive && (setItems(r), setError("")))
        .catch((e) => alive && setError(e.message));
    }, q ? 250 : 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [month, who, q, version]);

  const userName = useMemo(() => new Map(users.map((u) => [u.id, u.id === me.id ? "Я" : u.name])), [users, me]);

  const days = useMemo(() => {
    const map = new Map<string, Expense[]>();
    for (const e of items ?? []) map.set(e.date, [...(map.get(e.date) ?? []), e]);
    return [...map.entries()];
  }, [items]);

  // «Витрати» як у BI: тільки тип «витрата» і без компенсованих
  const total = useMemo(
    () =>
      (items ?? [])
        .filter((e) => !e.compensated && catalog.byId.get(e.categoryId ?? -1)?.type !== "saving")
        .reduce((s, e) => s + e.amount, 0),
    [items, catalog],
  );

  const isCurrent = month === todayIso().slice(0, 7);

  return (
    <>
      <header className="screen-head">
        <div className="month-switch">
          <button aria-label="Попередній місяць" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft size={22} />
          </button>
          <h1>{monthLabel(month)}</h1>
          <button aria-label="Наступний місяць" disabled={isCurrent} onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight size={22} />
          </button>
        </div>
        <div className="total">
          <span className="total-sum">{formatUah(total)}</span>
          <span className="muted">
            {items ? `${items.length} ${plural(items.length, "запис", "записи", "записів")}` : "…"}
          </span>
        </div>
        {partner && (
          <div className="segmented" role="tablist">
            {(
              [
                ["me", "Я"],
                ["partner", partner.name],
                ["all", "Разом"],
              ] as [Who, string][]
            ).map(([k, label]) => (
              <button key={k} role="tab" aria-selected={who === k} className={who === k ? "on" : ""} onClick={() => setWho(k)}>
                {label}
              </button>
            ))}
          </div>
        )}
        <label className="search">
          <Search size={16} />
          <input placeholder="Коментар, категорія або тег" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </header>

      {error && <p className="error pad">{error}</p>}
      {items === null && !error && <SkeletonList />}
      {items?.length === 0 && (
        <div className="empty">
          <Receipt size={36} strokeWidth={1.5} />
          <p>{q ? "Нічого не знайдено" : "Цього місяця ще немає витрат. Натисни «+», щоб додати."}</p>
        </div>
      )}

      {days.map(([date, list]) => (
        <section key={date} className="day">
          <div className="day-head">
            <span>{dayLabel(date)}</span>
            <span>{formatUah(list.reduce((s, e) => s + e.amount, 0))}</span>
          </div>
          <div className="card list">
            {list.map((e) => {
              const cat = catalog.byId.get(e.categoryId ?? -1);
              const group = cat ? catalog.groupById.get(cat.groupId) : undefined;
              return (
                <button key={e.id} className="row" onClick={() => onOpen(e)}>
                  <CategoryIcon name={cat?.icon ?? "circle"} color={group?.color ?? "#8E959E"} size={18} />
                  <span className="row-main">
                    <span className="row-title">{cat?.name ?? "Без категорії"}</span>
                    <span className="row-sub">
                      {[who === "all" && partner ? userName.get(e.userId) : null, e.comment, ...e.tags.map((t) => `#${t}`)]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className={`row-amount ${e.compensated ? "struck" : ""}`}>−{formatUah(e.amount)}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}

function SkeletonList() {
  return (
    <div className="card list pad-top">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="row skeleton">
          <span className="sk-circle" />
          <span className="sk-line" />
        </div>
      ))}
    </div>
  );
}
