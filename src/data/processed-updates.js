/**
 * Telegram update idempotency storage.
 */

export async function claimProcessedUpdate(db, updateId) {
  return db.prepare(
    "INSERT OR IGNORE INTO processed_updates (update_id) VALUES (?)"
  ).bind(updateId).run();
}

export async function getProcessedUpdateResponse(db, updateId) {
  return db.prepare(
    "SELECT chat_id, response_text, response_markup, processed_at FROM processed_updates WHERE update_id = ?"
  ).bind(updateId).first();
}

export async function saveProcessedUpdateResponse(db, chatId, responseText, responseMarkup, updateId) {
  return db.prepare(
    "UPDATE processed_updates SET chat_id = ?, response_text = ?, response_markup = ? WHERE update_id = ?"
  ).bind(String(chatId), responseText, responseMarkup, updateId).run();
}

export async function releaseProcessedUpdateClaim(db, updateId) {
  return db.prepare(
    "DELETE FROM processed_updates WHERE update_id = ?"
  ).bind(updateId).run();
}

export async function cleanupExpiredProcessedUpdates(db) {
  return db.prepare(
    "DELETE FROM processed_updates WHERE processed_at < datetime('now', '-30 days')"
  ).run();
}
