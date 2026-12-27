/**
 * Per-account language preference persistence.
 */

export async function getUserLanguage(db, telegramId) {
  const row = await db.prepare(
    "SELECT language FROM user_preferences WHERE telegram_id = ?"
  ).bind(telegramId).first();
  return row ? row.language : null;
}

export async function setUserLanguage(db, telegramId, language) {
  return db.prepare(
    "INSERT INTO user_preferences (telegram_id, language, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(telegram_id) DO UPDATE SET language = excluded.language, updated_at = CURRENT_TIMESTAMP"
  ).bind(telegramId, language).run();
}
