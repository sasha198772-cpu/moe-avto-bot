/**
 * Temporary transcript-review state. Kept separate from user_states so an
 * active guided conversation is never overwritten by voice transcription.
 */
export async function getVoiceTranscriptReview(db, telegramId) {
  return db.prepare(
    "SELECT transcript, awaiting_correction, voice_file_unique_id FROM voice_transcript_reviews WHERE telegram_id = ?"
  ).bind(telegramId).first();
}

/**
 * Read the transcript-review state and active voice lease in one D1 round trip.
 * This is used for ordinary text messages so the voice feature adds only one
 * lightweight lookup instead of two reads to every incoming message.
 */
export async function getVoiceAssistantInboxState(db, telegramId, now = Date.now()) {
  return db.prepare(
    "SELECT (SELECT transcript FROM voice_transcript_reviews WHERE telegram_id = ?) AS transcript, (SELECT awaiting_correction FROM voice_transcript_reviews WHERE telegram_id = ?) AS awaiting_correction, (SELECT voice_file_unique_id FROM voice_transcript_reviews WHERE telegram_id = ?) AS voice_file_unique_id, EXISTS (SELECT 1 FROM voice_processing_locks WHERE telegram_id = ? AND expires_at > ?) AS voice_busy"
  ).bind(String(telegramId), String(telegramId), String(telegramId), String(telegramId), now).first();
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
