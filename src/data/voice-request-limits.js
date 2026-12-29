/**
 * Atomic per-user rolling-window limit for paid voice transcription requests.
 * One row per Telegram user; ordinary text and forwarded voice notes never call this.
 */
export async function consumeVoiceRequestLimit(
  db,
  telegramId,
  now = Date.now(),
  maxRequests = 10,
  windowMs = 5 * 60 * 1000
) {
  const result = await db.prepare(
    "INSERT INTO voice_request_limits (telegram_id, window_started_at, request_count) VALUES (?, ?, 1) " +
    "ON CONFLICT(telegram_id) DO UPDATE SET " +
    "window_started_at = CASE WHEN voice_request_limits.window_started_at <= ? THEN excluded.window_started_at ELSE voice_request_limits.window_started_at END, " +
    "request_count = CASE WHEN voice_request_limits.window_started_at <= ? THEN 1 ELSE voice_request_limits.request_count + 1 END " +
    "WHERE voice_request_limits.window_started_at <= ? OR voice_request_limits.request_count < ?"
  ).bind(
    String(telegramId),
    now,
    now - windowMs,
    now - windowMs,
    now - windowMs,
    maxRequests
  ).run();

  return Number(result?.meta?.changes || 0) === 1;
}
