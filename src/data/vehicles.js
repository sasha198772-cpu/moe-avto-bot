/**
 * Vehicle persistence helpers scoped to a Telegram account.
 */

export async function listVehiclesForUser(db, telegramId) {
  const result = await db.prepare(
    "SELECT id, brand, model FROM vehicles WHERE telegram_id = ? ORDER BY id"
  ).bind(telegramId).all();
  return result.results || [];
}

export async function setActiveVehicleForUser(db, telegramId, vehicleId) {
  const vehicle = await db.prepare(
    "SELECT id, brand, model FROM vehicles WHERE id = ? AND telegram_id = ?"
  ).bind(vehicleId, telegramId).first();

  if (!vehicle) return null;

  await db.prepare(
    "INSERT INTO user_active_vehicle (telegram_id, vehicle_id) VALUES (?, ?) ON CONFLICT(telegram_id) DO UPDATE SET vehicle_id = excluded.vehicle_id"
  ).bind(telegramId, vehicle.id).run();

  return vehicle;
}
