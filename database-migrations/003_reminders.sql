CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  title TEXT NOT NULL,
  reminder_date TEXT NOT NULL,
  notified_before INTEGER NOT NULL DEFAULT 0,
  notified_on_day INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_reminders_telegram_date
ON reminders (telegram_id, reminder_date);
