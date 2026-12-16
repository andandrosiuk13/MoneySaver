// Бюджет: місячні ліміти по категоріях, факт і середнє трьох попередніх повних місяців.
import type { BudgetMonth } from "../shared/types";

const MONTH_RE = /^\d{4}-\d{2}$/;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

export function shiftMonth(ym: string, delta: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// «Витрата» як у BI: не видалена, не відхилена, не компенсована
const SPENT_WHERE = "e.deleted_at IS NULL AND e.status = 'confirmed' AND e.compensated = 0";

export async function getBudget(db: D1Database, month: string) {
  if (!MONTH_RE.test(month)) return json({ error: "Некоректний місяць" }, 400);
  const from3 = shiftMonth(month, -3);
  const [limits, spent, avg] = await db.batch([
    db.prepare("SELECT category_id, amount FROM budgets WHERE month = ?").bind(month),
    db.prepare(
      `SELECT e.category_id, SUM(e.amount) AS amount FROM expenses e
       WHERE ${SPENT_WHERE} AND substr(e.date, 1, 7) = ? GROUP BY e.category_id`,
    ).bind(month),
    // Сер. 3М: рівно три попередні місяці, без обраного; ділимо на 3, як у BI
    db.prepare(
      `SELECT e.category_id, CAST(ROUND(SUM(e.amount) / 3.0) AS INTEGER) AS amount FROM expenses e
       WHERE ${SPENT_WHERE} AND substr(e.date, 1, 7) >= ? AND substr(e.date, 1, 7) < ? GROUP BY e.category_id`,
    ).bind(from3, month),
  ]);
  const map = (r: D1Result) =>
    Object.fromEntries((r.results as { category_id: number | null; amount: number }[]).map((x) => [x.category_id ?? -1, x.amount]));
  const body: BudgetMonth = { month, limits: map(limits), spent: map(spent), avg3: map(avg) };
  return json(body);
}

export async function setLimit(db: D1Database, month: string, categoryId: number, req: Request) {
  if (!MONTH_RE.test(month)) return json({ error: "Некоректний місяць" }, 400);
  const body = (await req.json().catch(() => null)) as { amount?: unknown } | null;
  const amount = Math.round(Number(body?.amount ?? 0));
  if (!Number.isFinite(amount) || amount < 0) return json({ error: "Некоректна сума" }, 400);
  if (amount === 0) {
    await db.prepare("DELETE FROM budgets WHERE month = ? AND category_id = ?").bind(month, categoryId).run();
  } else {
    const cat = await db.prepare("SELECT id FROM categories WHERE id = ?").bind(categoryId).first();
    if (!cat) return json({ error: "Категорію не знайдено" }, 404);
    await db
      .prepare(
        "INSERT INTO budgets (month, category_id, amount) VALUES (?, ?, ?) ON CONFLICT(month, category_id) DO UPDATE SET amount = excluded.amount",
      )
      .bind(month, categoryId, amount)
      .run();
  }
  return json({ ok: true });
}

/** Заповнити ліміти місяця: з останнього місяця, де вони були, або за середнім трьох місяців. */
export async function fillBudget(db: D1Database, month: string, req: Request) {
  if (!MONTH_RE.test(month)) return json({ error: "Некоректний місяць" }, 400);
  const body = (await req.json().catch(() => null)) as { from?: string } | null;
  if (body?.from === "previous") {
    const prev = await db
      .prepare("SELECT MAX(month) AS m FROM budgets WHERE month < ?")
      .bind(month)
      .first<{ m: string | null }>();
    if (!prev?.m) return json({ error: "Немає попереднього місяця з лімітами" }, 404);
    await db
      .prepare(
        "INSERT OR IGNORE INTO budgets (month, category_id, amount) SELECT ?, category_id, amount FROM budgets WHERE month = ?",
      )
      .bind(month, prev.m)
      .run();
    return json({ ok: true, from: prev.m });
  }
  // за середнім: тільки категорії типу «витрата», округлення до сотні вгору
  await db
    .prepare(
      `INSERT OR IGNORE INTO budgets (month, category_id, amount)
       SELECT ?, e.category_id, CAST(((SUM(e.amount) / 3.0 + 99) / 100) AS INTEGER) * 100 FROM expenses e
       JOIN categories c ON c.id = e.category_id AND c.type = 'expense'
       WHERE ${SPENT_WHERE} AND substr(e.date, 1, 7) >= ? AND substr(e.date, 1, 7) < ?
       GROUP BY e.category_id HAVING SUM(e.amount) / 3.0 >= 1`,
    )
    .bind(month, shiftMonth(month, -3), month)
    .run();
  return json({ ok: true, from: "avg3" });
}
