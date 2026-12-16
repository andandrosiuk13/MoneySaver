# MoneySaver

Персональний застосунок обліку витрат для iPhone (PWA): ручне внесення, категорії й хештеги,
спільні витрати пари, далі — автоімпорт з Monobank, бюджет і аналітика.

## Стан

| Етап | Що | Статус |
|---|---|---|
| 1 | Каркас, вхід для двох, категорії, ручне внесення, реєстр | ✅ працює локально |
| 2 | Monobank: webhook, «Вхідні», підказки категорій, push | — |
| 3 | Огляд (пончик) і Бюджет (ліміти) | склад аналітики погоджується окремо |
| 4 | Імпорт історії 2024–2026 | — |

## Як влаштовано

| Шлях | Що це |
|---|---|
| `src/` | інтерфейс (React + Vite), встановлюється на iPhone як PWA |
| `worker/` | API на Cloudflare Workers (`/api/*`), він же віддає статику з `dist/` |
| `migrations/` | схема бази D1 (SQLite). `0002_categories.sql` генерується з `data/categories.seed.json` |
| `shared/types.ts` | типи, спільні для інтерфейсу і сервера |
| `data/categories.seed.json` | довідник категорій (погоджений 2026-12-16) з іконками Lucide |
| `docs/export-format.md` | формат xlsx, який розуміє BI-звіт `..\БуджетПроєкт` |

Суми зберігаються в **цілих гривнях**. Видалення мʼяке: запис лишається в базі, його можна відновити.
«Компенсовано» — окремий прапорець, а не тег; такі витрати не входять у суму, як і в BI.

## Локальний запуск

```powershell
npm install
npm run db:migrate:local                              # схема + категорії в локальну D1
npm run user:add -- andrii "Андрій" <пароль>          # користувачі (пароль від 8 символів)
npm run user:add -- zhenia "Женя" <пароль>
npm run dev:api                                       # Worker + D1 на :8787 (окреме вікно)
npm run dev                                           # інтерфейс на :5173
```

Змінив `data/categories.seed.json` → `npm run db:seed-sql` (для нової бази).

## Деплой (Cloudflare, безкоштовний план)

```powershell
npx wrangler login
npx wrangler d1 create moneysaver        # скопіювати database_id у wrangler.jsonc
npm run db:migrate:remote
npm run user:add -- andrii "Андрій" <пароль> --remote
npm run deploy
```

Після деплою відкрити адресу `*.workers.dev` у Safari на iPhone → «Поділитися» → «На екран Додому».
