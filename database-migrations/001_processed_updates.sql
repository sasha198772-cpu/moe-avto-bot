CREATE TABLE IF NOT EXISTS processed_updates (
  update_id INTEGER PRIMARY KEY,
  processed_at TEXT DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE maintenance ADD COLUMN telegram_update_id INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS idx_maintenance_telegram_update_id
ON maintenance (telegram_update_id);
