// Чеки з чату «MHP Assistant» (Telegram): скрипт на компʼютері Андрія пересилає текст повідомлень сюди.
// Правила (Андрій, 2026-12-21): сума з рядка «Сума:», округлена математично;
// у переліку є «кава» → Кава; інакше після 15:00 → Продукти; інакше → МХП.

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

export interface Receipt {
  check: string;
  date: string; // YYYY-MM-DD
  hour: number;
  amount: number;
  items: string[];
  category: "Кава" | "Продукти" | "МХП";
}

export function parseReceipt(text: string): Receipt | null {
  const t = text.replace(/&amp;/g, "&").replace(/\r/g, "");
  if (!/Електронний чек/i.test(t)) return null;
  const when = t.match(/(\d{2})\.(\d{2})\.(\d{4})\s+(\d{1,2}):(\d{2})/);
  const sum = t.match(/Сума:\s*([\d\s ]+(?:[.,]\d+)?)/);
  if (!when || !sum) return null;
  const value = Number(sum[1].replace(/[\s ]/g, "").replace(",", "."));
  if (!Number.isFinite(value) || value <= 0) return null;
  const items = [...t.matchAll(/^\s*\d+\.\s+(.+)$/gm)].map((m) => m[1].replace(/\s*\([\d\s.,]+\)\s*$/, "").trim());
  const hour = Number(when[4]);
  const category = /кава/i.test(items.join("\n")) ? "Кава" : hour >= 15 ? "Продукти" : "МХП";
  return {
    check: t.match(/чек\s*№\s*(\d+)/i)?.[1] ?? "",
    date: `${when[3]}-${when[2]}-${when[1]}`,
    hour,
    amount: Math.floor(value + 0.5), // математичне округлення: 452,5 → 453
    items,
    category,
  };
}

async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** POST /api/ingest/telegram, Authorization: Bearer <токен>; тіло {messages: [{id, text}]}. */
export async function ingestTelegram(req: Request, db: D1Database) {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (token.length < 32) return json({ error: "Потрібен токен" }, 401);
  const owner = await db.prepare("SELECT user_id FROM api_tokens WHERE token_hash = ?").bind(await sha256(token)).first<{ user_id: string }>();
  if (!owner) return json({ error: "Невідомий токен" }, 401);

  const body = (await req.json().catch(() => null)) as { messages?: { id: number; text: string }[] } | null;
  const messages = (body?.messages ?? []).slice(0, 500);
  const cats = await db.prepare("SELECT id, name FROM categories WHERE name IN ('Кава', 'Продукти', 'МХП')").all<{ id: number; name: string }>();
  const catId = new Map(cats.results.map((c) => [c.name, c.id]));

  let added = 0, skipped = 0;
  for (const m of messages) {
    const r = parseReceipt(String(m.text ?? ""));
    if (!r) {
      skipped++;
      continue;
    }
    const res = await db
      .prepare(
        `INSERT OR IGNORE INTO expenses (id, user_id, date, amount, category_id, comment, source, status, external_id, merchant)
         VALUES (?, ?, ?, ?, ?, ?, 'import', 'confirmed', ?, 'MHP Assistant')`,
      )
      .bind(
        crypto.randomUUID(), owner.user_id, r.date, r.amount, catId.get(r.category) ?? null,
        r.items.join("; ").slice(0, 300), r.check ? `tg:check:${r.check}` : `tg:msg:${m.id}`,
      )
      .run();
    added += res.meta.changes;
  }
  await db.prepare("UPDATE api_tokens SET last_used_at = datetime('now') WHERE token_hash = ?").bind(await sha256(token)).run();
  return json({ added, skipped, received: messages.length });
}
