// API застосунку. Усе під /api; решту віддає статика (SPA).
import type { Category, CategoryGroup, Expense, ExpenseInput, Who } from "../shared/types";
import {
  COOKIE,
  createSession,
  deleteSession,
  hashPassword,
  readCookie,
  safeEqual,
  sessionCookie,
  userFromToken,
} from "./auth";
import { getAnalytics } from "./analytics";
import { ingestTelegram } from "./telegram";
import { fillBudget, getBudget, setLimit } from "./budget";
import { exportMonth } from "./export";
import { learnRule, monoBackfill, monoConnect, monoDisconnect, monoHook, monoRegisterWebhook, monoSelect, monoStatus } from "./mono";
import { notifyUser, pushKey, pushSubscribe, pushTest, pushUnsubscribe } from "./push";

interface Env {
  DB: D1Database;
  TOKEN_KEY?: string;
  VAPID_JWK?: string;
}

type Me = { id: string; login: string; name: string };

const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
const fail = (status: number, message: string) => json({ error: message }, status);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Нормалізує хештеги: без #, без зайвих пробілів, без дублів (без урахування регістру). */
export function normalizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Map<string, string>();
  for (const t of raw) {
    const clean = String(t).replace(/^#+/, "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (clean && !seen.has(clean.toLowerCase())) seen.set(clean.toLowerCase(), clean);
  }
  return [...seen.values()].slice(0, 10);
}

function parseExpenseInput(body: any): ExpenseInput | string {
  const amount = Math.round(Number(body?.amount));
  if (!Number.isFinite(amount) || amount <= 0) return "Сума має бути більшою за нуль";
  if (amount > 10_000_000) return "Завелика сума";
  if (typeof body?.date !== "string" || !DATE_RE.test(body.date)) return "Некоректна дата";
  const categoryId = body?.categoryId == null ? null : Number(body.categoryId);
  if (categoryId !== null && !Number.isInteger(categoryId)) return "Некоректна категорія";
  return {
    amount,
    date: body.date,
    categoryId,
    comment: String(body?.comment ?? "").trim().slice(0, 500),
    tags: normalizeTags(body?.tags),
    compensated: Boolean(body?.compensated),
  };
}

async function readJson(req: Request): Promise<any> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

// ---------- обробники ----------

const LOGIN_WINDOW_S = 15 * 60;
const LOGIN_MAX_FAILS = 10;

async function login(req: Request, env: Env) {
  const ip = req.headers.get("CF-Connecting-IP") ?? "local";
  const since = Math.floor(Date.now() / 1000) - LOGIN_WINDOW_S;
  const fails = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND at > ?")
    .bind(ip, since)
    .first<{ n: number }>();
  if ((fails?.n ?? 0) >= LOGIN_MAX_FAILS) return fail(429, "Забагато спроб. Спробуй за 15 хвилин");
  const body = await readJson(req);
  const loginName = String(body?.login ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  const row = await env.DB.prepare("SELECT id, login, name, pass_salt, pass_hash FROM users WHERE login = ?")
    .bind(loginName)
    .first<{ id: string; login: string; name: string; pass_salt: string; pass_hash: string }>();
  // хешуємо навіть для неіснуючого логіна, щоб час відповіді не видавав, чи він є
  const hash = await hashPassword(password, row?.pass_salt ?? "00".repeat(16));
  if (!row || !safeEqual(hash, row.pass_hash)) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM login_attempts WHERE at <= ?").bind(since),
      env.DB.prepare("INSERT INTO login_attempts (ip, at) VALUES (?, ?)").bind(ip, since + LOGIN_WINDOW_S),
    ]);
    return fail(401, "Невірний логін або пароль");
  }
  const token = await createSession(env.DB, row.id);
  const secure = new URL(req.url).protocol === "https:";
  return json({ id: row.id, login: row.login, name: row.name }, 200, { "Set-Cookie": sessionCookie(token, secure) });
}

async function logout(req: Request, env: Env) {
  const token = readCookie(req, COOKIE);
  if (token) await deleteSession(env.DB, token);
  const secure = new URL(req.url).protocol === "https:";
  return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", secure, 0) });
}

async function listUsers(env: Env) {
  const { results } = await env.DB.prepare("SELECT id, login, name FROM users ORDER BY created_at").all();
  return json(results);
}

