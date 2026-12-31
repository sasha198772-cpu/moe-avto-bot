/**
 * Keeps Telegram slash commands out of the natural-language voice assistant.
 * Slash commands belong to the Worker's command router, not the intent parser.
 */
export function isTelegramSlashCommand(rawText) {
  return /^\\/[a-z0-9_]+(?:@[a-z0-9_]+)?(?:\\s|$)/i.test(String(rawText || "").trim());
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
