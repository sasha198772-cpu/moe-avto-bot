CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  document_type TEXT NOT NULL,
  expiry_date TEXT,
  notes TEXT,
  notified_before INTEGER NOT NULL DEFAULT 0,
  notified_on_day INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_documents_telegram_expiry
ON documents (telegram_id, expiry_date);
