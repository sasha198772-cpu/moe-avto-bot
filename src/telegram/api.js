/**
 * Low-level Telegram Bot API transport.
 * Response parsing and success/error policy remain with each caller so legacy
 * retry, fallback, logging and delivery semantics stay unchanged.
 */
export async function requestTelegramApi(botToken, method, payload, fetchImplementation = fetch) {
  return fetchImplementation(
    "https://api.telegram.org/bot" + botToken + "/" + method,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }
  );
}
