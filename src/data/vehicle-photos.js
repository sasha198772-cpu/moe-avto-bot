/**
 * Vehicle photo persistence, always scoped to the owning Telegram account.
 */

export async function saveVehiclePhotoForOwner(db, vehicleId, telegramId, fileId) {
  const vehicle = await db.prepare(
    "SELECT id FROM vehicles WHERE id = ? AND telegram_id = ?"
  ).bind(vehicleId, telegramId).first();

  if (!vehicle) return false;

  await db.prepare(
    "INSERT INTO vehicle_photos (vehicle_id, telegram_id, file_id) VALUES (?, ?, ?) ON CONFLICT(vehicle_id) DO UPDATE SET telegram_id = excluded.telegram_id, file_id = excluded.file_id, updated_at = CURRENT_TIMESTAMP"
  ).bind(vehicleId, telegramId, fileId).run();

  return true;
}

export async function getVehiclePhotoForOwner(db, vehicleId, telegramId) {
  return db.prepare(
    "SELECT file_id FROM vehicle_photos WHERE vehicle_id = ? AND telegram_id = ?"
  ).bind(vehicleId, telegramId).first();
}

export async function deleteVehiclePhotoForOwner(db, vehicleId, telegramId) {
  return db.prepare(
    "DELETE FROM vehicle_photos WHERE vehicle_id = ? AND telegram_id = ?"
  ).bind(vehicleId, telegramId).run();
}
