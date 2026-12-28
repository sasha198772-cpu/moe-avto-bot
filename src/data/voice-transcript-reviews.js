/**
 * Temporary transcript-review state. Kept separate from user_states so an
 * active guided conversation is never overwritten by voice transcription.
 */
const TRANSCRIPT_REVIEW_TTL_SECONDS = 10 * 60;

function isTranscriptReviewExpired(row, now = Date.now()) {
  const createdAt = Number(row?.created_at_epoch);
  return !Number.isFinite(createdAt) || createdAt <= 0 ||
    Math.floor(now / 1000) - createdAt > TRANSCRIPT_REVIEW_TTL_SECONDS;
}

export async function getVoiceTranscriptReview(db, telegramId, now = Date.now()) {
  const row = await db.prepare(
    "SELECT transcript, awaiting_correction, voice_file_unique_id, CAST(strftime('%s', created_at) AS INTEGER) AS created_at_epoch FROM voice_transcript_reviews WHERE telegram_id = ?"
  ).bind(String(telegramId)).first();
  if (row && isTranscriptReviewExpired(row, now)) {
    await clearVoiceTranscriptReview(db, telegramId);
    return null;
  }
  return row;
}

/**
 * Read the transcript-review state and active voice lease in one D1 round trip.
 * This is used for ordinary text messages so the voice feature adds only one
 * lightweight lookup instead of two reads to every incoming message.
 */
export async function getVoiceAssistantInboxState(db, telegramId, now = Date.now()) {
  const row = await db.prepare(
    "SELECT (SELECT transcript FROM voice_transcript_reviews WHERE telegram_id = ?) AS transcript, (SELECT awaiting_correction FROM voice_transcript_reviews WHERE telegram_id = ?) AS awaiting_correction, (SELECT voice_file_unique_id FROM voice_transcript_reviews WHERE telegram_id = ?) AS voice_file_unique_id, (SELECT CAST(strftime('%s', created_at) AS INTEGER) FROM voice_transcript_reviews WHERE telegram_id = ?) AS created_at_epoch, EXISTS (SELECT 1 FROM voice_processing_locks WHERE telegram_id = ? AND expires_at > ?) AS voice_busy"
  ).bind(String(telegramId), String(telegramId), String(telegramId), String(telegramId), String(telegramId), now).first();

  if (row?.transcript && isTranscriptReviewExpired(row, now)) {
    await clearVoiceTranscriptReview(db, telegramId);
    return { voice_busy: row.voice_busy };
  }
  return row;
}

export async function saveVoiceTranscriptReview(db, telegramId, transcript, voiceFileUniqueId) {
  return db.prepare(
    "INSERT INTO voice_transcript_reviews (telegram_id, transcript, awaiting_correction, voice_file_unique_id) VALUES (?, ?, 0, ?) ON CONFLICT(telegram_id) DO UPDATE SET transcript = excluded.transcript, awaiting_correction = 0, voice_file_unique_id = excluded.voice_file_unique_id, created_at = CURRENT_TIMESTAMP"
  ).bind(telegramId, transcript, String(voiceFileUniqueId)).run();
}

export async function setVoiceTranscriptReviewCorrection(db, telegramId) {
  return db.prepare(
    "UPDATE voice_transcript_reviews SET awaiting_correction = 1 WHERE telegram_id = ?"
  ).bind(telegramId).run();
}

export async function clearVoiceTranscriptReview(db, telegramId) {
  return db.prepare(
    "DELETE FROM voice_transcript_reviews WHERE telegram_id = ?"
  ).bind(telegramId).run();
}

/** Periodic physical cleanup for reviews that expired even if the owner never returned. */
export async function cleanupExpiredVoiceTranscriptReviews(db) {
  return db.prepare(
    "DELETE FROM voice_transcript_reviews WHERE created_at < datetime('now', '-10 minutes')"
  ).run();
}
