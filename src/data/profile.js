/**
 * Read-only profile and pinned community statistics queries.
 */

export async function getUserProfileData(db, telegramId) {
  const [vehicleResult, expenseCount, maintenanceCount, documentCount] = await Promise.all([
    db.prepare("SELECT brand, model, year, engine, engine_volume, mileage FROM vehicles WHERE telegram_id = ? ORDER BY id").bind(telegramId).all(),
    db.prepare("SELECT COUNT(*) AS total FROM expenses WHERE telegram_id = ?").bind(telegramId).first(),
    db.prepare("SELECT COUNT(*) AS total FROM maintenance WHERE telegram_id = ?").bind(telegramId).first(),
    db.prepare("SELECT COUNT(*) AS total FROM documents WHERE telegram_id = ?").bind(telegramId).first()
  ]);

  return {
    vehicles: vehicleResult.results || [],
    expenseCount,
    maintenanceCount,
    documentCount
  };
}

export async function countVehicleOwners(db) {
  return db.prepare(
    "SELECT COUNT(DISTINCT telegram_id) AS total FROM vehicles WHERE telegram_id IS NOT NULL"
  ).first();
}

export async function getPinnedStatsMessage(db, telegramId) {
  return db.prepare(
    "SELECT message_id FROM pinned_stats_messages WHERE telegram_id = ?"
  ).bind(String(telegramId)).first();
}

export async function savePinnedStatsMessage(db, telegramId, chatId, messageId) {
  return db.prepare(
    "INSERT INTO pinned_stats_messages (telegram_id, chat_id, message_id, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(telegram_id) DO UPDATE SET chat_id = excluded.chat_id, message_id = excluded.message_id, updated_at = CURRENT_TIMESTAMP"
  ).bind(String(telegramId), String(chatId), messageId).run();
}
