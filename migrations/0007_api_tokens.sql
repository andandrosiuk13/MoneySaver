-- Токени для автоматичних джерел (скрипт Telegram на компʼютері). У базі лише SHA-256 від токена.
CREATE TABLE api_tokens (
  token_hash  TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id),
  label       TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  last_used_at TEXT
);
