// Додає або оновлює користувача в D1.
// Запуск: npm run user:add -- <логін> <імʼя> <пароль> [--remote]
// Пароль хешується тут (PBKDF2-SHA256), у базу потрапляє лише сіль і хеш.
import { pbkdf2Sync, randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const remote = args.includes("--remote");
const [login, name, password] = args.filter((a) => a !== "--remote");
if (!login || !name || !password) {
  console.error("Використання: npm run user:add -- <логін> <імʼя> <пароль> [--remote]");
  process.exit(1);
}
if (password.length < 8) {
  console.error("Пароль має бути щонайменше 8 символів.");
  process.exit(1);
}

const ITERATIONS = 100_000; // максимум, який підтримує WebCrypto у Workers
const salt = randomBytes(16).toString("hex");
const hash = pbkdf2Sync(password, Buffer.from(salt, "hex"), ITERATIONS, 32, "sha256").toString("hex");
const q = (s) => `'${String(s).replaceAll("'", "''")}'`;

const sql = `INSERT INTO users (id, login, name, pass_salt, pass_hash) VALUES (${q(randomUUID())}, ${q(login)}, ${q(name)}, ${q(salt)}, ${q(hash)})
ON CONFLICT(login) DO UPDATE SET name = excluded.name, pass_salt = excluded.pass_salt, pass_hash = excluded.pass_hash;`;

// SQL пишемо у тимчасовий файл, щоб пароль/хеш не потрапляв в історію командного рядка
const file = join(mkdtempSync(join(tmpdir(), "ms-")), "user.sql");
writeFileSync(file, sql);
execFileSync("npx", ["wrangler", "d1", "execute", "moneysaver", remote ? "--remote" : "--local", "--file", file], {
  stdio: "inherit",
  shell: true,
});
console.log(`Користувача ${login} збережено (${remote ? "продакшн" : "локальна база"}).`);
