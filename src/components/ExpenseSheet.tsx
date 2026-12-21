import { useMemo, useRef, useState, type FormEvent } from "react";
import { Ban, Delete, Trash2, X } from "lucide-react";
import type { Expense, ExpenseInput, User } from "../../shared/types";
import { api } from "../api";
import type { Catalog } from "../App";
import { CategoryIcon } from "../icons";
import { formatUah, shiftIso, todayIso } from "../format";
import { evaluate, OPS, press } from "../calc";

interface Props {
  expense?: Expense;
  me: User;
  users: User[];
  catalog: Catalog;
  knownTags: string[];
  onClose: () => void;
  onSaved: (message: string, undo?: () => Promise<unknown>) => void;
}

export function ExpenseSheet({ expense, me, users, catalog, knownTags, onClose, onSaved }: Props) {
  const [amount, setAmount] = useState(expense ? String(expense.amount) : ""); // вираз калькулятора
  const [pad, setPad] = useState(!expense);
  const value = evaluate(amount);
  const isExpr = /[+−×÷]/.test(amount);
  const [categoryId, setCategoryId] = useState<number | null>(expense?.categoryId ?? null);
  const [date, setDate] = useState(expense?.date ?? todayIso());
  const [comment, setComment] = useState(expense?.comment ?? "");
  const [tags, setTags] = useState<string[]>(expense?.tags ?? []);
  const [tagDraft, setTagDraft] = useState("");
  const [compensated, setCompensated] = useState(expense?.compensated ?? false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const tagInput = useRef<HTMLInputElement>(null);

  const pending = expense?.status === "pending";
  const author = expense && expense.userId !== me.id ? users.find((u) => u.id === expense.userId)?.name : null;

  const active = catalog.categories.filter((c) => !c.archived || c.id === categoryId);
  const expenseCats = active.filter((c) => c.type === "expense");
  const savingCats = active.filter((c) => c.type === "saving");

  const suggestions = useMemo(() => {
    const d = tagDraft.replace(/^#/, "").toLowerCase();
    const chosen = new Set(tags.map((t) => t.toLowerCase()));
    return knownTags.filter((t) => !chosen.has(t.toLowerCase()) && (!d || t.toLowerCase().includes(d))).slice(0, 8);
  }, [tagDraft, tags, knownTags]);

  function addTag(raw: string) {
    const t = raw.replace(/^#+/, "").trim();
    if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) setTags([...tags, t]);
    setTagDraft("");
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const allTags = tagDraft.trim() ? [...tags, tagDraft.replace(/^#+/, "").trim()] : tags;
    const input: ExpenseInput = {
      amount: Math.round(value ?? 0),
      categoryId,
      date,
      comment,
      tags: allTags,
      compensated,
    };
    if (!input.amount || input.amount <= 0) return setError("Вкажи суму");
    if (!categoryId) return setError("Обери категорію");
    setBusy(true);
    setError("");
    try {
      if (expense) {
        await api.updateExpense(expense.id, input);
        onSaved(pending ? "Витрату зафіксовано" : "Зміни збережено");
      } else {
        await api.createExpense(input);
        onSaved("Витрату додано");
      }
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function reject() {
    if (!expense) return;
    setBusy(true);
    try {
      await api.rejectExpense(expense.id);
      onSaved("Не враховано як витрату", () => api.unrejectExpense(expense.id));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!expense) return;
    setBusy(true);
    try {
      await api.deleteExpense(expense.id);
      onSaved("Витрату видалено", () => api.restoreExpense(expense.id));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const renderCats = (list: typeof active) =>
    list.map((c) => {
      const g = catalog.groupById.get(c.groupId);
      return (
        <button
          type="button"
          key={c.id}
          className={`cat-chip ${categoryId === c.id ? "on" : ""}`}
          onClick={() => {
            setCategoryId(c.id);
            if (value !== null) {
              setAmount(String(Math.round(value)));
              setPad(false);
            }
          }}
          style={categoryId === c.id ? { borderColor: g?.color } : undefined}
        >
          <CategoryIcon name={c.icon} color={g?.color ?? "#8E959E"} size={16} />
          <span>{c.name}</span>
        </button>
      );
    });

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <div className="sheet-head">
          <h2>{pending ? "Операція з Моно" : expense ? "Витрата" : "Нова витрата"}</h2>
          <button type="button" className="icon-btn" aria-label="Закрити" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {author && <p className="muted small">Внесла / вніс: {author}</p>}
        {expense?.merchant && (
          <p className="merchant">
            {expense.merchant}
            {expense.currencyCode && expense.currencyCode !== 980 && expense.operationAmount
              ? ` · ${expense.operationAmount} ${currency(expense.currencyCode)}`
              : ""}
            {!categoryId && pending ? " · категорію не вгадано" : ""}
          </p>
        )}

        <div
          className={`amount calc-display ${pad ? "active" : ""}`}
          role="textbox"
          aria-label="Сума"
          tabIndex={0}
          onClick={() => setPad(true)}
          onKeyDown={(e) => {
            const map: Record<string, string> = { "*": "×", "/": "÷", "-": "−", ".": ",", Backspace: "⌫", Delete: "C" };
            const k = map[e.key] ?? e.key;
            if (/^[\d+−×÷,⌫C]$/.test(k)) {
              e.preventDefault();
              setAmount(press(amount, k));
            }
          }}
        >
          <span className={`calc-expr ${amount ? "" : "placeholder"}`}>{amount || "0"}</span>
          <span className="calc-cur">₴</span>
        </div>
        {isExpr && <p className="calc-result">{value === null ? "…" : `= ${formatUah(Math.round(value))}`}</p>}
        {pad && (
          <div className="keypad">
            {["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", ",", "0", "⌫", "+"].map((k) => (
              <button
                type="button"
                key={k}
                className={OPS.includes(k) ? "op" : k === "⌫" ? "fn" : ""}
                aria-label={k === "⌫" ? "Стерти" : k}
                onClick={() => setAmount((a) => press(a, k))}
              >
                {k === "⌫" ? <Delete size={20} /> : k}
              </button>
            ))}
          </div>
        )}

        <div className="cat-grid">{renderCats(expenseCats)}</div>
        {savingCats.length > 0 && (
          <>
            <p className="section-label">Заощадження</p>
            <div className="cat-grid">{renderCats(savingCats)}</div>
          </>
        )}

        <div className="field-row">
          <div className="date-quick">
            {[
              [todayIso(), "Сьогодні"],
              [shiftIso(todayIso(), -1), "Вчора"],
            ].map(([d, l]) => (
              <button type="button" key={d} className={date === d ? "on" : ""} onClick={() => setDate(d)}>
                {l}
              </button>
            ))}
          </div>
          <input type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} aria-label="Дата" />
        </div>

        <input
          className="text"
          placeholder="Коментар"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={500}
        />

        <div className="tags" onClick={() => tagInput.current?.focus()}>
          {tags.map((t) => (
            <span key={t} className="tag">
              #{t}
              <button type="button" aria-label={`Прибрати ${t}`} onClick={() => setTags(tags.filter((x) => x !== t))}>
                <X size={12} />
              </button>
            </span>
          ))}
          <input
            ref={tagInput}
            placeholder={tags.length ? "" : "#хештег"}
            value={tagDraft}
            onChange={(e) => setTagDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === "," || e.key === " ") {
                if (tagDraft.trim()) {
                  e.preventDefault();
                  addTag(tagDraft);
                }
              } else if (e.key === "Backspace" && !tagDraft && tags.length) {
                setTags(tags.slice(0, -1));
              }
            }}
          />
        </div>
        {suggestions.length > 0 && (
          <div className="tag-suggest">
            {suggestions.map((t) => (
              <button type="button" key={t} onClick={() => addTag(t)}>
                #{t}
              </button>
            ))}
          </div>
        )}

        <label className="switch">
          <input type="checkbox" checked={compensated} onChange={(e) => setCompensated(e.target.checked)} />
          <span>
            Компенсовано
            <small>не враховується у витратах</small>
          </span>
        </label>

        {error && <p className="error">{error}</p>}

        <div className="sheet-actions">
          {pending && (
            <button type="button" className="btn" onClick={reject} disabled={busy}>
              <Ban size={18} /> Не витрата
            </button>
          )}
          {expense && !pending && (
            <button type="button" className="btn danger" onClick={remove} disabled={busy} aria-label="Видалити">
              <Trash2 size={18} />
            </button>
          )}
          <button className="btn primary grow" disabled={busy}>
            {busy ? "Зберігаю…" : pending ? "Підтвердити" : expense ? "Зберегти" : "Додати"}
          </button>
        </div>
      </form>
    </div>
  );
}

const CURRENCIES: Record<number, string> = { 840: "USD", 978: "EUR", 985: "PLN", 826: "GBP", 203: "CZK", 941: "RSD" };
const currency = (code: number) => CURRENCIES[code] ?? String(code);
