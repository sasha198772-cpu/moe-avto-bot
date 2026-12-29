-- Voice assistant storage. This migration is intentionally idempotent.
-- These tables were created manually in production after verifying the same DDL
-- against the tested D1 schema. Reapplying this file must not alter existing rows.

CREATE TABLE IF NOT EXISTS voice_correction_dictionary (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  from_word TEXT NOT NULL,
  to_word TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (telegram_id, from_word)
);

CREATE TABLE IF NOT EXISTS voice_operation_receipts (
  telegram_id TEXT NOT NULL,
  operation_key TEXT NOT NULL,
  operation_type TEXT NOT NULL CHECK (operation_type IN ('input', 'expense', 'mileage')),
  vehicle_id INTEGER,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (telegram_id, operation_key)
);

CREATE TABLE IF NOT EXISTS voice_processing_locks (
  telegram_id TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS voice_request_limits (
  telegram_id TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0 CHECK (request_count >= 0)
);

CREATE TABLE IF NOT EXISTS voice_transcript_reviews (
  telegram_id TEXT PRIMARY KEY,
  transcript TEXT NOT NULL,
  awaiting_correction INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  voice_file_unique_id TEXT
);