async function listCategories(env: Env) {
  const groups = await env.DB.prepare("SELECT id, name, color FROM category_groups ORDER BY sort, id").all<CategoryGroup>();
  const cats = await env.DB.prepare(
    "SELECT id, name, group_id, type, icon, archived FROM categories ORDER BY sort, id",
  ).all<any>();
  const categories: Category[] = cats.results.map((c) => ({
    id: c.id,
    name: c.name,
    groupId: c.group_id,
    type: c.type,
    icon: c.icon,
    archived: Boolean(c.archived),
  }));
  return json({ groups: groups.results, categories });
}

async function createCategory(req: Request, env: Env) {
  const body = await readJson(req);
  const name = String(body?.name ?? "").trim().slice(0, 40);
  const groupId = Number(body?.groupId);
  const icon = String(body?.icon ?? "circle").slice(0, 40);
  const type = body?.type === "saving" ? "saving" : "expense";
  if (!name) return fail(400, "Вкажи назву категорії");
  const group = await env.DB.prepare("SELECT id FROM category_groups WHERE id = ?").bind(groupId).first();
  if (!group) return fail(400, "Обери групу");
  const exists = await env.DB.prepare("SELECT id FROM categories WHERE lower(name) = lower(?)").bind(name).first();
  if (exists) return fail(409, "Така категорія вже є");
  const res = await env.DB.prepare(
    "INSERT INTO categories (name, group_id, type, icon, sort) VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM categories)) RETURNING id",
  )
    .bind(name, groupId, type, icon)
    .first<{ id: number }>();
  return json({ id: res!.id, name, groupId, type, icon, archived: false } satisfies Category, 201);
}

async function updateCategory(req: Request, env: Env, id: number) {
  const body = await readJson(req);
  const current = await env.DB.prepare("SELECT id FROM categories WHERE id = ?").bind(id).first();
  if (!current) return fail(404, "Категорію не знайдено");
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (typeof body?.name === "string" && body.name.trim()) {
    const dup = await env.DB.prepare("SELECT id FROM categories WHERE lower(name) = lower(?) AND id <> ?")
      .bind(body.name.trim(), id)
      .first();
    if (dup) return fail(409, "Така категорія вже є");
    sets.push("name = ?");
    vals.push(body.name.trim().slice(0, 40));
  }
  if (typeof body?.icon === "string") (sets.push("icon = ?"), vals.push(body.icon.slice(0, 40)));
  if (body?.groupId != null) (sets.push("group_id = ?"), vals.push(Number(body.groupId)));
  if (typeof body?.archived === "boolean") (sets.push("archived = ?"), vals.push(body.archived ? 1 : 0));
  if (!sets.length) return fail(400, "Нічого змінювати");
  await env.DB.prepare(`UPDATE categories SET ${sets.join(", ")} WHERE id = ?`).bind(...vals, id).run();
  return json({ ok: true });
}

function rowToExpense(r: any, tags: Map<string, string[]>): Expense {
  return {
    id: r.id,
    userId: r.user_id,
    date: r.date,
    amount: r.amount,
    categoryId: r.category_id,
    comment: r.comment,
    tags: tags.get(r.id) ?? [],
    compensated: Boolean(r.compensated),
    source: r.source,
    status: r.status,
    merchant: r.merchant ?? null,
    mcc: r.mcc ?? null,
    operationAmount: r.operation_amount ?? null,
    currencyCode: r.currency_code ?? null,
  };
}

async function loadTags(env: Env, ids: string[]) {
  const map = new Map<string, string[]>();
  // D1 обмежує кількість параметрів у запиті — ділимо на шматки
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const { results } = await env.DB.prepare(
      `SELECT expense_id, tag FROM expense_tags WHERE expense_id IN (${chunk.map(() => "?").join(",")}) ORDER BY tag`,
    )
      .bind(...chunk)
      .all<{ expense_id: string; tag: string }>();
    for (const r of results) map.set(r.expense_id, [...(map.get(r.expense_id) ?? []), r.tag]);
  }
  return map;
}

