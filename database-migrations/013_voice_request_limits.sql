-- One rolling-window counter per user for voice transcription requests.
-- No audio, transcript, or command content is stored.
CREATE TABLE IF NOT EXISTS voice_request_limits (
  telegram_id TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0 CHECK (request_count >= 0)
);
