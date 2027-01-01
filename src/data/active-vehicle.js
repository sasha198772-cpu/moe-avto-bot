/**
 * Resolve a user's active vehicle.
 *
 * The active-link lookup intentionally verifies ownership on both sides of
 * the join. If no valid active link exists, preserve the legacy fallback:
 * select the user's first vehicle and upsert it as active.
 */
export async function getActiveVehicle(db, telegramId) {
  let activeVehicle = await db.prepare(
    "SELECT v.id, v.brand, v.model, v.year, v.engine, v.engine_volume, v.mileage, v.vin FROM user_active_vehicle a JOIN vehicles v ON v.id = a.vehicle_id AND v.telegram_id = a.telegram_id WHERE a.telegram_id = ?"
  ).bind(telegramId).first();

  if (!activeVehicle) {
    const firstVehicle = await db.prepare(
      "SELECT id, brand, model, year, engine, engine_volume, mileage, vin FROM vehicles WHERE telegram_id = ? ORDER BY id LIMIT 1"
    ).bind(telegramId).first();

    if (firstVehicle) {
      await db.prepare(
        "INSERT INTO user_active_vehicle (telegram_id, vehicle_id) VALUES (?, ?) ON CONFLICT(telegram_id) DO UPDATE SET vehicle_id = excluded.vehicle_id"
      ).bind(telegramId, firstVehicle.id).run();
      activeVehicle = firstVehicle;
    }
  }

  return activeVehicle;
}