async function listExpenses(url: URL, env: Env, me: Me) {
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const who = (url.searchParams.get("who") ?? "all") as Who;
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const where = ["e.deleted_at IS NULL", "e.status = 'confirmed'"];
  const vals: unknown[] = [];
  if (from && DATE_RE.test(from)) (where.push("e.date >= ?"), vals.push(from));
  if (to && DATE_RE.test(to)) (where.push("e.date <= ?"), vals.push(to));
  if (who === "me") (where.push("e.user_id = ?"), vals.push(me.id));
  if (who === "partner") (where.push("e.user_id <> ?"), vals.push(me.id));
  if (q) {
    where.push(`(lower(e.comment) LIKE ? OR lower(c.name) LIKE ? OR EXISTS
      (SELECT 1 FROM expense_tags t WHERE t.expense_id = e.id AND lower(t.tag) LIKE ?))`);
    vals.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  const { results } = await env.DB.prepare(
    `SELECT e.* FROM expenses e LEFT JOIN categories c ON c.id = e.category_id
     WHERE ${where.join(" AND ")} ORDER BY e.date DESC, e.created_at DESC LIMIT 10000`,
  )
    .bind(...vals)
    .all<any>();
  const tags = await loadTags(env, results.map((r) => r.id));
  return json(results.map((r) => rowToExpense(r, tags)));
}

function tagStatements(env: Env, id: string, tags: string[]) {
  return [
    env.DB.prepare("DELETE FROM expense_tags WHERE expense_id = ?").bind(id),
    ...tags.map((t) => env.DB.prepare("INSERT INTO expense_tags (expense_id, tag) VALUES (?, ?)").bind(id, t)),
  ];
}

async function categoryExists(env: Env, id: number | null) {
  if (id === null) return true;
  return Boolean(await env.DB.prepare("SELECT id FROM categories WHERE id = ?").bind(id).first());
}

async function createExpense(req: Request, env: Env, me: Me) {
  const input = parseExpenseInput(await readJson(req));
  if (typeof input === "string") return fail(400, input);
  if (!(await categoryExists(env, input.categoryId))) return fail(400, "Категорію не знайдено");
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO expenses (id, user_id, date, amount, category_id, comment, compensated, source) VALUES (?, ?, ?, ?, ?, ?, ?, 'manual')",
    ).bind(id, me.id, input.date, input.amount, input.categoryId, input.comment, input.compensated ? 1 : 0),
    ...tagStatements(env, id, input.tags),
  ]);
  return json({ id }, 201);
}

async function updateExpense(req: Request, env: Env, id: string) {
  // Редагувати можна і свої, і партнерські витрати: облік спільний
  const exists = await env.DB.prepare("SELECT id, merchant FROM expenses WHERE id = ? AND deleted_at IS NULL")
    .bind(id)
    .first<{ id: string; merchant: string | null }>();
  if (!exists) return fail(404, "Витрату не знайдено");
  const input = parseExpenseInput(await readJson(req));
  if (typeof input === "string") return fail(400, input);
  if (!(await categoryExists(env, input.categoryId))) return fail(400, "Категорію не знайдено");
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE expenses SET date = ?, amount = ?, category_id = ?, comment = ?, compensated = ?,
       status = 'confirmed', updated_at = datetime('now') WHERE id = ?`,
    ).bind(input.date, input.amount, input.categoryId, input.comment, input.compensated ? 1 : 0, id),
    ...tagStatements(env, id, input.tags),
  ]);
  // підтвердження або правка операції з Моно навчає підказки
  await learnRule(env.DB, exists.merchant, input.categoryId);
  return json({ ok: true });
}

async function setStatus(env: Env, id: string, from: string, to: string) {
  const res = await env.DB.prepare("UPDATE expenses SET status = ?, updated_at = datetime('now') WHERE id = ? AND status = ?")
    .bind(to, id, from)
    .run();
  if (!res.meta.changes) return fail(404, "Операцію не знайдено");
  return json({ ok: true });
}

async function inbox(env: Env, me: Me) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM expenses WHERE status = 'pending' AND deleted_at IS NULL AND user_id = ? ORDER BY date DESC, created_at DESC LIMIT 200",
  )
    .bind(me.id)
    .all<any>();
  const tags = await loadTags(env, results.map((r) => r.id));
  return json(results.map((r) => rowToExpense(r, tags)));
}

async function deleteExpense(env: Env, id: string) {
  // мʼяке видалення: запис лишається в базі, його можна відновити
  const res = await env.DB.prepare(
    "UPDATE expenses SET deleted_at = datetime('now') WHERE id = ? AND deleted_at IS NULL",
  )
    .bind(id)
    .run();
  if (!res.meta.changes) return fail(404, "Витрату не знайдено");
  return json({ ok: true });
}

async function restoreExpense(env: Env, id: string) {
  await env.DB.prepare("UPDATE expenses SET deleted_at = NULL WHERE id = ?").bind(id).run();
  return json({ ok: true });
}

async function listTags(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT t.tag, COUNT(*) AS n FROM expense_tags t JOIN expenses e ON e.id = t.expense_id
     WHERE e.deleted_at IS NULL GROUP BY t.tag ORDER BY n DESC LIMIT 200`,
  ).all<{ tag: string; n: number }>();
  return json(results.map((r) => r.tag));
}

