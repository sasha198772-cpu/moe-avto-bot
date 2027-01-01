/**
 * Independent oil-change settings for engine and transmission.
 */
export async function listOilChangeSettingsForVehicle(db, vehicleId, telegramId) {
  const result = await db.prepare(
    "SELECT id, oil_type, last_change_date, last_change_mileage, interval_km, notes, notified FROM oil_change_settings WHERE vehicle_id = ? AND telegram_id = ? ORDER BY CASE oil_type WHEN 'engine' THEN 0 ELSE 1 END"
  ).bind(vehicleId, telegramId).all();
  return result.results || [];
}

export async function upsertOilChangeSettings(db, telegramId, vehicleId, values) {
  return db.prepare(
    "INSERT INTO oil_change_settings (telegram_id, vehicle_id, oil_type, last_change_date, last_change_mileage, interval_km, notes, notified) VALUES (?, ?, ?, ?, ?, ?, ?, 0) ON CONFLICT(telegram_id, vehicle_id, oil_type) DO UPDATE SET last_change_date = excluded.last_change_date, last_change_mileage = excluded.last_change_mileage, interval_km = excluded.interval_km, notes = excluded.notes, notified = 0, updated_at = CURRENT_TIMESTAMP"
  ).bind(
    telegramId,
    vehicleId,
    values.oilType,
    values.lastOilChangeDate,
    values.lastOilChangeMileage,
    values.intervalKm,
    String(values.notes ?? "").trim()
  ).run();
}

export async function deleteOilChangeSettings(db, telegramId, vehicleId, oilType) {
  return db.prepare(
    "DELETE FROM oil_change_settings WHERE telegram_id = ? AND vehicle_id = ? AND oil_type = ?"
  ).bind(telegramId, vehicleId, oilType).run();
}

export async function listOilChangesDueForNotification(db) {
  const result = await db.prepare(
    "SELECT o.id, o.telegram_id, o.vehicle_id, o.oil_type, o.last_change_mileage, o.interval_km, v.mileage AS current_mileage, v.brand, v.model, COALESCE(p.language, 'ru') AS language FROM oil_change_settings o JOIN vehicles v ON v.id = o.vehicle_id AND v.telegram_id = o.telegram_id LEFT JOIN user_preferences p ON p.telegram_id = o.telegram_id WHERE o.notified = 0 AND v.mileage >= o.last_change_mileage + o.interval_km - 500"
  ).bind().all();
  return result.results || [];
}

export async function markOilChangeSettingNotified(db, item) {
  return db.prepare(
    "UPDATE oil_change_settings SET notified = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
  ).bind(item.id, item.telegram_id, item.vehicle_id).run();
}
