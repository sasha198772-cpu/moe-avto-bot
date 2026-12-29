/**
 * Persistence helpers for Telegram conversation state.
 * Keep SQL and parameter order aligned with the legacy Worker.
 */

export async function getUserState(db, telegramId) {
  return db.prepare(
    "SELECT step, data FROM user_states WHERE telegram_id = ?"
  ).bind(telegramId).first();
}

export async function saveUserState(db, telegramId, step, data) {
  await db.prepare(
    "INSERT INTO user_states (telegram_id, step, data) VALUES (?, ?, ?) ON CONFLICT(telegram_id) DO UPDATE SET step = excluded.step, data = excluded.data"
  ).bind(telegramId, step, JSON.stringify(data)).run();
}

export async function clearUserState(db, telegramId) {
  await db.prepare(
    "DELETE FROM user_states WHERE telegram_id = ?"
  ).bind(telegramId).run();
}


export async function getActiveVehicleOrSupportWorkflowState(db, telegramId) {
  return db.prepare(
    "SELECT step FROM user_states WHERE telegram_id = ? AND step IN ('brand', 'model', 'year', 'engine', 'engine_volume', 'mileage', 'vin', 'support_user_new', 'support_user_select', 'support_user_reply', 'support_admin_select', 'support_admin_reply')"
  ).bind(telegramId).first();
}
