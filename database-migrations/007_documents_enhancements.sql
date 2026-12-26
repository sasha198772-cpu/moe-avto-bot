-- Document reminders and version history.
-- Safe for existing rows: no existing document data is removed or rewritten.

ALTER TABLE documents
ADD COLUMN notified_14_days INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS document_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER NOT NULL,
  telegram_id TEXT NOT NULL,
  vehicle_id INTEGER,
  document_type TEXT NOT NULL,
  expiry_date TEXT,
  notes TEXT,
  action TEXT NOT NULL DEFAULT 'updated',
  changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_document_history_owner_vehicle
ON document_history (telegram_id, vehicle_id, document_id, changed_at);
