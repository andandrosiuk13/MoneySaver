-- Monobank: підключення (токен зашифрований), правила «мерчант → категорія», деталі операцій.
CREATE TABLE mono_connections (
  user_id         TEXT PRIMARY KEY REFERENCES users(id),
  token_enc       TEXT NOT NULL,             -- AES-GCM, ключ у секреті Worker TOKEN_KEY
  hook_secret     TEXT NOT NULL UNIQUE,      -- частина адреси webhook
  client_name     TEXT NOT NULL DEFAULT '',
  accounts_json   TEXT NOT NULL DEFAULT '[]',-- рахунки з client-info
  selected_json   TEXT NOT NULL DEFAULT '[]',-- обрані рахунки
  webhook_set_at  TEXT,
  last_event_at   TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE merchant_rules (
  merchant     TEXT PRIMARY KEY,             -- нормалізований опис операції
  category_id  INTEGER NOT NULL REFERENCES categories(id),
  hits         INTEGER NOT NULL DEFAULT 1,
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

ALTER TABLE expenses ADD COLUMN merchant TEXT;
ALTER TABLE expenses ADD COLUMN mcc INTEGER;
ALTER TABLE expenses ADD COLUMN mono_account TEXT;
ALTER TABLE expenses ADD COLUMN operation_amount INTEGER;  -- у валюті операції, цілі одиниці
ALTER TABLE expenses ADD COLUMN currency_code INTEGER;     -- ISO 4217 числовий
ALTER TABLE expenses ADD COLUMN cashback INTEGER;          -- гривні
CREATE INDEX expenses_status ON expenses(status, user_id);
