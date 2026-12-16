-- Місячні ліміти по категоріях (спільні для пари).
CREATE TABLE budgets (
  month        TEXT NOT NULL,                 -- YYYY-MM
  category_id  INTEGER NOT NULL REFERENCES categories(id),
  amount       INTEGER NOT NULL CHECK (amount > 0),
  PRIMARY KEY (month, category_id)
);
