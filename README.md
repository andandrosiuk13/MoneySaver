# MoneySaver

Персональний застосунок обліку витрат для iPhone (PWA): ручне внесення, категорії й хештеги,
спільні витрати пари, далі — автоімпорт з Monobank, бюджет і аналітика.

## Стан

| Що | Статус |
|---|---|
| Вхід для двох, категорії, ручне внесення, реєстр | ✅ |
| Огляд: пончик за період, фільтри категорій і хештегів | ✅ |
| Бюджет: ліміти, залишок, переліміт, заповнення за Сер. 3М | ✅ |
| Експорт місяця в xlsx для BI | ✅ |
| Імпорт історії 2024–2026 (`scripts/import_history.py`) | ✅ локально |
| Monobank: токен, картки, webhook, «Вхідні», навчання підказок | ✅ локально, webhook — після деплою |
| Push-сповіщення про нові списання | після деплою |
| Аналітика (одна вкладка з прокруткою) | погоджується з Андрієм |
| Деплой на Cloudflare | працює: https://moneysaver.letssavesomemoney.workers.dev |

## Як влаштовано

| Шлях | Що це |
|---|---|
| `src/` | інтерфейс (React + Vite), встановлюється на iPhone як PWA |
| `worker/` | API на Cloudflare Workers (`/api/*`), він же віддає статику з `dist/` |
| `migrations/` | схема бази D1 (SQLite). `0002_categories.sql` генерується з `data/categories.seed.json` |
| `shared/types.ts` | типи, спільні для інтерфейсу і сервера |
| `data/categories.seed.json` | довідник категорій (погоджений 2026-12-16) з іконками Lucide |
| `docs/export-format.md` | формат xlsx, який розуміє BI-звіт `..\БуджетПроєкт` |
| `worker/mono.ts`, `worker/mcc.ts` | Monobank: шифрування токена, webhook, підказка категорії (правило мерчанта → MCC) |
| `scripts/import_history.py` | імпорт історії з `..\Витрати\*.xlsx` (тільки ця папка: «Витрати сонечка» дублює рахунок «Дженя») |

Суми зберігаються в **цілих гривнях**. Видалення мʼяке: запис лишається в базі, його можна відновити.
«Компенсовано» — окремий прапорець, а не тег; такі витрати не входять у суму, як і в BI.

## Локальний запуск

```powershell
npm install
npm run db:migrate:local                              # схема + категорії в локальну D1
npm run user:add -- andrii "Андрій" <пароль>          # користувачі (пароль від 8 символів)
npm run user:add -- zhenia "Женя" <пароль>
python scripts/import_history.py                      # історія (повтор безпечний; є --dry-run, YYYY-MM)
# .dev.vars: TOKEN_KEY=<base64 32 байти> — ключ шифрування токенів Моно
npm run dev:api                                       # Worker + D1 на :8787 (окреме вікно)
npm run dev                                           # інтерфейс на :5173
```

Змінив `data/categories.seed.json` → `npm run db:seed-sql` (для нової бази).

## Деплой (Cloudflare, безкоштовний план)

```powershell
npx wrangler login
npx wrangler d1 create moneysaver        # скопіювати database_id у wrangler.jsonc
npx wrangler secret put TOKEN_KEY       # base64 від 32 випадкових байтів
npx wrangler secret put VAPID_JWK       # приватний ключ P-256 (JWK) для push-сповіщень
npm run db:migrate:remote
npm run user:add -- andrii "Андрій" --remote   # пароль спитає приховано; так само zhenia
npm run deploy
python scripts/import_history.py --remote
```

Після деплою відкрити адресу `*.workers.dev` у Safari на iPhone → «Поділитися» → «На екран Додому».
