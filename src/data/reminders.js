/**
 * Reminder persistence scoped to the owning account and selected vehicle.
 */

export async function listUpcomingReminders(db, telegramId, vehicleId) {
  const result = await db.prepare(
    "SELECT title, reminder_date FROM reminders WHERE telegram_id = ? AND vehicle_id = ? AND reminder_date >= date('now', '+5 hours') ORDER BY reminder_date ASC LIMIT 30"
  ).bind(telegramId, vehicleId).all();
  return result.results || [];
}

export async function createReminder(db, telegramId, vehicleId, title, reminderDate, updateId) {
  return db.prepare(
    "INSERT OR IGNORE INTO reminders (telegram_id, vehicle_id, title, reminder_date, telegram_update_id) VALUES (?, ?, ?, ?, ?)"
  ).bind(telegramId, vehicleId, title, reminderDate, updateId).run();
}
