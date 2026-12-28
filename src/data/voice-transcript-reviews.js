/**
 * Temporary transcript-review state. Kept separate from user_states so an
 * active guided conversation is never overwritten by voice transcription.
 */
export async function getVoiceTranscriptReview(db, telegramId) {
  return db.prepare(
    "SELECT transcript, awaiting_correction FROM voice_transcript_reviews WHERE telegram_id = ?"
  ).bind(telegramId).first();
}

export async function saveVoiceTranscriptReview(db, telegramId, transcript) {
  return db.prepare(
    "INSERT INTO voice_transcript_reviews (telegram_id, transcript, awaiting_correction) VALUES (?, ?, 0) ON CONFLICT(telegram_id) DO UPDATE SET transcript = excluded.transcript, awaiting_correction = 0, created_at = CURRENT_TIMESTAMP"
  ).bind(telegramId, transcript).run();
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
