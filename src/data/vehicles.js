/**
 * Vehicle persistence helpers scoped to a Telegram account.
 */

export async function listVehiclesForUser(db, telegramId) {
  const result = await db.prepare(
    "SELECT id, brand, model FROM vehicles WHERE telegram_id = ? ORDER BY id"
  ).bind(telegramId).all();
  return result.results || [];
}

export async function listVehicleCardsForUser(db, telegramId) {
  const result = await db.prepare(
    "SELECT id, brand, model, year, engine, engine_volume, mileage, vin, oil_change_mileage, oil_change_interval_km FROM vehicles WHERE telegram_id = ? ORDER BY id"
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


export async function getVehicleCardForUser(db, vehicleId, telegramId) {
  return db.prepare(
    "SELECT brand, model, year, engine, engine_volume, mileage, vin FROM vehicles WHERE id = ? AND telegram_id = ?"
  ).bind(vehicleId, telegramId).first();
}

export async function getVehicleMileageDetailsForUser(db, vehicleId, telegramId) {
  return db.prepare(
    "SELECT brand, model, mileage, oil_change_mileage, oil_change_interval_km FROM vehicles WHERE id = ? AND telegram_id = ?"
  ).bind(vehicleId, telegramId).first();
}

export async function getVehicleForDeletion(db, vehicleId, telegramId) {
  return db.prepare(
    "SELECT id, brand, model, year FROM vehicles WHERE id = ? AND telegram_id = ?"
  ).bind(vehicleId, telegramId).first();
}

export async function updateVehicleMileage(db, mileage, vehicleId, telegramId) {
  return db.prepare(
    "UPDATE vehicles SET mileage = ? WHERE id = ? AND telegram_id = ?"
  ).bind(mileage, vehicleId, telegramId).run();
}

export async function getOilChangeSettings(db, vehicleId, telegramId) {
  return db.prepare(
    "SELECT oil_change_mileage, oil_change_interval_km, oil_change_notified FROM vehicles WHERE id = ? AND telegram_id = ?"
  ).bind(vehicleId, telegramId).first();
}

export async function markOilChangeNotified(db, vehicleId, telegramId) {
  return db.prepare(
    "UPDATE vehicles SET oil_change_notified = 1 WHERE id = ? AND telegram_id = ?"
  ).bind(vehicleId, telegramId).run();
}

export async function updateLastOilChangeMileage(db, mileage, vehicleId, telegramId) {
  return db.prepare(
    "UPDATE vehicles SET oil_change_mileage = ?, oil_change_notified = 0 WHERE id = ? AND telegram_id = ?"
  ).bind(mileage, vehicleId, telegramId).run();
}

export async function updateOilChangeInterval(db, interval, vehicleId, telegramId) {
  return db.prepare(
    "UPDATE vehicles SET oil_change_interval_km = ?, oil_change_notified = 0 WHERE id = ? AND telegram_id = ?"
  ).bind(interval, vehicleId, telegramId).run();
}

export async function createVehicleForUser(db, telegramId, vehicle) {
  const inserted = await db.prepare(
    "INSERT INTO vehicles (telegram_id, brand, model, year, engine, engine_volume, mileage, vin) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(
    telegramId,
    vehicle.brand,
    vehicle.model,
    vehicle.year,
    vehicle.engine,
    vehicle.engine_volume,
    vehicle.mileage,
    vehicle.vin
  ).run();
  const vehicleId = inserted.meta && inserted.meta.last_row_id;
  if (vehicleId) {
    await db.prepare(
      "INSERT INTO user_active_vehicle (telegram_id, vehicle_id) VALUES (?, ?) ON CONFLICT(telegram_id) DO UPDATE SET vehicle_id = excluded.vehicle_id"
    ).bind(telegramId, vehicleId).run();
  }
  return { inserted, vehicleId };
}

export async function updateVehicleForUser(db, telegramId, vehicleId, vehicle) {
  return db.prepare(
    "UPDATE vehicles SET brand = ?, model = ?, year = ?, engine = ?, engine_volume = ?, mileage = ?, vin = ? WHERE id = ? AND telegram_id = ?"
  ).bind(
    vehicle.brand,
    vehicle.model,
    vehicle.year,
    vehicle.engine,
    vehicle.engine_volume,
    vehicle.mileage,
    vehicle.vin,
    vehicleId,
    telegramId
  ).run();
}


/**
 * Delete a vehicle and its vehicle-scoped records using the legacy batch order.
 * Historical document_history rows are intentionally retained, matching current behavior.
 */
export async function deleteVehicleAndRelatedRecords(db, vehicleId, telegramId) {
  const target = await db.prepare(
    "SELECT id FROM vehicles WHERE id = ? AND telegram_id = ?"
  ).bind(vehicleId, telegramId).first();

  if (!target) return { deleted: false, nextVehicle: null };

  const activeLink = await db.prepare(
    "SELECT vehicle_id FROM user_active_vehicle WHERE telegram_id = ?"
  ).bind(telegramId).first();
  const wasActive = activeLink && Number(activeLink.vehicle_id) === vehicleId;

  await db.batch([
    db.prepare("DELETE FROM expenses WHERE telegram_id = ? AND vehicle_id = ?").bind(telegramId, vehicleId),
    db.prepare("DELETE FROM maintenance WHERE telegram_id = ? AND vehicle_id = ?").bind(telegramId, vehicleId),
    db.prepare("DELETE FROM reminders WHERE telegram_id = ? AND vehicle_id = ?").bind(telegramId, vehicleId),
    db.prepare("DELETE FROM documents WHERE telegram_id = ? AND vehicle_id = ?").bind(telegramId, vehicleId),
    db.prepare("DELETE FROM vehicle_photos WHERE telegram_id = ? AND vehicle_id = ?").bind(telegramId, vehicleId),
    db.prepare("DELETE FROM user_active_vehicle WHERE telegram_id = ? AND vehicle_id = ?").bind(telegramId, vehicleId),
    db.prepare("DELETE FROM vehicles WHERE id = ? AND telegram_id = ?").bind(vehicleId, telegramId)
  ]);

  let nextVehicle = null;
  if (wasActive) {
    nextVehicle = await db.prepare(
      "SELECT id FROM vehicles WHERE telegram_id = ? ORDER BY id LIMIT 1"
    ).bind(telegramId).first();
    if (nextVehicle) {
      await db.prepare(
        "INSERT INTO user_active_vehicle (telegram_id, vehicle_id) VALUES (?, ?) ON CONFLICT(telegram_id) DO UPDATE SET vehicle_id = excluded.vehicle_id"
      ).bind(telegramId, nextVehicle.id).run();
    }
  }

  return { deleted: true, wasActive: Boolean(wasActive), nextVehicle };
}


export async function listVehiclesForDeletion(db, telegramId) {
  const result = await db.prepare(
    "SELECT id, brand, model, year FROM vehicles WHERE telegram_id = ? ORDER BY id"
  ).bind(telegramId).all();
  return result.results || [];
}

export async function getLastOilChangeMileage(db, vehicleId, telegramId) {
  return db.prepare(
    "SELECT oil_change_mileage FROM vehicles WHERE id = ? AND telegram_id = ?"
  ).bind(vehicleId, telegramId).first();
}
