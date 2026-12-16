-- Початкова схема. Суми — цілі гривні (рішення Андрія 2026-12-16).

CREATE TABLE users (
  id          TEXT PRIMARY KEY,
  login       TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  pass_salt   TEXT NOT NULL,
  pass_hash   TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id),
  expires_at  TEXT NOT NULL
);

CREATE TABLE category_groups (
  id     INTEGER PRIMARY KEY,
  name   TEXT NOT NULL UNIQUE,
  color  TEXT NOT NULL,
  sort   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE categories (
  id        INTEGER PRIMARY KEY,
  name      TEXT NOT NULL UNIQUE,
  group_id  INTEGER NOT NULL REFERENCES category_groups(id),
  type      TEXT NOT NULL DEFAULT 'expense' CHECK (type IN ('expense', 'saving')),
  icon      TEXT NOT NULL DEFAULT 'circle',
  sort      INTEGER NOT NULL DEFAULT 0,
  archived  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE expenses (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id),
  date         TEXT NOT NULL,                 -- YYYY-MM-DD
  amount       INTEGER NOT NULL CHECK (amount > 0),
  category_id  INTEGER REFERENCES categories(id),
  comment      TEXT NOT NULL DEFAULT '',
  compensated  INTEGER NOT NULL DEFAULT 0,
  source       TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'mono', 'import')),
  status       TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'pending', 'rejected')),
  external_id  TEXT UNIQUE,                   -- id операції Моно, для відсікання дублів
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at   TEXT
);
CREATE INDEX expenses_date ON expenses(date);
CREATE INDEX expenses_user_date ON expenses(user_id, date);

CREATE TABLE expense_tags (
  expense_id  TEXT NOT NULL REFERENCES expenses(id),
  tag         TEXT NOT NULL,
  PRIMARY KEY (expense_id, tag)
);
CREATE INDEX expense_tags_tag ON expense_tags(tag);
