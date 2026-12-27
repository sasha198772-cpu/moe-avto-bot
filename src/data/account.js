/**
 * Account deletion batch. The retained historical/support/pinned tables are
 * deliberately omitted to preserve the existing retention behavior.
 */
export async function deleteAccountData(db, telegramId, chatId, updateId) {
  return db.batch([
    db.prepare("DELETE FROM expenses WHERE telegram_id = ?").bind(telegramId),
    db.prepare("DELETE FROM maintenance WHERE telegram_id = ?").bind(telegramId),
    db.prepare("DELETE FROM documents WHERE telegram_id = ?").bind(telegramId),
    db.prepare("DELETE FROM reminders WHERE telegram_id = ?").bind(telegramId),
    db.prepare("DELETE FROM vehicle_photos WHERE telegram_id = ?").bind(telegramId),
    db.prepare("DELETE FROM user_active_vehicle WHERE telegram_id = ?").bind(telegramId),
    db.prepare("DELETE FROM vehicles WHERE telegram_id = ?").bind(telegramId),
    db.prepare("DELETE FROM vehicles_old WHERE telegram_id = ?").bind(telegramId),
    db.prepare("DELETE FROM user_preferences WHERE telegram_id = ?").bind(telegramId),
    db.prepare("DELETE FROM user_states WHERE telegram_id = ?").bind(telegramId),
    db.prepare("DELETE FROM processed_updates WHERE chat_id = ? AND update_id < ?").bind(String(chatId), updateId)
  ]);
}