// ---------- маршрутизація ----------

async function handle(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  const m = req.method;

  if (path === "/api/login" && m === "POST") return login(req, env);
  const hook = path.match(/^\/api\/mono\/hook\/([0-9a-f]{32})$/);
  if (hook && (m === "GET" || m === "POST")) {
    // сповіщення надсилаємо після відповіді: банк чекає лише кілька секунд
    return monoHook(req, env, hook[1], (userId) => ctx.waitUntil(notifyUser(env, userId, url.origin)));
  }
  if (path === "/api/logout" && m === "POST") return logout(req, env);
  if (path === "/api/ingest/telegram" && m === "POST") return ingestTelegram(req, env.DB);

  const me = await userFromToken(env.DB, readCookie(req, COOKIE));
  if (!me) return fail(401, "Потрібно увійти");

  if (path === "/api/me" && m === "GET") return json(me);
  if (path === "/api/users" && m === "GET") return listUsers(env);
  if (path === "/api/categories" && m === "GET") return listCategories(env);
  if (path === "/api/categories" && m === "POST") return createCategory(req, env);
  if (path === "/api/tags" && m === "GET") return listTags(env);
  if (path === "/api/expenses" && m === "GET") return listExpenses(url, env, me);
  if (path === "/api/expenses" && m === "POST") return createExpense(req, env, me);
  if (path === "/api/analytics" && m === "GET") {
    const who = url.searchParams.get("who");
    return getAnalytics(env.DB, who === "me" || who === "partner" ? who : "all", me.id);
  }
  if (path === "/api/inbox" && m === "GET") return inbox(env, me);
  if (path === "/api/mono" && m === "GET") return monoStatus(env, me.id);
  if (path === "/api/mono" && m === "DELETE") return monoDisconnect(env, me.id);
  if (path === "/api/mono/connect" && m === "POST") return monoConnect(req, env, me.id);
  if (path === "/api/mono/accounts" && m === "PUT") return monoSelect(req, env, me.id);
  if (path === "/api/mono/backfill" && m === "POST") return monoBackfill(req, env, me.id);
  if (path === "/api/mono/webhook" && m === "POST") return monoRegisterWebhook(req, env, me.id);

  if (path === "/api/push/key" && m === "GET") return pushKey(env);
  if (path === "/api/push" && m === "POST") return pushSubscribe(req, env, me.id);
  if (path === "/api/push" && m === "DELETE") return pushUnsubscribe(req, env, me.id);
  if (path === "/api/push/test" && m === "POST") return pushTest(req, env, me.id);

  let match = path.match(/^\/api\/export\/(\d{4}-\d{2})\.xlsx$/);
  if (match && m === "GET") return exportMonth(env.DB, match[1]);

  match = path.match(/^\/api\/budget\/(\d{4}-\d{2})$/);
  if (match && m === "GET") return getBudget(env.DB, match[1]);
  match = path.match(/^\/api\/budget\/(\d{4}-\d{2})\/fill$/);
  if (match && m === "POST") return fillBudget(env.DB, match[1], req);
  match = path.match(/^\/api\/budget\/(\d{4}-\d{2})\/(\d+)$/);
  if (match && m === "PUT") return setLimit(env.DB, match[1], Number(match[2]), req);

  match = path.match(/^\/api\/categories\/(\d+)$/);
  if (match && m === "PATCH") return updateCategory(req, env, Number(match[1]));

  match = path.match(/^\/api\/expenses\/([0-9a-f-]{36})(\/restore|\/reject|\/unreject)?$/);
  if (match) {
    if (match[2] === "/restore" && m === "POST") return restoreExpense(env, match[1]);
    if (match[2] === "/reject" && m === "POST") return setStatus(env, match[1], "pending", "rejected");
    if (match[2] === "/unreject" && m === "POST") return setStatus(env, match[1], "rejected", "pending");
    if (!match[2] && m === "PATCH") return updateExpense(req, env, match[1]);
    if (!match[2] && m === "DELETE") return deleteExpense(env, match[1]);
  }
  return fail(404, "Не знайдено");
}

export default {
  async fetch(req, env, ctx): Promise<Response> {
    try {
      return await handle(req, env, ctx);
    } catch (e) {
      console.error(e);
      return fail(500, "Помилка сервера");
    }
  },
} satisfies ExportedHandler<Env>;
