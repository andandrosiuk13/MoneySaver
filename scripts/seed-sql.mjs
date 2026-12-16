// Генерує migrations/0002_categories.sql з data/categories.seed.json.
// Запуск: npm run db:seed-sql
import { readFileSync, writeFileSync } from "node:fs";

const seed = JSON.parse(readFileSync(new URL("../data/categories.seed.json", import.meta.url), "utf8"));
const q = (s) => `'${String(s).replaceAll("'", "''")}'`;

const lines = ["-- Згенеровано scripts/seed-sql.mjs з data/categories.seed.json. Не правити руками.", ""];
seed.groups.forEach((g, i) => {
  lines.push(`INSERT INTO category_groups (id, name, color, sort) VALUES (${i + 1}, ${q(g.name)}, ${q(g.color)}, ${i});`);
});
lines.push("");
const groupId = Object.fromEntries(seed.groups.map((g, i) => [g.name, i + 1]));
seed.categories.forEach((c, i) => {
  if (!groupId[c.group]) throw new Error(`Невідома група ${c.group} у категорії ${c.name}`);
  lines.push(
    `INSERT INTO categories (id, name, group_id, type, icon, sort) VALUES (${i + 1}, ${q(c.name)}, ${groupId[c.group]}, ${q(c.type)}, ${q(c.icon)}, ${i});`,
  );
});
writeFileSync(new URL("../migrations/0002_categories.sql", import.meta.url), lines.join("\n") + "\n");
console.log(`Груп: ${seed.groups.length}, категорій: ${seed.categories.length}`);
