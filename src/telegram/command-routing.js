/**
 * Keeps Telegram slash commands out of the natural-language voice assistant.
 * Slash commands belong to the Worker's command router, not the intent parser.
 */
export function getVoiceAssistantTranscript({
  voiceTranscript,
  rawText,
  actionByLabel,
  voiceConversationState
}) {
  if (voiceTranscript) return voiceTranscript;
  if (!rawText || String(rawText).trim().startsWith("/")) return null;
  return !actionByLabel.has(rawText) && !voiceConversationState ? rawText : null;
}
