import { useState } from "react";
import { Archive, ChevronRight, Download, LogOut, Plus, X } from "lucide-react";
import type { Category, User } from "../../shared/types";
import { api } from "../api";
import type { Catalog } from "../App";
import { CategoryIcon, ICONS } from "../icons";
import { MonoSettings } from "../components/MonoSettings";
import { PushSettings } from "../components/PushSettings";
import { disablePush } from "../push";
import { monthLabel, shiftMonth, todayIso } from "../format";

interface Props {
  me: User;
  catalog: Catalog;
  onCatalogChange: () => Promise<void>;
  onLogout: () => void;
}

export function More({ me, catalog, onCatalogChange, onLogout }: Props) {
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [exportMonth, setExportMonth] = useState(shiftMonth(todayIso().slice(0, 7), -1));

  return (
    <>
      <header className="screen-head">
        <h1>Ще</h1>
      </header>

      <div className="section-head">
        <h2>Monobank</h2>
      </div>
      <MonoSettings />

      <div className="section-head pad-top">
        <h2>Сповіщення</h2>
      </div>
      <PushSettings />

      <div className="section-head pad-top">
        <h2>Категорії</h2>
        <button className="btn small" onClick={() => setEditing("new")}>
          <Plus size={16} /> Нова
        </button>
      </div>

      {catalog.groups.map((g) => {
        const cats = catalog.categories.filter((c) => c.groupId === g.id && (showArchived || !c.archived));
        if (!cats.length) return null;
        return (
          <section key={g.id} className="day">
            <div className="day-head">
              <span>{g.name}</span>
            </div>
            <div className="card list">
              {cats.map((c) => (
                <button key={c.id} className={`row ${c.archived ? "dim" : ""}`} onClick={() => setEditing(c)}>
                  <CategoryIcon name={c.icon} color={g.color} size={18} />
                  <span className="row-main">
                    <span className="row-title">{c.name}</span>
                    {c.archived && <span className="row-sub">в архіві</span>}
                  </span>
                  <ChevronRight size={18} className="muted" />
                </button>
              ))}
            </div>
          </section>
        );
      })}

      <button className="link-btn" onClick={() => setShowArchived(!showArchived)}>
        {showArchived ? "Сховати архівні" : "Показати архівні"}
      </button>

      <div className="section-head pad-top">
        <h2>Експорт для BI</h2>
      </div>
      <div className="card export-card">
        <p className="muted small">
          Файл у форматі старих вивантажень. Поклади його в папку Буджет\\Витрати — звіт підхопить після Refresh.
        </p>
        <div className="field-row">
          <input
            type="month"
            value={exportMonth}
            max={todayIso().slice(0, 7)}
            onChange={(e) => e.target.value && setExportMonth(e.target.value)}
            aria-label="Місяць експорту"
          />
          <a className="btn primary" href={`/api/export/${exportMonth}.xlsx`} download={`${exportMonth}.xlsx`}>
            <Download size={18} /> {monthLabel(exportMonth)}
          </a>
        </div>
      </div>

      <div className="card list pad-top">
        <button
          className="row"
          onClick={async () => {
            await disablePush().catch(() => {});
            await api.logout();
            onLogout();
          }}
        >
          <LogOut size={20} />
          <span className="row-main">
            <span className="row-title">Вийти</span>
            <span className="row-sub">{me.name}</span>
          </span>
        </button>
      </div>

      {editing && (
        <CategorySheet
          category={editing === "new" ? undefined : editing}
          catalog={catalog}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            await onCatalogChange();
            setEditing(null);
          }}
        />
      )}
    </>
  );
}

function CategorySheet(props: {
  category?: Category;
  catalog: Catalog;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { category, catalog } = props;
  const [name, setName] = useState(category?.name ?? "");
  const [groupId, setGroupId] = useState(category?.groupId ?? catalog.groups[0]?.id);
  const [icon, setIcon] = useState(category?.icon ?? "circle");
  const [error, setError] = useState("");
  const color = catalog.groupById.get(groupId)?.color ?? "#8E959E";

  async function run(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
      await props.onSaved();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={props.onClose}>
      <form
        className="sheet"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return setError("Вкажи назву");
          run(() =>
            category
              ? api.updateCategory(category.id, { name: name.trim(), groupId, icon })
              : api.createCategory({ name: name.trim(), groupId, icon }),
          );
        }}
      >
        <div className="sheet-head">
          <h2>{category ? "Категорія" : "Нова категорія"}</h2>
          <button type="button" className="icon-btn" aria-label="Закрити" onClick={props.onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="cat-preview">
          <CategoryIcon name={icon} color={color} size={24} />
          <input className="text" placeholder="Назва" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </div>

        <p className="section-label">Група</p>
        <div className="chips">
          {catalog.groups.map((g) => (
            <button
              type="button"
              key={g.id}
              className={groupId === g.id ? "on" : ""}
              style={groupId === g.id ? { background: g.color, borderColor: g.color, color: "#fff" } : undefined}
              onClick={() => setGroupId(g.id)}
            >
              {g.name}
            </button>
          ))}
        </div>

        <p className="section-label">Іконка</p>
        <div className="icon-grid">
          {Object.keys(ICONS).map((k) => (
            <button type="button" key={k} className={icon === k ? "on" : ""} onClick={() => setIcon(k)} aria-label={k}>
              <CategoryIcon name={k} color={icon === k ? color : "#8E959E"} size={18} />
            </button>
          ))}
        </div>

        {error && <p className="error">{error}</p>}
        <div className="sheet-actions">
          {category && (
            <button
              type="button"
              className="btn"
              onClick={() => run(() => api.updateCategory(category.id, { archived: !category.archived }))}
            >
              <Archive size={18} /> {category.archived ? "Повернути" : "В архів"}
            </button>
          )}
          <button className="btn primary grow">Зберегти</button>
        </div>
      </form>
    </div>
  );
}
