CREATE TABLE IF NOT EXISTS voice_transcript_reviews (
  telegram_id TEXT PRIMARY KEY,
  transcript TEXT NOT NULL,
  awaiting_correction INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
