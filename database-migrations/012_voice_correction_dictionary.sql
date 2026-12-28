CREATE TABLE IF NOT EXISTS voice_correction_dictionary (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  from_word TEXT NOT NULL,
  to_word TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (telegram_id, from_word)
);

CREATE INDEX IF NOT EXISTS idx_voice_correction_dictionary_user
ON voice_correction_dictionary (telegram_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_voice_correction_dictionary_unique_word
ON voice_correction_dictionary (telegram_id, lower(from_word));
