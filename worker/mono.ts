// Monobank: підключення за особистим токеном, вибір рахунків, webhook, «Вхідні».
// Токен зберігається лише на сервері, зашифрований AES-GCM ключем із секрету TOKEN_KEY.
import { categoryByMcc, normalizeMerchant, TRANSFER_MCC } from "./mcc";

export interface MonoEnv {
  DB: D1Database;
  TOKEN_KEY?: string; // base64, 32 байти
}

const API = "https://api.monobank.ua";
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
const fail = (status: number, error: string) => json({ error }, status);

// ---------- шифрування токена ----------

async function key(env: MonoEnv) {
  if (!env.TOKEN_KEY) throw new Error("Не задано секрет TOKEN_KEY");
  const raw = Uint8Array.from(atob(env.TOKEN_KEY), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function encrypt(env: MonoEnv, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(env), new TextEncoder().encode(text));
  return `${b64(iv)}.${b64(new Uint8Array(ct))}`;
}
async function decrypt(env: MonoEnv, blob: string) {
  const [iv, ct] = blob.split(".");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await key(env), unb64(ct));
  return new TextDecoder().decode(pt);
}

// ---------- типи Monobank ----------

interface MonoAccount {
  id: string;
  type: string; // black, white, platinum, fop, eAid …
  currencyCode: number;
  maskedPan: string[];
  iban: string;
}
interface StatementItem {
  id: string;
  time: number;
  description: string;
  mcc: number;
  originalMcc?: number;
  amount: number; // у копійках валюти рахунку, від'ємне = списання
  operationAmount: number;
  currencyCode: number;
  hold: boolean;
  cashbackAmount?: number;
  comment?: string;
}

const publicAccount = (a: MonoAccount) => ({
  id: a.id,
  type: a.type,
  currencyCode: a.currencyCode,
  pan: a.maskedPan?.[0] ?? a.iban?.slice(-8) ?? "",
});

// ---------- обробники для користувача ----------

export async function monoStatus(env: MonoEnv, userId: string) {
  const row = await env.DB.prepare(
    "SELECT client_name, accounts_json, selected_json, webhook_set_at, last_event_at FROM mono_connections WHERE user_id = ?",
  )
    .bind(userId)
    .first<any>();
  if (!row) return json({ connected: false });
  return json({
    connected: true,
    clientName: row.client_name,
    accounts: JSON.parse(row.accounts_json),
    selected: JSON.parse(row.selected_json),
    webhookSetAt: row.webhook_set_at,
    lastEventAt: row.last_event_at,
  });
}

export async function monoConnect(req: Request, env: MonoEnv, userId: string) {
  const body = (await req.json().catch(() => null)) as { token?: string } | null;
  const token = String(body?.token ?? "").trim();
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return fail(400, "Це не схоже на токен Monobank");
  const res = await fetch(`${API}/personal/client-info`, { headers: { "X-Token": token } });
  if (res.status === 429) return fail(429, "Monobank просить зачекати хвилину і спробувати ще раз");
  if (!res.ok) return fail(400, "Monobank не прийняв токен. Перевір, чи скопійовано повністю");
  const info = (await res.json()) as { name: string; accounts: MonoAccount[] };
  const accounts = info.accounts.map(publicAccount);
  // за замовчуванням обираємо гривневі картки (не ФОП)
  const selected = accounts.filter((a) => a.currencyCode === 980 && a.type !== "fop").map((a) => a.id);
  const secret = crypto.randomUUID().replace(/-/g, "");
  await env.DB.prepare(
    `INSERT INTO mono_connections (user_id, token_enc, hook_secret, client_name, accounts_json, selected_json)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET token_enc = excluded.token_enc, client_name = excluded.client_name,
       accounts_json = excluded.accounts_json`,
  )
    .bind(userId, await encrypt(env, token), secret, info.name, JSON.stringify(accounts), JSON.stringify(selected))
    .run();
  return monoStatus(env, userId);
}

export async function monoSelect(req: Request, env: MonoEnv, userId: string) {
  const body = (await req.json().catch(() => null)) as { selected?: unknown } | null;
  const ids = Array.isArray(body?.selected) ? body!.selected.map(String).slice(0, 50) : [];
  await env.DB.prepare("UPDATE mono_connections SET selected_json = ? WHERE user_id = ?").bind(JSON.stringify(ids), userId).run();
  return monoStatus(env, userId);
}

export async function monoRegisterWebhook(req: Request, env: MonoEnv, userId: string) {
  const row = await env.DB.prepare("SELECT token_enc, hook_secret FROM mono_connections WHERE user_id = ?")
    .bind(userId)
    .first<{ token_enc: string; hook_secret: string }>();
  if (!row) return fail(404, "Спершу підключи Monobank");
  const origin = new URL(req.url).origin;
  if (!origin.startsWith("https://")) {
    return fail(400, "Webhook можна увімкнути лише на опублікованому застосунку (https). Локально він не працює.");
  }
  const res = await fetch(`${API}/personal/webhook`, {
    method: "POST",
    headers: { "X-Token": await decrypt(env, row.token_enc), "Content-Type": "application/json" },
    body: JSON.stringify({ webHookUrl: `${origin}/api/mono/hook/${row.hook_secret}` }),
  });
  if (res.status === 429) return fail(429, "Monobank просить зачекати хвилину і спробувати ще раз");
  if (!res.ok) return fail(502, `Monobank не встановив webhook (${res.status})`);
  await env.DB.prepare("UPDATE mono_connections SET webhook_set_at = datetime('now') WHERE user_id = ?").bind(userId).run();
  return monoStatus(env, userId);
}

