CREATE TABLE IF NOT EXISTS voice_processing_locks (
  telegram_id TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_voice_processing_locks_expires_at
ON voice_processing_locks (expires_at);
