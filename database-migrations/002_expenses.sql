CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  category TEXT NOT NULL,
  expense_date TEXT NOT NULL,
  amount REAL NOT NULL CHECK (amount > 0),
  notes TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_expenses_telegram_id
ON expenses (telegram_id, id DESC);