export async function monoDisconnect(env: MonoEnv, userId: string) {
  const row = await env.DB.prepare("SELECT token_enc FROM mono_connections WHERE user_id = ?")
    .bind(userId)
    .first<{ token_enc: string }>();
  if (row) {
    // прибираємо webhook у банку; якщо не вдалося — все одно відключаємо в застосунку
    try {
      await fetch(`${API}/personal/webhook`, {
        method: "POST",
        headers: { "X-Token": await decrypt(env, row.token_enc), "Content-Type": "application/json" },
        body: JSON.stringify({ webHookUrl: "" }),
      });
    } catch {}
    await env.DB.prepare("DELETE FROM mono_connections WHERE user_id = ?").bind(userId).run();
  }
  return json({ connected: false });
}

// ---------- webhook ----------

const kyivDate = (unix: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv", year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(unix * 1000),
  );

/** Пропозиція категорії: правило мерчанта → MCC. */
export async function suggest(db: D1Database, merchant: string, mcc: number | null) {
  const key = normalizeMerchant(merchant);
  if (key) {
    const rule = await db.prepare("SELECT category_id FROM merchant_rules WHERE merchant = ?").bind(key).first<{ category_id: number }>();
    if (rule) return { categoryId: rule.category_id, tag: null as string | null };
  }
  const byMcc = categoryByMcc(mcc);
  if (!byMcc) return { categoryId: null, tag: null };
  const cat = await db.prepare("SELECT id FROM categories WHERE name = ?").bind(byMcc.category).first<{ id: number }>();
  return { categoryId: cat?.id ?? null, tag: byMcc.tag ?? null };
}

export async function monoHook(req: Request, env: MonoEnv, secret: string, onNew: (userId: string) => void) {
  const conn = await env.DB.prepare("SELECT user_id, selected_json FROM mono_connections WHERE hook_secret = ?")
    .bind(secret)
    .first<{ user_id: string; selected_json: string }>();
  // GET — перевірка адреси банком: потрібна відповідь 200
  if (req.method === "GET") return new Response("ok", { status: conn ? 200 : 404 });
  if (!conn) return new Response("not found", { status: 404 });

  const body = (await req.json().catch(() => null)) as { type?: string; data?: { account: string; statementItem: StatementItem } } | null;
  if (body?.type !== "StatementItem" || !body.data?.statementItem) return new Response("ok");
  const { account, statementItem: it } = body.data;
  await env.DB.prepare("UPDATE mono_connections SET last_event_at = datetime('now') WHERE user_id = ?").bind(conn.user_id).run();

  const selected: string[] = JSON.parse(conn.selected_json);
  if (!selected.includes(account) || it.amount >= 0) return new Response("ok"); // лише списання з обраних карток

  const amount = Math.max(1, Math.round(Math.abs(it.amount) / 100));
  const { categoryId, tag } = TRANSFER_MCC.has(it.mcc) ? { categoryId: null, tag: null } : await suggest(env.DB, it.description, it.mcc);
  const id = crypto.randomUUID();
  // повтори webhook відсікає UNIQUE(external_id)
  const res = await env.DB.prepare(
    `INSERT OR IGNORE INTO expenses (id, user_id, date, amount, category_id, comment, source, status, external_id,
       merchant, mcc, mono_account, operation_amount, currency_code, cashback)
     VALUES (?, ?, ?, ?, ?, '', 'mono', 'pending', ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id, conn.user_id, kyivDate(it.time), amount, categoryId, `mono:${it.id}`,
      it.description.slice(0, 120), it.mcc, account,
      Math.round(Math.abs(it.operationAmount) / 100), it.currencyCode,
      it.cashbackAmount ? Math.round(it.cashbackAmount / 100) : null,
    )
    .run();
  if (res.meta.changes && tag) {
    await env.DB.prepare("INSERT OR IGNORE INTO expense_tags (expense_id, tag) VALUES (?, ?)").bind(id, tag).run();
  }
  if (res.meta.changes) onNew(conn.user_id);
  return new Response("ok");
}

/** Запамʼятати вибір користувача: «цей мерчант → ця категорія». */
export async function learnRule(db: D1Database, merchant: string | null, categoryId: number | null) {
  const key = merchant ? normalizeMerchant(merchant) : "";
  if (!key || !categoryId) return;
  await db
    .prepare(
      `INSERT INTO merchant_rules (merchant, category_id) VALUES (?, ?)
       ON CONFLICT(merchant) DO UPDATE SET hits = CASE WHEN category_id = excluded.category_id THEN hits + 1 ELSE 1 END,
         category_id = excluded.category_id, updated_at = datetime('now')`,
    )
    .bind(key, categoryId)
    .run();
}
