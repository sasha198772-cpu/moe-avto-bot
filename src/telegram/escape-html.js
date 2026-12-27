/**
 * Escape text for safe insertion into Telegram HTML-mode messages.
 * Preserve the legacy behavior: escape ampersands and angle brackets only.
 */
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
