// Агрегати для вкладки «Аналітика»: усі місяці одразу, щоб перемикання місяця на телефоні було миттєвим.
import type { AnalyticsData, Who } from "../shared/types";

// ті самі правила, що у звіті BI: компенсовані не є витратами
const WHERE = "e.deleted_at IS NULL AND e.status = 'confirmed' AND e.compensated = 0";

export async function getAnalytics(db: D1Database, who: Who, myId: string): Promise<Response> {
  const person = who === "me" ? " AND e.user_id = ?" : who === "partner" ? " AND e.user_id <> ?" : "";
  const bind = (sql: string) => (person ? db.prepare(sql).bind(myId) : db.prepare(sql));
  const [sums, days, limits] = await db.batch([
    bind(
      `SELECT substr(e.date, 1, 7) AS m, COALESCE(e.category_id, -1) AS c, SUM(e.amount) AS a
       FROM expenses e WHERE ${WHERE}${person} GROUP BY m, c`,
    ),
    bind(
      `SELECT substr(e.date, 1, 7) AS m, COUNT(DISTINCT e.date) AS n
       FROM expenses e LEFT JOIN categories c ON c.id = e.category_id
       WHERE ${WHERE} AND COALESCE(c.type, 'expense') = 'expense'${person} GROUP BY m`,
    ),
    db.prepare("SELECT month AS m, category_id AS c, amount AS a FROM budgets"),
  ]);
  type Row = { m: string; c: number; a: number };
  const nest = (rows: Row[]) => {
    const out: Record<string, Record<number, number>> = {};
    for (const r of rows) (out[r.m] ??= {})[r.c] = r.a;
    return out;
  };
  const body: AnalyticsData = {
    months: nest(sums.results as Row[]),
    spendDays: Object.fromEntries((days.results as { m: string; n: number }[]).map((r) => [r.m, r.n])),
    limits: nest(limits.results as Row[]),
  };
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json; charset=utf-8" } });
}
