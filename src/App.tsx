import { useCallback, useEffect, useState } from "react";
import { ChartColumn, ChartPie, ChevronRight, Ellipsis, Inbox as InboxIcon, ListOrdered, Plus, Target } from "lucide-react";
import type { Category, CategoryGroup, Expense, User } from "../shared/types";
import { api, ApiError } from "./api";
import { Login } from "./screens/Login";
import { Register } from "./screens/Register";
import { More } from "./screens/More";
import { Overview } from "./screens/Overview";
import { Budget } from "./screens/Budget";
import { Analytics } from "./screens/Analytics";
import { ExpenseSheet } from "./components/ExpenseSheet";
import { Toast, type ToastData } from "./components/Toast";
import { Inbox } from "./components/Inbox";

export interface Catalog {
  groups: CategoryGroup[];
  categories: Category[];
  byId: Map<number, Category>;
  groupById: Map<number, CategoryGroup>;
}

type Tab = "overview" | "analytics" | "budget" | "register" | "more";

export default function App() {
  const [me, setMe] = useState<User | null | undefined>(undefined);
  const [users, setUsers] = useState<User[]>([]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [tab, setTab] = useState<Tab>("register");
  const [sheet, setSheet] = useState<{ expense?: Expense } | null>(null);
  const [version, setVersion] = useState(0); // збільшується після кожної зміни — екрани перечитують дані
  const [toast, setToast] = useState<ToastData | null>(null);
  const [inbox, setInbox] = useState<Expense[]>([]);
  const [showInbox, setShowInbox] = useState(() => location.search === "?inbox");

  // відкриття зі сповіщення
  useEffect(() => {
    if (location.search) history.replaceState(null, "", "/");
    const onMessage = (e: MessageEvent) => {
      if (e.data !== "open-inbox") return;
      loadInbox();
      setShowInbox(true);
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    api.me().then(setMe).catch((e) => setMe(e instanceof ApiError && e.status === 401 ? null : null));
  }, []);

  const loadCatalog = useCallback(async () => {
    const { groups, categories } = await api.categories();
    setCatalog({
      groups,
      categories,
      byId: new Map(categories.map((c) => [c.id, c])),
      groupById: new Map(groups.map((g) => [g.id, g])),
    });
  }, []);

  useEffect(() => {
    if (!me) return;
    loadCatalog();
    api.users().then(setUsers);
    api.tags().then(setTags);
  }, [me, loadCatalog]);

  const loadInbox = useCallback(() => {
    api.inbox().then(setInbox).catch(() => {});
  }, []);

  // нові списання з Моно: при відкритті, при поверненні в застосунок і раз на хвилину
  useEffect(() => {
    if (!me) return;
    loadInbox();
    const t = setInterval(loadInbox, 60_000);
    const onVisible = () => document.visibilityState === "visible" && loadInbox();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [me, loadInbox]);

  const changed = useCallback((message?: string, undo?: () => Promise<unknown>) => {
    setVersion((v) => v + 1);
    api.tags().then(setTags);
    loadInbox();
    if (message) setToast({ message, undo, key: Date.now() });
  }, [loadInbox]);

  if (me === undefined) return <div className="splash" />;
  if (me === null) return <Login onLogin={setMe} />;
  if (!catalog) return <div className="splash" />;

  const partner = users.find((u) => u.id !== me.id) ?? null;

  return (
    <div className="app">
      <main className="screen">
        {inbox.length > 0 && (
          <button className="inbox-banner" onClick={() => setShowInbox(true)}>
            <InboxIcon size={20} />
            <span>
              Нові з Моно: <strong>{inbox.length}</strong> — обери категорію
            </span>
            <ChevronRight size={18} />
          </button>
        )}
        {tab === "register" && (
          <Register
            me={me}
            partner={partner}
            users={users}
            catalog={catalog}
            version={version}
            onOpen={(expense) => setSheet({ expense })}
          />
        )}
        {tab === "overview" && <Overview me={me} partner={partner} catalog={catalog} version={version} />}
        {tab === "analytics" && <Analytics me={me} partner={partner} catalog={catalog} version={version} />}
        {tab === "budget" && <Budget catalog={catalog} version={version} />}
        {tab === "more" && (
          <More me={me} catalog={catalog} onCatalogChange={loadCatalog} onLogout={() => setMe(null)} />
        )}
      </main>

      <nav className="tabbar">
        <TabButton icon={ChartPie} label="Огляд" active={tab === "overview"} onClick={() => setTab("overview")} />
        <TabButton icon={ChartColumn} label="Аналітика" active={tab === "analytics"} onClick={() => setTab("analytics")} />
        <TabButton icon={Target} label="Бюджет" active={tab === "budget"} onClick={() => setTab("budget")} />
        <TabButton icon={ListOrdered} label="Реєстр" active={tab === "register"} onClick={() => setTab("register")} />
        <TabButton icon={Ellipsis} label="Ще" active={tab === "more"} onClick={() => setTab("more")} />
        <button className="tab-add" aria-label="Додати витрату" onClick={() => setSheet({})}>
          <Plus size={28} strokeWidth={2.25} />
        </button>
      </nav>

      {sheet && (
        <ExpenseSheet
          expense={sheet.expense}
          me={me}
          users={users}
          catalog={catalog}
          knownTags={tags}
          onClose={() => setSheet(null)}
          onSaved={(message, undo) => {
            setSheet(null);
            changed(message, undo);
          }}
        />
      )}
      {showInbox && !sheet && (
        <Inbox
          items={inbox}
          catalog={catalog}
          onOpen={(expense) => setSheet({ expense })}
          onClose={() => setShowInbox(false)}
          onChanged={(message, undo) => changed(message, undo)}
        />
      )}
      {toast && <Toast data={toast} onDone={() => setToast(null)} onUndone={() => changed()} />}
    </div>
  );
}

function TabButton(props: { icon: typeof Plus; label: string; active: boolean; onClick: () => void }) {
  const Icon = props.icon;
  return (
    <button className={`tab ${props.active ? "active" : ""}`} onClick={props.onClick}>
      <Icon size={22} strokeWidth={props.active ? 2.25 : 1.75} />
      <span>{props.label}</span>
    </button>
  );
}
