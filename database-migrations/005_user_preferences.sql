-- User language preferences (independent of vehicles).
-- Safe to apply more than once.
CREATE TABLE IF NOT EXISTS user_preferences (
  telegram_id TEXT PRIMARY KEY,
  language TEXT NOT NULL DEFAULT 'ru'
    CHECK (language IN ('kk', 'ru', 'en')),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
