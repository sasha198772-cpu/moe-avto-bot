/**
 * Document persistence, history and ownership checks.
 */

const DOCUMENT_FIELDS = "id, document_type, expiry_date, notes";

export async function listDocumentsForVehicle(db, telegramId, vehicleId) {
  const result = await db.prepare(
    "SELECT id, document_type, expiry_date, notes FROM documents WHERE telegram_id = ? AND vehicle_id = ? ORDER BY CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END, expiry_date ASC, id DESC LIMIT 30"
  ).bind(telegramId, vehicleId).all();
  return result.results || [];
}

export async function getDocumentForOwnerAndVehicle(db, documentId, telegramId, vehicleId) {
  return db.prepare(
    "SELECT " + DOCUMENT_FIELDS + " FROM documents WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
  ).bind(documentId, telegramId, vehicleId).first();
}

export async function getDocumentHistoryForOwnerAndVehicle(db, documentId, telegramId, vehicleId) {
  const result = await db.prepare(
    "SELECT document_type, expiry_date, notes, action, changed_at FROM document_history WHERE document_id = ? AND telegram_id = ? AND vehicle_id = ? ORDER BY id DESC LIMIT 20"
  ).bind(documentId, telegramId, vehicleId).all();
  return result.results || [];
}

export async function createDocument(db, telegramId, vehicleId, document, updateId) {
  return db.prepare(
    "INSERT OR IGNORE INTO documents (telegram_id, vehicle_id, document_type, expiry_date, notes, telegram_update_id) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(telegramId, vehicleId, document.document_type, document.expiry_date, document.notes, updateId).run();
}

export async function updateDocumentWithHistory(db, current, telegramId, vehicleId, document) {
  return db.batch([
    db.prepare("INSERT INTO document_history (document_id, telegram_id, vehicle_id, document_type, expiry_date, notes, action) VALUES (?, ?, ?, ?, ?, ?, 'updated')").bind(current.id, telegramId, vehicleId, current.document_type, current.expiry_date, current.notes),
    db.prepare("UPDATE documents SET expiry_date = ?, notes = ?, notified_14_days = 0, notified_before = 0, notified_on_day = 0 WHERE id = ? AND telegram_id = ? AND vehicle_id = ?").bind(document.expiry_date, document.notes, current.id, telegramId, vehicleId)
  ]);
}

export async function deleteDocumentWithHistory(db, current, telegramId, vehicleId) {
  return db.batch([
    db.prepare("INSERT INTO document_history (document_id, telegram_id, vehicle_id, document_type, expiry_date, notes, action) VALUES (?, ?, ?, ?, ?, ?, 'deleted')").bind(current.id, telegramId, vehicleId, current.document_type, current.expiry_date, current.notes),
    db.prepare("DELETE FROM documents WHERE id = ? AND telegram_id = ? AND vehicle_id = ?").bind(current.id, telegramId, vehicleId)
  ]);
}
