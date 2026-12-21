// «Вхідні»: нові списання з Моно, які чекають на категорію.
import { useState } from "react";
import { Check, X } from "lucide-react";
import type { Expense } from "../../shared/types";
import { api } from "../api";
import type { Catalog } from "../App";
import { CategoryIcon } from "../icons";
import { dayLabel, formatUah } from "../format";

export function Inbox({ items, catalog, onOpen, onClose, onChanged }: {
  items: Expense[];
  catalog: Catalog;
  onOpen: (e: Expense) => void;
  onClose: () => void;
  onChanged: (message: string, undo?: () => Promise<unknown>) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);

  async function quickConfirm(e: Expense) {
    setBusy(e.id);
    try {
      await api.updateExpense(e.id, {
        amount: e.amount,
        categoryId: e.categoryId,
        date: e.date,
        comment: e.comment,
        tags: e.tags,
        compensated: e.compensated,
      });
      onChanged(`${catalog.byId.get(e.categoryId ?? -1)?.name ?? "Витрату"} зафіксовано`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Нові з Моно · {items.length}</h2>
          <button className="icon-btn" aria-label="Закрити" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <p className="muted small hint">Тапни, щоб обрати категорію, додати коментар чи відхилити. ✓ — погодитись з підказкою.</p>
        {items.length === 0 && <p className="empty">Усе розібрано 🎉</p>}
        <div className="card list flat">
          {items.map((e) => {
            const cat = catalog.byId.get(e.categoryId ?? -1);
            const g = cat ? catalog.groupById.get(cat.groupId) : undefined;
            return (
              <div key={e.id} className="row inbox-row">
                <button className="inbox-main" onClick={() => onOpen(e)}>
                  <CategoryIcon name={cat?.icon ?? "circle"} color={g?.color ?? "#8E959E"} size={18} />
                  <span className="row-main">
                    <span className="row-title">{e.merchant || "Операція"}</span>
                    <span className="row-sub">
                      {dayLabel(e.date)} · {cat ? cat.name : "без категорії"}
                      {e.comment ? ` · ${e.comment}` : ""}
                    </span>
                  </span>
                  <span className="row-amount">−{formatUah(e.amount)}</span>
                </button>
                <button
                  className="confirm-btn"
                  aria-label="Підтвердити з підказаною категорією"
                  disabled={!cat || busy === e.id}
                  onClick={() => quickConfirm(e)}
                >
                  <Check size={18} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
