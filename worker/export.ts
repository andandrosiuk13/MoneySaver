// Експорт місяця у xlsx того самого формату, що й історичні файли (див. docs/export-format.md).
// Файл кладеться в Буджет\Витрати\YYYY-MM.xlsx, і BI-звіт читає його без змін.
import seed from "../data/categories.seed.json";
import { buildXlsx } from "./xlsx";

const MONTHS_GEN = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];

// логін → назва рахунку в історичних файлах (Головний / Дженя)
const ACCOUNT_BY_LOGIN = Object.fromEntries(Object.entries(seed.accounts as Record<string, string>).map(([acc, login]) => [login, acc]));

const HEADER = [
  "Дата і час", "Категорія", "Рахунок", "Сума у валюті рахунку", "Валюта рахунку",
  "Сума операції у валюті операції", "Валюта операції", "Теги", "Коментувати",
];

export async function exportMonth(db: D1Database, month: string): Promise<Response> {
  if (!/^\d{4}-\d{2}$/.test(month)) return new Response("Некоректний місяць", { status: 400 });
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();

  const { results } = await db
    .prepare(
      `SELECT e.id, e.date, e.amount, e.comment, e.compensated, c.name AS category, u.login, u.name AS user_name,
              (SELECT group_concat(tag, ', ') FROM expense_tags t WHERE t.expense_id = e.id) AS tags
       FROM expenses e JOIN users u ON u.id = e.user_id LEFT JOIN categories c ON c.id = e.category_id
       WHERE e.deleted_at IS NULL AND e.status = 'confirmed' AND substr(e.date, 1, 7) = ?
       ORDER BY e.date DESC, e.created_at DESC`,
    )
    .bind(month)
    .all<any>();

  const title = (kind: string) => `список ${kind} за період 1 ${MONTHS_GEN[m - 1]} ${y} р. - ${last} ${MONTHS_GEN[m - 1]} ${y} р.`;
  const rows = results.map((r) => {
    const tags = r.tags ? String(r.tags).split(", ") : [];
    if (r.compensated) tags.push("Компенсовано");
    return [
      { date: r.date }, r.category ?? "Інше", ACCOUNT_BY_LOGIN[r.login] ?? r.user_name, r.amount, "UAH",
      null, null, tags.join(", "), r.comment,
    ];
  });

  const file = buildXlsx([
    { name: "Витрати", rows: [[title("витрати")], HEADER, ...rows] },
    { name: "Дохід", rows: [[title("дохід")], HEADER] },
    {
      name: "Перекази",
      rows: [[title("перекази")], ["Дата і час", "Вихідні", "Вхідні", "Сума у вихідній валюті", "Вихідна валюта", "Сума у валюті надходження", "Вхідна валюта", "Коментувати"]],
    },
  ]);
  return new Response(file, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${month}.xlsx"`,
    },
  });
}
