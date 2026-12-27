/**
 * Persistence helpers for Telegram conversation state.
 * Keep SQL and parameter order aligned with the legacy Worker.
 */
export async function saveUserState(db, telegramId, step, data) {
  await db.prepare(
    "INSERT INTO user_states (telegram_id, step, data) VALUES (?, ?, ?) ON CONFLICT(telegram_id) DO UPDATE SET step = excluded.step, data = excluded.data"
  ).bind(telegramId, step, JSON.stringify(data)).run();
}
