-- Minimal idempotency receipts for accepted voice inputs and confirmed writes.
-- No audio or transcript is stored here.
CREATE TABLE IF NOT EXISTS voice_operation_receipts (
  telegram_id TEXT NOT NULL,
  operation_key TEXT NOT NULL,
  operation_type TEXT NOT NULL CHECK (operation_type IN ('input', 'expense', 'mileage')),
  vehicle_id INTEGER,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (telegram_id, operation_key)
);

CREATE INDEX IF NOT EXISTS idx_voice_operation_receipts_created_at
ON voice_operation_receipts (created_at);
