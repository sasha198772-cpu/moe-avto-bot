/**
 * Maintenance records scoped to the owning account and selected vehicle.
 */

export async function getLatestMaintenanceForVehicle(db, telegramId, vehicleId) {
  return db.prepare(
    "SELECT service_name, service_date, mileage, cost FROM maintenance WHERE telegram_id = ? AND vehicle_id = ? ORDER BY id DESC LIMIT 1"
  ).bind(telegramId, vehicleId).first();
}

export async function listMaintenanceHistory(db, telegramId, vehicleId) {
  const result = await db.prepare(
    "SELECT service_name, service_date, mileage, cost, notes FROM maintenance WHERE telegram_id = ? AND vehicle_id = ? ORDER BY id DESC LIMIT 20"
  ).bind(telegramId, vehicleId).all();
  return result.results || [];
}

export async function getMaintenanceTotals(db, telegramId, vehicleId) {
  return db.prepare(
    "SELECT COUNT(*) AS record_count, COALESCE(SUM(cost), 0) AS total_cost, COUNT(cost) AS paid_count FROM maintenance WHERE telegram_id = ? AND vehicle_id = ?"
  ).bind(telegramId, vehicleId).first();
}

export async function createMaintenanceRecord(db, telegramId, vehicleId, record, updateId) {
  return db.prepare(
    "INSERT OR IGNORE INTO maintenance (telegram_id, vehicle_id, service_name, service_date, mileage, cost, notes, telegram_update_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(
    telegramId,
    vehicleId,
    record.service_name,
    record.service_date,
    record.mileage,
    record.cost,
    record.notes,
    updateId
  ).run();
}
