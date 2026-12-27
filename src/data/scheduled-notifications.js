/**
 * Scheduled notification queries and sent-flag updates.
 * Every selection joins the record to its owner-matched vehicle.
 */

export async function listDocumentsExpiringInFourteenDays(db, date) {
  const result = await db.prepare(
    "SELECT d.id, d.telegram_id, d.vehicle_id, d.document_type, d.expiry_date, COALESCE(p.language, 'ru') AS language FROM documents d JOIN vehicles v ON v.id = d.vehicle_id AND v.telegram_id = d.telegram_id LEFT JOIN user_preferences p ON p.telegram_id = d.telegram_id WHERE d.expiry_date = ? AND d.notified_14_days = 0"
  ).bind(date).all();
  return result.results || [];
}

export async function listDocumentsExpiringInThreeDays(db, date) {
  const result = await db.prepare(
    "SELECT d.id, d.telegram_id, d.vehicle_id, d.document_type, d.expiry_date, COALESCE(p.language, 'ru') AS language FROM documents d JOIN vehicles v ON v.id = d.vehicle_id AND v.telegram_id = d.telegram_id LEFT JOIN user_preferences p ON p.telegram_id = d.telegram_id WHERE d.expiry_date = ? AND d.notified_before = 0"
  ).bind(date).all();
  return result.results || [];
}

export async function listDocumentsExpiringToday(db, date) {
  const result = await db.prepare(
    "SELECT d.id, d.telegram_id, d.vehicle_id, d.document_type, d.expiry_date, COALESCE(p.language, 'ru') AS language FROM documents d JOIN vehicles v ON v.id = d.vehicle_id AND v.telegram_id = d.telegram_id LEFT JOIN user_preferences p ON p.telegram_id = d.telegram_id WHERE d.expiry_date = ? AND d.notified_on_day = 0"
  ).bind(date).all();
  return result.results || [];
}

export async function listRemindersInThreeDays(db, date) {
  const result = await db.prepare(
    "SELECT r.id, r.telegram_id, r.vehicle_id, r.title, r.reminder_date, COALESCE(p.language, 'ru') AS language FROM reminders r JOIN vehicles v ON v.id = r.vehicle_id AND v.telegram_id = r.telegram_id LEFT JOIN user_preferences p ON p.telegram_id = r.telegram_id WHERE r.reminder_date = ? AND r.notified_before = 0"
  ).bind(date).all();
  return result.results || [];
}

export async function listRemindersToday(db, date) {
  const result = await db.prepare(
    "SELECT r.id, r.telegram_id, r.vehicle_id, r.title, r.reminder_date, COALESCE(p.language, 'ru') AS language FROM reminders r JOIN vehicles v ON v.id = r.vehicle_id AND v.telegram_id = r.telegram_id LEFT JOIN user_preferences p ON p.telegram_id = r.telegram_id WHERE r.reminder_date = ? AND r.notified_on_day = 0"
  ).bind(date).all();
  return result.results || [];
}

const REMINDER_FLAGS = new Set(["notified_before", "notified_on_day"]);
const DOCUMENT_FLAGS = new Set(["notified_14_days", "notified_before", "notified_on_day"]);

export async function markReminderNotificationSent(db, item, flagColumn) {
  if (!REMINDER_FLAGS.has(flagColumn)) throw new RangeError("Unsupported reminder notification flag");
  return db.prepare(
    "UPDATE reminders SET " + flagColumn + " = 1 WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
  ).bind(item.id, item.telegram_id, item.vehicle_id).run();
}

export async function markDocumentNotificationSent(db, item, flagColumn) {
  if (!DOCUMENT_FLAGS.has(flagColumn)) throw new RangeError("Unsupported document notification flag");
  return db.prepare(
    "UPDATE documents SET " + flagColumn + " = 1 WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
  ).bind(item.id, item.telegram_id, item.vehicle_id).run();
}
