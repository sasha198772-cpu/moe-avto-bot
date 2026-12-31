/**
 * Keeps Telegram slash commands out of the natural-language voice assistant.
 * Slash commands belong to the Worker's command router, not the intent parser.
 */
export function isTelegramSlashCommand(rawText) {
  const token = String(rawText || "").trim().split(/\s+/u, 1)[0];
  return token.startsWith("/") && /^\/[a-z0-9_]+(?:@[a-z0-9_]+)?$/i.test(token);
}

export function normalizeTelegramSlashCommand(rawText) {
  const value = String(rawText || "").trim();
  if (!isTelegramSlashCommand(value)) return rawText;
  const [token, ...rest] = value.split(/\s+/u);
  return [token.replace(/@[a-z0-9_]+$/i, ""), ...rest].join(" ");
}

export function getVoiceAssistantTranscript({
  voiceTranscript,
  rawText,
  actionByLabel,
  voiceConversationState
}) {
  if (voiceTranscript) return voiceTranscript;
  if (!rawText || isTelegramSlashCommand(rawText)) return null;
  return !actionByLabel.has(rawText) && !voiceConversationState ? rawText : null;
}
