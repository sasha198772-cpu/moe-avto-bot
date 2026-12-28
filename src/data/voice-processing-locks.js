/**
 * Per-user lease for voice processing. A stale lease expires automatically.
 */
export async function acquireVoiceProcessingLock(db, telegramId, token, now = Date.now(), leaseMs = 180000) {
  const result = await db.prepare(
    "INSERT INTO voice_processing_locks (telegram_id, token, expires_at) VALUES (?, ?, ?) ON CONFLICT(telegram_id) DO UPDATE SET token = excluded.token, expires_at = excluded.expires_at WHERE voice_processing_locks.expires_at <= ?"
  ).bind(String(telegramId), String(token), now + leaseMs, now).run();
  return Boolean(result.meta && result.meta.changes === 1);
}

export async function releaseVoiceProcessingLock(db, telegramId, token) {
  return db.prepare(
    "DELETE FROM voice_processing_locks WHERE telegram_id = ? AND token = ?"
  ).bind(String(telegramId), String(token)).run();
}

export async function hasActiveVoiceProcessingLock(db, telegramId, now = Date.now()) {
  const row = await db.prepare(
    "SELECT 1 AS active FROM voice_processing_locks WHERE telegram_id = ? AND expires_at > ?"
  ).bind(String(telegramId), now).first();
  return Boolean(row);
}
