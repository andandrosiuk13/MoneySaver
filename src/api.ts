import type { AnalyticsData, BackfillResult, BudgetMonth, MonoStatus, Category, CategoryGroup, Expense, ExpenseInput, User, Who } from "../shared/types";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    credentials: "same-origin",
    headers: init.body ? { "Content-Type": "application/json" } : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Щось пішло не так");
  return data as T;
}

const body = (data: unknown) => JSON.stringify(data);

export const api = {
  me: () => call<User>("/me"),
  login: (login: string, password: string) => call<User>("/login", { method: "POST", body: body({ login, password }) }),
  logout: () => call("/logout", { method: "POST" }),
  users: () => call<User[]>("/users"),
  categories: () => call<{ groups: CategoryGroup[]; categories: Category[] }>("/categories"),
  createCategory: (c: { name: string; groupId: number; icon: string }) =>
    call<Category>("/categories", { method: "POST", body: body(c) }),
  updateCategory: (id: number, c: Partial<{ name: string; groupId: number; icon: string; archived: boolean }>) =>
    call(`/categories/${id}`, { method: "PATCH", body: body(c) }),
  tags: () => call<string[]>("/tags"),
  expenses: (p: { from?: string; to?: string; who?: Who; q?: string }) => {
    const qs = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]);
    return call<Expense[]>(`/expenses?${qs}`);
  },
  createExpense: (e: ExpenseInput) => call<{ id: string }>("/expenses", { method: "POST", body: body(e) }),
  updateExpense: (id: string, e: ExpenseInput) => call(`/expenses/${id}`, { method: "PATCH", body: body(e) }),
  deleteExpense: (id: string) => call(`/expenses/${id}`, { method: "DELETE" }),
  budget: (month: string) => call<BudgetMonth>(`/budget/${month}`),
  setLimit: (month: string, categoryId: number, amount: number) =>
    call(`/budget/${month}/${categoryId}`, { method: "PUT", body: body({ amount }) }),
  fillBudget: (month: string, from: "previous" | "avg3") =>
    call<{ ok: true; from: string }>(`/budget/${month}/fill`, { method: "POST", body: body({ from }) }),
  analytics: (who: Who) => call<AnalyticsData>(`/analytics?who=${who}`),
  inbox: () => call<Expense[]>("/inbox"),
  rejectExpense: (id: string) => call(`/expenses/${id}/reject`, { method: "POST" }),
  unrejectExpense: (id: string) => call(`/expenses/${id}/unreject`, { method: "POST" }),
  mono: () => call<MonoStatus>("/mono"),
  monoConnect: (token: string) => call<MonoStatus>("/mono/connect", { method: "POST", body: body({ token }) }),
  monoSelect: (selected: string[]) => call<MonoStatus>("/mono/accounts", { method: "PUT", body: body({ selected }) }),
  monoBackfill: (account: string, from: string) =>
    call<BackfillResult>("/mono/backfill", { method: "POST", body: body({ account, from }) }),
  monoWebhook: () => call<MonoStatus>("/mono/webhook", { method: "POST" }),
  monoDisconnect: () => call<MonoStatus>("/mono", { method: "DELETE" }),
  pushKey: () => call<{ key: string }>("/push/key"),
  pushSubscribe: (endpoint: string) => call("/push", { method: "POST", body: body({ endpoint }) }),
  pushUnsubscribe: (endpoint: string) => call("/push", { method: "DELETE", body: body({ endpoint }) }),
  pushTest: () => call("/push/test", { method: "POST" }),
  restoreExpense: (id: string) => call(`/expenses/${id}/restore`, { method: "POST" }),
};
