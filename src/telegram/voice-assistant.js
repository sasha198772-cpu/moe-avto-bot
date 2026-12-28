import { transcribeTelegramVoice } from "./voice-input.js";
import { parseVoiceCommand } from "./voice-command.js";
import {
  getVoiceTranscriptReview,
  saveVoiceTranscriptReview,
  setVoiceTranscriptReviewCorrection,
  clearVoiceTranscriptReview
} from "../data/voice-transcript-reviews.js";
import {
  hasAppliedVoiceOperationForUser,
  markVoiceInputAcceptedForUser,
  releaseVoiceInputReceiptForUser,
  createVoiceExpenseOnceForUser,
  updateVoiceMileageOnceForUser
} from "../application/voice-operation-service.js";
import {
  acquireVoiceProcessingLock,
  releaseVoiceProcessingLock,
  hasActiveVoiceProcessingLock
} from "../data/voice-processing-locks.js";
import { getUserState } from "./conversation-state.js";

/**
 * Coordinates the Telegram voice-input lifecycle. The Worker only supplies
 * Telegram/Cloudflare dependencies and renders the returned presentation.
 */
export async function prepareVoiceMessage({
  db,
  telegramId,
  updateId,
  message,
  locale,
  botToken,
  ai,
  transcribeVoice = transcribeTelegramVoice
}) {
  let rawText = (message?.text || "").trim();
  let voiceTranscript = null;
  let voiceInputError = null;
  let voiceReviewStarted = false;
  let voiceReviewPrompt = false;
  let voiceReviewCancelled = false;
  let voiceReviewNeedsCorrectionText = false;
  let voiceReviewTranscript = null;
  let voiceBusy = false;
  let voiceDuplicate = false;
  let voiceOperationKey = null;
  let lockUserId = null;
  let lockToken = null;

  if (!message?.voice) {
    voiceBusy = await hasActiveVoiceProcessingLock(db, telegramId);
  } else {
    lockUserId = String(telegramId);
    lockToken = String(updateId ?? crypto.randomUUID());
    voiceBusy = !(await acquireVoiceProcessingLock(db, telegramId, lockToken));
  }

  try {
    let voiceConversationState = message?.voice && !voiceBusy
      ? await getUserState(db, telegramId)
      : null;
  const pendingVoiceReview = await getVoiceTranscriptReview(db, telegramId);
  voiceOperationKey = pendingVoiceReview?.voice_file_unique_id || null;
  const incomingVoiceOperationKey = message?.voice
    ? String(message.voice.file_unique_id || ("telegram-update-" + updateId))
    : null;

  if (message?.voice && voiceBusy) {
    rawText = "";
  } else if (message?.voice) {
    if (pendingVoiceReview) {
      voiceReviewPrompt = true;
      voiceReviewNeedsCorrectionText = Boolean(pendingVoiceReview.awaiting_correction);
      rawText = "";
    } else if (await hasAppliedVoiceOperationForUser(db, telegramId, incomingVoiceOperationKey)) {
      voiceDuplicate = true;
      rawText = "";
    } else {
      try {
        const transcript = await transcribeVoice({
          botToken,
          voice: message.voice,
          ai,
          language: locale
        });
        await saveVoiceTranscriptReview(db, telegramId, transcript, incomingVoiceOperationKey);
        voiceOperationKey = incomingVoiceOperationKey;
        voiceReviewTranscript = transcript;
        voiceReviewStarted = true;
        rawText = "";
      } catch (error) {
        voiceInputError = error instanceof Error
          ? error.message
          : "Не удалось обработать голосовое сообщение.";
        rawText = "";
      }
    }
  } else if (pendingVoiceReview && !voiceBusy) {
    const answer = rawText.trim().toLocaleLowerCase();
    const continueLabels = ["продолжить", "жалғастыру", "continue"];
    const editLabels = ["исправить", "түзету", "correct"];
    const cancelLabels = ["отмена", "болдырмау", "cancel", "/cancel"];

    if (continueLabels.includes(answer)) {
      voiceOperationKey = pendingVoiceReview.voice_file_unique_id || ("legacy-review-" + updateId);
      await markVoiceInputAcceptedForUser(db, telegramId, voiceOperationKey);
      await clearVoiceTranscriptReview(db, telegramId);
      voiceTranscript = pendingVoiceReview.transcript;
      rawText = voiceTranscript;
      voiceConversationState = await getUserState(db, telegramId);
    } else if (editLabels.includes(answer)) {
      await setVoiceTranscriptReviewCorrection(db, telegramId);
      voiceReviewPrompt = true;
      voiceReviewNeedsCorrectionText = true;
      rawText = "";
    } else if (cancelLabels.includes(answer)) {
      await clearVoiceTranscriptReview(db, telegramId);
      voiceReviewCancelled = true;
      rawText = "";
    } else if (pendingVoiceReview.awaiting_correction) {
      voiceOperationKey = pendingVoiceReview.voice_file_unique_id || ("legacy-review-" + updateId);
      await markVoiceInputAcceptedForUser(db, telegramId, voiceOperationKey);
      await clearVoiceTranscriptReview(db, telegramId);
      voiceTranscript = rawText;
      voiceConversationState = await getUserState(db, telegramId);
    } else {
      voiceReviewPrompt = true;
      rawText = "";
    }
  }

    return {
      rawText,
      voiceTranscript,
      voiceInputError,
      voiceReviewStarted,
      voiceReviewPrompt,
      voiceReviewCancelled,
      voiceReviewNeedsCorrectionText,
      voiceBusy,
      voiceDuplicate,
      voiceOperationKey,
      voiceReviewTranscript: voiceReviewTranscript ?? pendingVoiceReview?.transcript ?? null,
      voiceConversationState,
      lockUserId,
      lockToken
    };
  } catch (error) {
    if (lockUserId && lockToken) {
      try {
        await releaseVoiceProcessingLock(db, lockUserId, lockToken);
      } catch (cleanupError) {
        console.error("Failed to release voice processing lease after coordinator error:", cleanupError instanceof Error ? cleanupError.name : "unknown error");
      }
    }
    throw error;
  }
}

export function parseVoiceAssistantCommand(transcript, locale, hasActiveConversation = false) {
  return transcript && !hasActiveConversation
    ? parseVoiceCommand(transcript, locale)
    : null;
}

export async function releaseVoiceAssistantLock(db, telegramId, token) {
  if (!telegramId || !token) return;
  return releaseVoiceProcessingLock(db, telegramId, token);
}

export async function releaseVoiceAssistantOperation(db, telegramId, operationKey) {
  if (!operationKey) return;
  return releaseVoiceInputReceiptForUser(db, telegramId, operationKey);
}

export async function createVoiceAssistantExpense(db, telegramId, vehicleId, expense, operationKey, updateId) {
  return createVoiceExpenseOnceForUser(db, telegramId, vehicleId, expense, operationKey, updateId);
}

export async function updateVoiceAssistantMileage(db, telegramId, vehicleId, mileage, operationKey) {
  return updateVoiceMileageOnceForUser(db, telegramId, vehicleId, mileage, operationKey);
}
