import { transcribeTelegramVoice } from "./voice-input.js";
import {
  listVoiceCorrectionRules,
  saveVoiceCorrectionRule,
  deleteVoiceCorrectionRule,
  detectSingleWordCorrection
} from "../data/voice-correction-dictionary.js";
import { parseVoiceCommand } from "./voice-command.js";
import {
  getVoiceTranscriptReview,
  getVoiceAssistantInboxState,
  saveVoiceTranscriptReview,
  setVoiceTranscriptReviewCorrection,
  clearVoiceTranscriptReview
} from "../data/voice-transcript-reviews.js";
import {
  hasAppliedVoiceOperationForUser,
  markVoiceInputAcceptedForUser,
  releaseVoiceInputReceiptForUser,
  createVoiceExpenseOnceForUser,
  updateVoiceMileageOnceForUser,
  incrementVoiceMileageOnceForUser,
  createVoiceMaintenanceOnceForUser
} from "../application/voice-operation-service.js";
import {
  acquireVoiceProcessingLock,
  releaseVoiceProcessingLock
} from "../data/voice-processing-locks.js";
import { getUserState, clearUserState } from "./conversation-state.js";
import { getKazakhstanToday } from "../domain/dates.js";
import { getOilChangeSettings, markOilChangeNotified, getVehicleMileageDetailsForUser } from "../application/vehicle-service.js";
import { requestTelegramApi } from "./api.js";
import { consumeVoiceRequestLimit } from "../data/voice-request-limits.js";
import { isTelegramSlashCommand } from "./command-routing.js";

const VOICE_INPUT_ERROR_MESSAGES = {
  NOT_CONFIGURED: {
    ru: "Голосовой ввод пока недоступен. Попробуй позже или воспользуйся кнопками.",
    kk: "Дауыспен енгізу әзірге қолжетімсіз. Кейінірек қайталап көріңіз немесе батырмаларды пайдаланыңыз.",
    en: "Voice input is currently unavailable. Please try later or use the buttons."
  },
  TOO_LONG: {
    ru: "Голосовое сообщение слишком длинное. Запиши команду короче.",
    kk: "Дауыстық хабарлама тым ұзақ. Команданы қысқаша жазып жіберіңіз.",
    en: "The voice message is too long. Please record a shorter command."
  },
  TOO_LARGE: {
    ru: "Голосовое сообщение слишком большое. Попробуй записать короче.",
    kk: "Дауыстық хабарлама тым үлкен. Қысқалау жазып көріңіз.",
    en: "The voice message is too large. Please record a shorter one."
  },
  TELEGRAM_FILE_INFO: {
    ru: "Не удалось получить голосовое сообщение из Telegram. Отправь его ещё раз.",
    kk: "Telegram-нан дауыстық хабарламаны алу мүмкін болмады. Қайта жіберіңіз.",
    en: "Telegram could not provide the voice message. Please send it again."
  },
  TELEGRAM_DOWNLOAD: {
    ru: "Не удалось скачать голосовое сообщение. Отправь его ещё раз.",
    kk: "Дауыстық хабарламаны жүктеу мүмкін болмады. Қайта жіберіңіз.",
    en: "The voice message could not be downloaded. Please send it again."
  },
  INVALID_AUDIO_SIZE: {
    ru: "Не удалось обработать аудиофайл. Попробуй записать сообщение короче.",
    kk: "Аудионы өңдеу мүмкін болмады. Қысқарақ хабарлама жазып көріңіз.",
    en: "The audio file could not be processed. Please record a shorter message."
  },
  TRANSCRIPTION_FAILED: {
    ru: "Не получилось распознать речь. Попробуй ещё раз или напиши текстом.",
    kk: "Сөйлеуді тану мүмкін болмады. Қайта айтып көріңіз немесе мәтінмен жазыңыз.",
    en: "Speech recognition failed. Please try again or send a text message."
  },
  EMPTY_TRANSCRIPT: {
    ru: "Не удалось разобрать речь. Попробуй записать сообщение ещё раз.",
    kk: "Сөйлеуді түсіну мүмкін болмады. Хабарламаны қайта жазып көріңіз.",
    en: "No speech could be recognized. Please record the message again."
  }
};

function localizeVoiceInputError(error, locale) {
  const language = ["kk", "ru", "en"].includes(locale) ? locale : "ru";
  return VOICE_INPUT_ERROR_MESSAGES[error?.code]?.[language] ||
    (language === "kk"
      ? "Дауыстық хабарламаны өңдеу мүмкін болмады. Қайта жіберіңіз немесе мәтінмен жазыңыз."
      : language === "en"
        ? "The voice message could not be processed. Please resend it or type your request."
        : "Не удалось обработать голосовое сообщение. Отправь его ещё раз или напиши команду текстом.");
}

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
  let voiceCorrectionCandidate = null;
  let voiceBusy = false;
  let voiceDuplicate = false;
  let voiceOperationKey = null;
  let lockUserId = null;
  let lockToken = null;

  const forwardedVoice = Boolean(message?.voice && (
    message.forward_origin ||
    message.forward_from ||
    message.forward_from_chat ||
    message.forward_sender_name ||
    message.forward_date ||
    message.forward_signature ||
    message.is_automatic_forward
  ));
  if (forwardedVoice) {
    return {
      rawText: "",
      voiceTranscript: null,
      voiceInputError: locale === "kk"
        ? "Қайта жіберілген дауыстық хабарламалар командалар үшін қабылданбайды. Дауысты өзіңіз тікелей жазыңыз."
        : locale === "en"
          ? "Forwarded voice messages cannot be used as commands. Please record and send your own voice message directly."
          : "Пересланные голосовые сообщения нельзя использовать как команды. Запиши и отправь своё голосовое напрямую.",
      voiceReviewStarted: false,
      voiceReviewPrompt: false,
      voiceReviewCancelled: false,
      voiceReviewNeedsCorrectionText: false,
      voiceBusy: false,
      voiceDuplicate: false,
      voiceOperationKey: null,
      voiceReviewTranscript: null,
      voiceConversationState: null,
      lockUserId: null,
      lockToken: null
    };
  }

  if (message?.voice) {
    const allowed = await consumeVoiceRequestLimit(db, telegramId);
    if (!allowed) {
      const language = ["kk", "ru", "en"].includes(locale) ? locale : "ru";
      return {
        rawText: "",
        voiceTranscript: null,
        voiceInputError: language === "kk"
          ? "⏳ 5 минут ішінде ең көбі 10 дауыстық сұрау жіберуге болады. Біраздан кейін қайталап көріңіз."
          : language === "en"
            ? "⏳ You can send up to 10 voice requests every 5 minutes. Please try again later."
            : "⏳ Можно отправить не более 10 голосовых запросов за 5 минут. Попробуй немного позже.",
        voiceReviewStarted: false,
        voiceReviewPrompt: false,
        voiceReviewCancelled: false,
        voiceReviewNeedsCorrectionText: false,
        voiceBusy: false,
        voiceDuplicate: false,
        voiceOperationKey: null,
        voiceReviewTranscript: null,
        voiceConversationState: null,
        lockUserId: null,
        lockToken: null
      };
    }
  }

  if (message?.voice) {
    lockUserId = String(telegramId);
    lockToken = String(updateId ?? crypto.randomUUID());
    voiceBusy = !(await acquireVoiceProcessingLock(db, telegramId, lockToken));
  }

  try {
    let voiceConversationState = message?.voice && !voiceBusy
      ? await getUserState(db, telegramId)
      : null;
    let pendingVoiceReview = null;
    if (!message?.voice && !isTelegramSlashCommand(rawText)) {
      const inboxState = await getVoiceAssistantInboxState(db, telegramId);
      voiceBusy = Boolean(inboxState?.voice_busy);
      if (inboxState?.transcript) {
        pendingVoiceReview = {
          transcript: inboxState.transcript,
          awaiting_correction: inboxState.awaiting_correction,
          voice_file_unique_id: inboxState.voice_file_unique_id
        };
      }
    } else if (message?.voice && !voiceBusy) {
      pendingVoiceReview = await getVoiceTranscriptReview(db, telegramId);
    } else if (!message?.voice && isTelegramSlashCommand(rawText)) {
      // Explicit Telegram commands bypass and clear any pending voice-review prompt.
      await clearVoiceTranscriptReview(db, telegramId);
    }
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
          ai
        });
        await saveVoiceTranscriptReview(db, telegramId, transcript, incomingVoiceOperationKey);
        voiceOperationKey = incomingVoiceOperationKey;
        voiceReviewTranscript = transcript;
        voiceReviewStarted = true;
        rawText = "";
      } catch (error) {
        voiceInputError = localizeVoiceInputError(error, locale);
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
      if (!voiceConversationState) voiceCorrectionCandidate = detectSingleWordCorrection(pendingVoiceReview.transcript, rawText);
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
      voiceCorrectionCandidate,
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

export async function handleVoiceCorrectionOffer({ db, telegramId, data, text, locale, keyboards }) {
  const answer = String(text || "").trim().toLocaleLowerCase();
  const yes = ["да", "иә", "yes", "ага"];
  const no = ["нет", "жоқ", "no", "не надо"];
  if (!yes.includes(answer) && !no.includes(answer)) {
    return { reply: locale === "kk" ? "Сақтау үшін «Иә» немесе «Жоқ» деп жауап беріңіз." : locale === "en" ? "Reply “Yes” to save the rule or “No” to skip it." : "Ответь «Да», чтобы сохранить правило, или «Нет», чтобы не сохранять.", keyboard: keyboards.correctionOffer };
  }
  await clearUserState(db, telegramId);
  if (yes.includes(answer)) {
    try {
      await saveVoiceCorrectionRule(db, telegramId, data?.from_word, data?.to_word);
      return { reply: locale === "kk" ? "✅ Ереже жеке сөздікке сақталды. Енді түзетілген команданы қайта жіберіңіз." : locale === "en" ? "✅ Rule saved to your personal dictionary. Please send the corrected command again." : "✅ Правило сохранено в личный словарь. Теперь повтори исправленную команду.", keyboard: keyboards.main };
    } catch (error) {
      return { reply: locale === "kk" ? "Ережені сақтау мүмкін болмады. Команданы қолмен жалғастыра аласыз." : locale === "en" ? "I could not save the rule. Please send the corrected command manually." : "Не удалось сохранить правило. Можешь продолжить, просто повторив исправленную команду.", keyboard: keyboards.main };
    }
  }
  return { reply: locale === "kk" ? "Жақсы, ереже сақталмады. Түзетілген команданы қайта жіберіңіз." : locale === "en" ? "No problem. The rule was not saved. Please send the corrected command again." : "Хорошо, правило не сохранено. Просто повтори исправленную команду.", keyboard: keyboards.main };
}
export function parseVoiceAssistantCommand(transcript, locale, hasActiveConversation = false, todayIso = null, correctionRules = []) {
  return transcript && !hasActiveConversation
    ? parseVoiceCommand(transcript, locale, todayIso, correctionRules)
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

export async function incrementVoiceAssistantMileage(db, telegramId, vehicleId, distanceKm, operationKey) {
  return incrementVoiceMileageOnceForUser(db, telegramId, vehicleId, distanceKm, operationKey);
}

export async function createVoiceAssistantMaintenance(db, telegramId, vehicleId, record, operationKey, updateId) {
  return createVoiceMaintenanceOnceForUser(db, telegramId, vehicleId, record, operationKey, updateId);
}


/**
 * Applies the existing three-minute voice confirmation card. All vehicle data
 * writes still go through the shared application services.
 */
export async function handleVoiceAssistantConfirmation({
  db,
  telegramId,
  chatId,
  vehicleId,
  data,
  text,
  locale,
  updateId,
  botToken,
  categoryLabels,
  keyboards,
  createExpense = createVoiceAssistantExpense,
  updateMileage = updateVoiceAssistantMileage,
  incrementMileage = incrementVoiceAssistantMileage,
  createMaintenance = createVoiceAssistantMaintenance,
  getVehicleMileage = getVehicleMileageDetailsForUser,
  getToday = getKazakhstanToday,
  getOilSettings = getOilChangeSettings,
  markOilNotified = markOilChangeNotified,
  sendMessage = (payload) => requestTelegramApi(botToken, "sendMessage", payload)
}) {
  const expiresAt = Number(data?.expires_at || 0);
  if (!expiresAt || Date.now() > expiresAt) {
    await releaseVoiceAssistantOperation(db, telegramId, data?.operation_key);
    await clearUserState(db, telegramId);
    return {
      reply: locale === "kk"
        ? "Растау уақыты аяқталды. Ештеңе сақталған жоқ. Команданы қайта жіберіңіз."
        : locale === "en"
          ? "The confirmation expired. Nothing was saved. Please send the command again."
          : "Время подтверждения истекло. Ничего не сохранено. Отправь команду повторно.",
      keyboard: keyboards.main
    };
  }

  const answer = String(text || "").trim().toLocaleLowerCase();
  const confirmed = ["да", "yes", "иә", "ия"].includes(answer);
  const declined = ["нет", "no", "жоқ", "отмена", "cancel", "/cancel"].includes(answer);

  if (declined) {
    await releaseVoiceAssistantOperation(db, telegramId, data.operation_key);
    await clearUserState(db, telegramId);
    return {
      reply: locale === "kk" ? "Әрекет тоқтатылды. Ештеңе сақталған жоқ." : locale === "en" ? "Cancelled. Nothing was saved." : "Отменил. Ничего не сохранено.",
      keyboard: keyboards.main
    };
  }

  if (data.intent === "add_expense") {
    const aliases = {
      fuel: ["топливо", "бензин", "дизель", "заправка", "жанармай", "отын", "fuel", "petrol", "diesel", "gas", "gasoline"],
      repair: ["ремонт", "ходовка", "подвеска", "жөндеу", "repair"],
      parts: ["запчасти", "запчасть", "детали", "бөлшектер", "қосалқы бөлшектер", "parts", "spare parts"],
      other: ["другое", "прочее", "басқа", "other"]
    };
    const categoryKey = Object.keys(categoryLabels || {}).find((key) => {
      const label = String(categoryLabels[key] || "").trim().toLocaleLowerCase();
      return answer === label || (aliases[key] || []).includes(answer);
    });
    if (!categoryKey) {
      return {
        reply: locale === "kk"
          ? "Шығынды сақтау үшін төрт санаттың бірін таңдаңыз: жанармай, қосалқы бөлшектер, жөндеу немесе басқа."
          : locale === "en"
            ? "Choose one of the four categories to save this expense: Fuel, Parts, Repair, or Other."
            : "Чтобы сохранить расход, выбери одну из четырёх категорий: Топливо, Запчасти, Ремонт или Другое.",
        keyboard: keyboards.expenseCategories || keyboards.expenses
      };
    }
    if (!vehicleId) {
      await releaseVoiceAssistantOperation(db, telegramId, data.operation_key);
      await clearUserState(db, telegramId);
      return {
        reply: locale === "kk" ? "Алдымен белсенді көлікті таңдаңыз." : locale === "en" ? "Please select an active vehicle first." : "Сначала выбери активный автомобиль.",
        keyboard: keyboards.vehicles
      };
    }
    const amount = Number(data.data?.amount);
    const category = categoryLabels[categoryKey];
    if (!category || !Number.isSafeInteger(amount) || amount <= 0) {
      await releaseVoiceAssistantOperation(db, telegramId, data.operation_key);
      await clearUserState(db, telegramId);
      return {
        reply: locale === "kk" ? "Деректерді тексеру мүмкін болмады. Шығын сақталған жоқ." : locale === "en" ? "I couldn't validate the details. The expense was not saved." : "Не удалось проверить данные. Расход не сохранён.",
        keyboard: keyboards.expenses
      };
    }
    const expenseDate = data.data?.expense_date || getToday().split("-").reverse().join(".");
    const operationKey = data.operation_key || ("telegram-update-" + updateId);
    const writeResult = await createExpense(db, telegramId, vehicleId, {
      category,
      expense_date: expenseDate,
      amount,
      notes: String(data.data?.notes || "").slice(0, 240)
    }, operationKey, updateId);
    await clearUserState(db, telegramId);
    const amountText = amount.toLocaleString(locale === "en" ? "en-US" : "ru-RU");
    return {
      reply: writeResult.applied
        ? (locale === "kk" ? "✅ Шығын сақталды: " + category + ", " + amountText + " тг, " + expenseDate + "." : locale === "en" ? "✅ Expense saved: " + category + ", " + amountText + " KZT, " + expenseDate + "." : "✅ Расход сохранён: " + category + ", " + amountText + " тг, " + expenseDate + ".")
        : (locale === "kk" ? "Бұл дауыс командасы бұрын орындалған. Қайталама шығын қосылмады." : locale === "en" ? "This voice command was already applied. No duplicate expense was added." : "Эта команда уже была выполнена. Повторный расход не добавлен."),
      keyboard: keyboards.expenses
    };
  }

  if (!confirmed) {
    return {
      reply: locale === "kk"
        ? "Растау үшін «Иә» немесе бас тарту үшін «Жоқ» деп жауап беріңіз."
        : locale === "en"
          ? "Reply “Yes” to confirm or “No” to cancel."
          : "Ответь «Да» для подтверждения или «Нет» для отмены.",
      keyboard: {
        keyboard: [[{ text: locale === "kk" ? "Иә" : locale === "en" ? "Yes" : "Да" }], [{ text: locale === "kk" ? "Жоқ" : locale === "en" ? "No" : "Нет" }]],
        resize_keyboard: true
      }
    };
  }

  if (!vehicleId) {
    await releaseVoiceAssistantOperation(db, telegramId, data.operation_key);
    await clearUserState(db, telegramId);
    return {
      reply: locale === "kk" ? "Алдымен белсенді көлікті таңдаңыз." : locale === "en" ? "Please select an active vehicle first." : "Сначала выбери активный автомобиль.",
      keyboard: keyboards.vehicles
    };
  }

  if (data.intent === "increment_mileage") {
    const distanceKm = Number(data.data?.distance_km);
    if (!Number.isSafeInteger(distanceKm) || distanceKm <= 0) {
      await releaseVoiceAssistantOperation(db, telegramId, data.operation_key);
      await clearUserState(db, telegramId);
      return { reply: locale === "kk" ? "Жол қашықтығын тексеру мүмкін болмады. Деректер өзгертілмеді." : locale === "en" ? "I couldn't validate the trip distance. Nothing was changed." : "Не удалось проверить расстояние поездки. Данные не изменены.", keyboard: keyboards.main };
    }
    const operationKey = data.operation_key || ("telegram-update-" + updateId);
    const writeResult = await incrementMileage(db, telegramId, vehicleId, distanceKm, operationKey);
    await clearUserState(db, telegramId);
    if (!writeResult.applied) {
      return { reply: locale === "kk" ? "Бұл дауыс командасы бұрын орындалған немесе көлік табылмады. Қайталама өзгеріс жасалмады." : locale === "en" ? "This voice command was already applied or the vehicle was not found. No duplicate mileage update was made." : "Эта голосовая команда уже выполнена или автомобиль не найден. Повторное изменение пробега не выполнялось.", keyboard: keyboards.main };
    }
    const mileage = Number(writeResult.mileage);
    const oil = await getOilSettings(db, vehicleId, telegramId);
    if (oil && oil.oil_change_mileage !== null && oil.oil_change_interval_km) {
      const nextOilMileage = Number(oil.oil_change_mileage) + Number(oil.oil_change_interval_km);
      if (mileage >= nextOilMileage - 500 && Number(oil.oil_change_notified) === 0) {
        const notice = (locale === "kk" ? "🛢️ Май ауыстыру уақыты жақындады!" : locale === "en" ? "🛢️ Oil change is coming up!" : "🛢️ Скоро замена масла!") +
          "\n\n" + (locale === "kk" ? "Ағымдағы жүріс: " : locale === "en" ? "Current mileage: " : "Текущий пробег: ") + mileage.toLocaleString("ru-RU") + " км\n" +
          (locale === "kk" ? "Келесі ауыстыру: " : locale === "en" ? "Next change: " : "Следующая замена: ") + nextOilMileage.toLocaleString("ru-RU") + " км.\n" +
          (locale === "kk" ? "Май ауыстыруды жоспарлаңыз." : locale === "en" ? "Please plan the oil change." : "Пора запланировать замену масла.");
        try {
          const sent = await sendMessage({ chat_id: chatId, text: notice });
          const sentResult = await sent.json();
          if (sent.ok && sentResult.ok) await markOilNotified(db, vehicleId, telegramId);
        } catch (notificationError) {
          console.warn("Не удалось отправить уведомление о замене масла:", notificationError instanceof Error ? notificationError.name : "unknown error");
        }
      }
    }
    return { reply: locale === "kk" ? "✅ " + distanceKm.toLocaleString("ru-RU") + " км қосылды. Жаңа жүріс: " + mileage.toLocaleString("ru-RU") + " км." : locale === "en" ? "✅ Added " + distanceKm.toLocaleString("en-US") + " km. New mileage: " + mileage.toLocaleString("en-US") + " km." : "✅ Добавил " + distanceKm.toLocaleString("ru-RU") + " км. Новый пробег: " + mileage.toLocaleString("ru-RU") + " км.", keyboard: keyboards.main };
  }

  if (data.intent === "update_mileage") {
    const mileage = Number(data.data?.mileage);
    if (!Number.isSafeInteger(mileage) || mileage < 0) {
      await releaseVoiceAssistantOperation(db, telegramId, data.operation_key);
      await clearUserState(db, telegramId);
      return {
        reply: locale === "kk" ? "Жүріс мәнін тексеру мүмкін болмады. Деректер өзгертілмеді." : locale === "en" ? "I couldn't validate the mileage. Nothing was changed." : "Не удалось проверить пробег. Данные не изменены.",
        keyboard: keyboards.main
      };
    }

    const operationKey = data.operation_key || ("telegram-update-" + updateId);
    const writeResult = await updateMileage(db, telegramId, vehicleId, mileage, operationKey);
    await clearUserState(db, telegramId);
    let reply = writeResult.reason === "lower_than_current"
      ? (locale === "kk"
        ? "⚠️ Жаңа жүріс мәні ағымдағы көрсеткіштен төмен (" + Number(writeResult.currentMileage).toLocaleString("ru-RU") + " км). Деректер өзгертілмеді. Одометр көрсеткішін тексеріп, дұрыс мәнді енгізіңіз."
        : locale === "en"
          ? "⚠️ The new mileage is lower than the current reading (" + Number(writeResult.currentMileage).toLocaleString("en-US") + " km). Nothing was changed. Please check the odometer and enter the correct reading."
          : "⚠️ Новый пробег меньше текущего показания (" + Number(writeResult.currentMileage).toLocaleString("ru-RU") + " км). Данные не изменены. Проверь показание одометра и введи правильное значение.")
      : !writeResult.applied
        ? (locale === "kk" ? "Бұл дауыс командасы бұрын орындалған. Қайталама өзгеріс жасалмады." : locale === "en" ? "This voice command was already applied. No duplicate mileage update was made." : "Эта голосовая команда уже была выполнена. Повторное обновление пробега не выполнялось.")
        : (locale === "kk" ? "✅ Ағымдағы жүріс жаңартылды: " + mileage.toLocaleString("ru-RU") + " км." : locale === "en" ? "✅ Current mileage updated: " + mileage.toLocaleString("en-US") + " km." : "✅ Текущий пробег обновлён: " + mileage.toLocaleString("ru-RU") + " км.");

    const oil = writeResult.applied ? await getOilSettings(db, vehicleId, telegramId) : null;
    if (oil && oil.oil_change_mileage !== null && oil.oil_change_interval_km) {
      const nextOilMileage = Number(oil.oil_change_mileage) + Number(oil.oil_change_interval_km);
      if (mileage >= nextOilMileage - 500 && Number(oil.oil_change_notified) === 0) {
        const notice = (locale === "kk" ? "🛢️ Май ауыстыру уақыты жақындады!" : locale === "en" ? "🛢️ Oil change is coming up!" : "🛢️ Скоро замена масла!") +
          "\n\n" + (locale === "kk" ? "Ағымдағы жүріс: " : locale === "en" ? "Current mileage: " : "Текущий пробег: ") + mileage.toLocaleString("ru-RU") + " км\n" +
          (locale === "kk" ? "Келесі ауыстыру: " : locale === "en" ? "Next change: " : "Следующая замена: ") + nextOilMileage.toLocaleString("ru-RU") + " км.\n" +
          (locale === "kk" ? "Май ауыстыруды жоспарлаңыз." : locale === "en" ? "Please plan the oil change." : "Пора запланировать замену масла.");
        try {
          const sent = await sendMessage({ chat_id: chatId, text: notice });
          const sentResult = await sent.json();
          if (sent.ok && sentResult.ok) {
            await markOilNotified(db, vehicleId, telegramId);
          } else {
            console.warn("Не удалось отправить уведомление о замене масла:", sentResult.description || sent.status);
          }
        } catch (notificationError) {
          console.warn("Не удалось отправить уведомление о замене масла:", notificationError instanceof Error ? notificationError.name : "unknown error");
        }
      }
    }

    return { reply, keyboard: keyboards.main };
  }

  if (data.intent === "add_maintenance") {
    const vehicle = await getVehicleMileage(db, vehicleId, telegramId);
    const currentMileage = Number(vehicle?.mileage);
    if (!vehicle || !Number.isSafeInteger(currentMileage) || currentMileage < 0) {
      await releaseVoiceAssistantOperation(db, telegramId, data.operation_key);
      await clearUserState(db, telegramId);
      return { reply: locale === "kk" ? "Көліктің ағымдағы жүрісін оқу мүмкін болмады. Қызмет жазбасы сақталған жоқ." : locale === "en" ? "I couldn't read the vehicle's current mileage. The maintenance record was not saved." : "Не удалось прочитать текущий пробег автомобиля. Запись обслуживания не сохранена.", keyboard: keyboards.main };
    }
    const record = {
      service_name: String(data.data?.service_name || "Обслуживание"),
      service_date: data.data?.service_date || getToday().split("-").reverse().join("."),
      mileage: currentMileage,
      cost: data.data?.cost ?? null,
      notes: "",
      ...(data.data?.interval_km ? { interval_km: Number(data.data.interval_km) } : {})
    };
    const operationKey = data.operation_key || ("telegram-update-" + updateId);
    const writeResult = await createMaintenance(db, telegramId, vehicleId, record, operationKey, updateId);
    await clearUserState(db, telegramId);
    if (!writeResult.applied) {
      return { reply: locale === "kk" ? "Бұл дауыс командасы бұрын орындалған немесе сақталмады. Қайталама жазба жасалған жоқ." : locale === "en" ? "This voice command was already applied or could not be saved. No duplicate record was created." : "Эта голосовая команда уже выполнялась или не сохранилась. Повторная запись не создана.", keyboard: keyboards.main };
    }
    const costText = record.cost === null ? "" : (locale === "kk" ? "\nҚұны: " : locale === "en" ? "\nCost: " : "\nСтоимость: ") + Number(record.cost).toLocaleString("ru-RU") + " тг";
    const intervalText = record.interval_km ? (locale === "kk" ? "\nКелесі ауыстыру: " : locale === "en" ? "\nNext oil change: " : "\nСледующая замена масла: ") + (currentMileage + record.interval_km).toLocaleString("ru-RU") + " км." : "";
    return { reply: locale === "kk" ? "✅ Қызмет жазылды: " + record.service_name + "\nЖүріс: " + currentMileage.toLocaleString("ru-RU") + " км" + costText + intervalText : locale === "en" ? "✅ Maintenance saved: " + record.service_name + "\nMileage: " + currentMileage.toLocaleString("en-US") + " km" + costText + intervalText : "✅ Обслуживание записано: " + record.service_name + "\nПробег: " + currentMileage.toLocaleString("ru-RU") + " км" + costText + intervalText, keyboard: keyboards.main };
  }

  await releaseVoiceAssistantOperation(db, telegramId, data.operation_key);
  await clearUserState(db, telegramId);
  return {
    reply: locale === "kk" ? "Бұл әрекет әзірге қолжетімсіз. Ештеңе сақталған жоқ." : locale === "en" ? "This action is not available yet. Nothing was saved." : "Это действие пока не поддерживается. Ничего не сохранено.",
    keyboard: keyboards.main
  };
}


/**
 * Produces Telegram-facing voice prompts and confirmation cards. The Worker
 * supplies the existing localized menu keyboards and state persistence hook.
 */
export async function buildVoiceAssistantResponse({
  context,
  command,
  text,
  locale,
  voiceInputLabel,
  keyboards,
  categoryLabels,
  saveState,
  db,
  telegramId,
  getToday = getKazakhstanToday
}) {
  const {
    voiceBusy,
    voiceDuplicate,
    voiceReviewStarted,
    voiceReviewPrompt,
    voiceReviewCancelled,
    voiceReviewNeedsCorrectionText,
    voiceInputError,
    voiceReviewTranscript,
    voiceOperationKey,
    voiceCorrectionCandidate
  } = context;

  if (voiceBusy) {
    return {
      reply: locale === "kk"
        ? "⏳ Алдыңғы дауыстық сұрауыңыз әлі өңделіп жатыр. Аяқталғанша күте тұрыңыз."
        : locale === "en"
          ? "⏳ Your previous voice request is still being processed. Please wait until it finishes."
          : "⏳ Предыдущая голосовая команда ещё обрабатывается. Пожалуйста, дождись её завершения.",
      keyboard: keyboards.main
    };
  }
  if (voiceDuplicate) {
    return {
      reply: locale === "kk" ? "Бұл дауыс жазбасы бұрын өңделген. Қайталама жазба жасалған жоқ." : locale === "en" ? "This exact voice recording was already processed. No duplicate entry was created." : "Эта голосовая запись уже обрабатывалась. Повторная запись не создана.",
      keyboard: keyboards.main
    };
  }
  if (voiceReviewStarted) {
    return {
      reply: locale === "kk"
        ? "🎙️ Танылған мәтін:\n\n«" + voiceReviewTranscript + "»\n\nМәтінді тексеріңіз. Дұрыс болса — «Жалғастыру», түзету үшін — «Түзету», тоқтату үшін — «Болдырмау»."
        : locale === "en"
          ? "🎙️ Recognized text:\n\n“" + voiceReviewTranscript + "”\n\nCheck the text. Choose “Continue” if it is correct, “Correct” to edit it, or “Cancel” to stop."
          : "🎙️ Распознано:\n\n«" + voiceReviewTranscript + "»\n\nПроверь текст. Если всё верно — «Продолжить», если нужно исправить — «Исправить», чтобы остановить — «Отмена».",
      keyboard: keyboards.review
    };
  }
  if (voiceReviewPrompt) {
    return {
      reply: voiceReviewNeedsCorrectionText
        ? (locale === "kk" ? "✍️ Дұрыс нұсқасын кәдімгі мәтінмен жіберіңіз. Дауыс хабарламасын қайта жазудың қажеті жоқ." : locale === "en" ? "✍️ Send the corrected wording as a normal text message. You don't need to record another voice note." : "✍️ Отправь правильную формулировку обычным текстовым сообщением. Записывать голосовое заново не нужно.")
        : (locale === "kk" ? "Алдымен танылған мәтінді тексеріңіз: «Жалғастыру», «Түзету» немесе «Болдырмау» батырмасын басыңыз." : locale === "en" ? "Please review the recognized text first: choose “Continue”, “Correct”, or “Cancel”." : "Сначала проверь распознанный текст: нажми «Продолжить», «Исправить» или «Отмена»."),
      keyboard: keyboards.review
    };
  }
  if (voiceReviewCancelled) {
    return {
      reply: locale === "kk" ? "Дауыс командасы тоқтатылды. Ештеңе өзгертілген жоқ." : locale === "en" ? "Voice command cancelled. Nothing was changed." : "Голосовая команда отменена. Ничего не изменено.",
      keyboard: keyboards.main
    };
  }
  if (voiceInputError) {
    return { reply: voiceInputError, keyboard: keyboards.main };
  }
  if (voiceCorrectionCandidate) {
    await saveState("voice_correction_offer", voiceCorrectionCandidate);
    return {
      reply: locale === "kk"
        ? "Мен бір сөзді түзеткеніңізді байқадым: «" + voiceCorrectionCandidate.from_word + "» → «" + voiceCorrectionCandidate.to_word + "». Осы түзетуді болашақта автоматты қолдану үшін жеке сөздігіңізге сақтайын ба?"
        : locale === "en"
          ? "I noticed a one-word correction: “" + voiceCorrectionCandidate.from_word + "” → “" + voiceCorrectionCandidate.to_word + "”. Should I save this rule to your personal dictionary for future voice commands?"
          : "Я заметил исправление одного слова: «" + voiceCorrectionCandidate.from_word + "» → «" + voiceCorrectionCandidate.to_word + "». Сохранить это правило в твой личный словарь, чтобы применять его в следующих голосовых командах?",
      keyboard: keyboards.correctionOffer || keyboards.confirmation
    };
  }
  if (command?.status === "ready" && command.intent === "list_voice_corrections") {
    const rules = await listVoiceCorrectionRules(db, telegramId);
    if (!rules.length) return {
      reply: locale === "kk" ? "Әзірге түзету ережелері жоқ. Мысалы: «Түзетуді сақта ...»" : locale === "en" ? "Your correction dictionary is empty. Example: “Remember correction X as Y”." : "Пока словарь пуст. Чтобы добавить правило, напиши: «Запомни исправление X на Y».",
      keyboard: keyboards.main
    };
    const lines = rules.map((rule) => rule.id + ". «" + rule.from_word + "» → «" + rule.to_word + "»");
    return { reply: (locale === "kk" ? "📖 Дауыстық түзетулер:\n\n" : locale === "en" ? "📖 Voice corrections:\n\n" : "📖 Словарь исправлений:\n\n") + lines.join("\n") + (locale === "en" ? "\n\nDelete: “Delete correction 2”." : locale === "kk" ? "\n\nӨшіру: «Ережені өшір 2»." : "\n\nУдалить: «Удали правило 2»."),
      keyboard: keyboards.main
    };
  }
  if (command?.status === "ready" && command.intent === "save_voice_correction") {
    try {
      await saveVoiceCorrectionRule(db, telegramId, command.data.from_word, command.data.to_word);
      return { reply: locale === "kk" ? "✅ Түзету ережесі сақталды: «" + command.data.from_word + "» → «" + command.data.to_word + "»." : locale === "en" ? "✅ Correction saved: “" + command.data.from_word + "” → “" + command.data.to_word + "”." : "✅ Правило сохранено: «" + command.data.from_word + "» → «" + command.data.to_word + "».",
        keyboard: keyboards.main };
    } catch (error) {
      return { reply: locale === "kk" ? "Түзетуді сақтау мүмкін болмады. Ереже өзгертілмеді." : locale === "en" ? "I couldn't save that correction. No rule was changed." : "Не удалось сохранить исправление. Правило не изменено.",
        keyboard: keyboards.main };
    }
  }
  if (command?.status === "ready" && command.intent === "delete_voice_correction") {
    const result = await deleteVoiceCorrectionRule(db, telegramId, command.data.id);
    return { reply: Number(result?.meta?.changes || 0) > 0
      ? (locale === "kk" ? "✅ Түзету ережесі өшірілді." : locale === "en" ? "✅ Correction rule deleted." : "✅ Правило исправления удалено.")
      : (locale === "kk" ? "Мұндай ереже табылмады. Сөздік өзгерген жоқ." : locale === "en" ? "I couldn't find that rule. The dictionary was not changed." : "Такое правило не найдено. Словарь не изменён."),
      keyboard: keyboards.main };
  }
  if (text === voiceInputLabel) {
    return {
      reply: locale === "kk"
        ? "🎙️ Дауыстық көмекші\n\nДауыстық хабарлама жіберу үшін хабарлама енгізетін өрістің жанындағы микрофон белгішесін тап.\n\nЕгер микрофонның орнына камера белгішесі тұрса:\n1. Камера белгішесін бір рет бас — ол микрофонға ауысады.\n2. Микрофон пайда болған соң, оны басып ұстап тұр.\n3. Сөйлеп болған соң, жазбаны жіберу үшін батырманы жібер.\n\nКез келген арнайы пәрмендерді жаттаудың қажеті жоқ — не істеу керегін өз сөзіңмен айт.\n\n🚗 Шығындар\n• «Бүгін жүріс бөлігіне 50 мың теңге жұмсадым».\n• «15 мың теңгеге жанармай құйдым».\n• «20 мыңға қосалқы бөлшек сатып алдым».\n\nБот соманы және сипаттаманы таниды, ал шығын санатын өзің таңдайсың.\n\n🔧 Қызмет көрсету\n• «Бүгін майды ауыстырдым».\n• «Майды 15 мың теңгеге ауыстырдым, келесі ауыстыру 8 мың километрден кейін».\n\n📏 Жүріс\n• «Қазіргі жүріс 320 мың километр».\n\n💡 Маңызды\nОрысша, қазақша немесе ағылшынша сөйлеуге болады. Тіпті тілдерді араластырып айтуға да болады.\n\nТану аяқталған соң, бот мәтінді тексеру үшін көрсетеді:\n• «Жалғастыру» — бәрі дұрыс болса.\n• «Түзету» — бір нәрсені өзгерту керек болса.\n• «Болдырмау» — ойыңнан қайтсаң.\n\nЕгер бот нақтылау сұрағын қойса, оған жауап бер."
        : locale === "en"
          ? "🎙️ Voice assistant\n\nTo send a voice message, find the microphone icon next to the message field.\n\nIf you see a camera icon instead of the microphone:\n1. Tap the camera icon once — it will switch to the microphone.\n2. When the microphone appears, press and hold it.\n3. Say what you need, then release the button to send the recording.\n\nYou don't need to memorize special commands or use exact phrases — just speak naturally.\n\n🚗 Expenses\n• “I spent 50 thousand on suspension work today.”\n• “I filled up for 15 thousand tenge.”\n• “I bought spare parts for 20 thousand.”\n\nThe bot recognizes the amount and description. You choose the expense category yourself.\n\n🔧 Maintenance\n• “I changed the oil today.”\n• “I changed the oil for 15 thousand, and the next change is due in 8 thousand kilometres.”\n\n📏 Mileage\n• “The current mileage is 320 thousand kilometres.”\n\n💡 Good to know\nYou can speak Russian, Kazakh, or English. You can even mix the languages.\n\nAfter transcription, the bot will show the recognized text for you to check:\n• “Continue” — if everything is correct.\n• “Correct” — if something needs changing.\n• “Cancel” — if you change your mind.\n\nIf the bot asks you to clarify something, simply answer its question."
          : "🎙️ Голосовой помощник\n\nЧтобы отправить голосовое сообщение, найди значок микрофона рядом с полем ввода сообщения.\n\nЕсли вместо микрофона видишь значок камеры:\n1. Нажми на значок камеры — он переключится на микрофон.\n2. Когда появится микрофон, нажми и удерживай его.\n3. Произнеси сообщение и отпусти кнопку, чтобы отправить запись.\n\nНе нужно искать специальные команды или говорить определёнными фразами — рассказывай своими словами, как обычно.\n\n🚗 Расходы\n• «Сегодня потратил 50 тысяч на ходовку».\n• «Заправился на 15 тысяч тенге».\n• «Купил запчасти за 20 тысяч».\n\nБот распознает сумму и описание, а категорию расхода ты выберешь сам.\n\n🔧 Обслуживание\n• «Сегодня заменил масло».\n• «Заменил масло за 15 тысяч, следующая замена через 8 тысяч километров».\n\n📏 Пробег\n• «Текущий пробег 320 тысяч километров».\n\n💡 Важно знать\nГоворить можно на русском, казахском или английском языках. Можно даже смешивать их.\n\nПосле распознавания бот покажет текст для проверки:\n• «Продолжить» — если всё распознано правильно.\n• «Исправить» — если нужно что-то изменить.\n• «Отмена» — если передумал.\n\nЕсли бот попросит уточнить информацию, просто ответь на его вопрос.",
      keyboard: keyboards.main
    };
  }
  if (command?.status === "ready" && command.intent === "set_language") {
    return {
      reply: locale === "kk"
        ? "✅ Интерфейс тілі қазақшаға ауыстырылды."
        : locale === "en"
          ? "✅ The interface language has been changed to English."
          : "✅ Язык интерфейса переключён на русский.",
      keyboard: keyboards.main
    };
  }
  if (!command) return null;

  if (command.status === "needs_confirmation") {
    try {
      await saveState("voice_pending_confirmation", {
        intent: command.intent,
        data: command.data,
        operation_key: voiceOperationKey,
        expires_at: Date.now() + 3 * 60 * 1000
      });
    } catch (error) {
      try {
        await releaseVoiceAssistantOperation(db, telegramId, voiceOperationKey);
      } catch (cleanupError) {
        console.error("Failed to release voice receipt after confirmation-state error:", cleanupError instanceof Error ? cleanupError.name : "unknown error");
      }
      throw error;
    }
    if (command.intent === "add_expense") {
      const today = command.data.expense_date || getToday().split("-").reverse().join(".");
      const amount = Number(command.data.amount).toLocaleString(locale === "en" ? "en-US" : "ru-RU");
      const notes = String(command.data.notes || "").trim();
      const details = notes ? (locale === "kk" ? "\nТүсініктеме: " : locale === "en" ? "\nComment: " : "\nКомментарий: ") + notes : "";
      return {
        reply: locale === "kk"
          ? "Шығын анықталды. Сақтау үшін санатты таңдаңыз.\n\nСома: " + amount + " тг\nКүні: " + today + details + "\n\nСанаттар: Жанармай, Қосалқы бөлшектер, Жөндеу, Басқа."
          : locale === "en"
            ? "Expense detected. Choose a category to save it.\n\nAmount: " + amount + " KZT\nDate: " + today + details + "\n\nCategories: Fuel, Parts, Repair, Other."
            : "Распознал расход. Выбери категорию для сохранения.\n\nСумма: " + amount + " тг\nДата: " + today + details + "\n\nКатегории: Топливо, Запчасти, Ремонт, Другое.",
        keyboard: keyboards.expenseCategories || keyboards.expenses
      };
    }
    if (command.intent === "increment_mileage") {
      const distance = Number(command.data.distance_km).toLocaleString(locale === "en" ? "en-US" : "ru-RU");
      return { reply: locale === "kk" ? distance + " км қосайын ба? Растау үшін «Иә», бас тарту үшін «Жоқ»." : locale === "en" ? "Should I add " + distance + " km to the current mileage? Reply “Yes” to confirm or “No” to cancel." : "Добавить " + distance + " км к текущему пробегу? Ответь «Да» для подтверждения или «Нет» для отмены.", keyboard: keyboards.confirmation };
    }
    if (command.intent === "add_maintenance") {
      const costText = command.data.cost === undefined ? (locale === "kk" ? "көрсетілмеген" : locale === "en" ? "not specified" : "не указана") : Number(command.data.cost).toLocaleString("ru-RU") + " тг";
      const intervalText = command.data.interval_km ? (locale === "kk" ? "\nАралық: " : locale === "en" ? "\nInterval: " : "\nИнтервал: ") + Number(command.data.interval_km).toLocaleString("ru-RU") + " км" : "";
      return { reply: locale === "kk" ? "Қызметті жазайын ба?\n\n" + command.data.service_name + "\nҚұны: " + costText + intervalText + "\n\nРастау үшін «Иә», бас тарту үшін «Жоқ»." : locale === "en" ? "Save this maintenance record?\n\n" + command.data.service_name + "\nCost: " + costText + intervalText + "\n\nReply “Yes” to confirm or “No” to cancel." : "Записать обслуживание?\n\n" + command.data.service_name + "\nСтоимость: " + costText + intervalText + "\n\nОтветь «Да» для сохранения или «Нет» для отмены.", keyboard: keyboards.confirmation };
    }
    return {
      reply: locale === "kk"
        ? "Ағымдағы жүрісті " + Number(command.data.mileage).toLocaleString("ru-RU") + " км етіп өзгертейін бе? Бұл бұрынғы көрсеткіштен төмен болса да, жаңа мәнмен алмастырады. Растау үшін «Иә», бас тарту үшін «Жоқ» деп жазыңыз."
        : locale === "en"
          ? "Should I replace the current odometer reading with " + Number(command.data.mileage).toLocaleString("en-US") + " km? This will also allow a lower reading. Reply “Yes” to confirm or “No” to cancel."
          : "Правильно понял? Заменить текущее показание одометра на " + Number(command.data.mileage).toLocaleString("ru-RU") + " км? Даже если оно меньше предыдущего. Ответь «Да» для подтверждения или «Нет» для отмены.",
      keyboard: keyboards.confirmation
    };
  }

  if (command.status === "needs_clarification") {
    const prompts = {
      amount: locale === "kk" ? "сомасын" : locale === "en" ? "the amount" : "сумму",
      category: locale === "kk" ? "санатын" : locale === "en" ? "the category" : "категорию",
      mileage: locale === "kk" ? "жүрісті" : locale === "en" ? "the mileage" : "пробег",
      distance_km: locale === "kk" ? "жол қашықтығын" : locale === "en" ? "the trip distance" : "расстояние поездки",
      interval_km: locale === "kk" ? "ауыстыру аралығын (км)" : locale === "en" ? "the interval in kilometres" : "интервал замены в километрах",
      service_date: locale === "kk" ? "қызмет күнін" : locale === "en" ? "the service date" : "дату обслуживания",
      cost: locale === "kk" ? "құнын" : locale === "en" ? "the cost" : "стоимость",
      title: locale === "kk" ? "атауын" : locale === "en" ? "a title" : "название",
      date: locale === "kk" ? "күнін" : locale === "en" ? "the date" : "дату",
      document_type: locale === "kk" ? "құжат түрін" : locale === "en" ? "the document type" : "тип документа",
      expiry_date: locale === "kk" ? "аяқталу күнін" : locale === "en" ? "the expiry date" : "дату окончания"
    };
    if ((command.missing || []).includes("document_type")) {
      return {
        reply: locale === "kk"
          ? "Қай құжаттың мерзімін сұрап тұрғаныңызды нақтылаңыз: жүргізуші куәлігі, сақтандыру немесе техникалық байқау. Сұрауды толық қайталаңыз."
          : locale === "en"
            ? "Which document do you mean: your driver's license, insurance, or vehicle inspection? Please repeat the full request."
            : "Уточни, пожалуйста, какой документ заканчивается: водительские права, страховка или техосмотр. Повтори запрос полностью.",
        keyboard: keyboards.main
      };
    }
    const missing = (command.missing || []).map((key) => prompts[key] || key);
    return {
      reply: locale === "kk"
        ? "Сөзіңізді түсіндім, бірақ нақтылау керек: " + missing.join(", ") + ". Осы мәліметтерді қосып, команданы толық қайталаңыз."
        : locale === "en"
          ? "I understood the request, but need a little more detail: " + missing.join(", ") + ". Please repeat the full command with those details."
          : "Я понял запрос, но нужно уточнить: " + missing.join(", ") + ". Повтори команду полностью, добавив эти данные.",
      keyboard: keyboards.main
    };
  }
  if (command.status === "not_implemented") {
    return {
      reply: locale === "kk"
        ? "Бұл дауыстық әрекет әлі қосылған жоқ. Ештеңе өзгертілмеді. Әзірге осы бөлімнің батырмаларын пайдаланыңыз."
        : locale === "en"
          ? "This voice action is not connected yet. Nothing was changed. Please use the buttons in this section for now."
          : "Это голосовое действие пока не подключено. Ничего не изменено. Пока воспользуйся кнопками соответствующего раздела.",
      keyboard: keyboards.main
    };
  }
  if (command.status === "unsupported_voice") {
    return {
      reply: locale === "kk"
        ? "Көлікті дауыспен тіркемейміз: маркасы, моделі, жылы және VIN қате танылуы мүмкін. Бұл әрекетті батырмалар арқылы орындаңыз."
        : locale === "en"
          ? "Vehicle registration is not available by voice because the make, model, year and VIN could be misrecognized. Please use the buttons."
          : "Добавление автомобиля голосом пока отключено: марка, модель, год и VIN могут распознаться неверно. Используй для этого кнопки.",
      keyboard: keyboards.vehicles
    };
  }
  if (command.status === "unsupported_mileage_mode") {
    return {
      reply: locale === "kk"
        ? "Қазір дауыспен тек одометрдегі толық жүріс мәнін жаңарта аламын. Жүрген қашықтықты қосу әзірге қолжетімсіз; деректер өзгертілген жоқ."
        : locale === "en"
          ? "For now, voice can set the full current odometer reading only. Adding a trip distance is not enabled yet; nothing was changed."
          : "Пока голосом можно указать только полное текущее показание одометра. Прибавление расстояния поездки ещё не подключено. Данные не изменены.",
      keyboard: keyboards.main
    };
  }
  if (command.status === "requires_manual_flow") {
    return {
      reply: locale === "kk"
        ? "Бұл маңызды әрекетті қауіпсіздік үшін тек батырмалар арқылы орындауға болады."
        : locale === "en"
          ? "For safety, this important action can only be completed through the buttons."
          : "Это важное действие из соображений безопасности можно выполнить только через кнопки.",
      keyboard: keyboards.main
    };
  }
  if (command.status === "unrecognized") {
    return {
      reply: locale === "kk"
        ? "Сұрауды түсінбедім. Мысалы: «Шығын 5000 жанармай», «Жүріс 319740», «Құжаттарды көрсет» деп айтып көріңіз."
        : locale === "en"
          ? "I didn't understand. Try: “Expense 5000 fuel”, “Mileage 319740”, or “Show documents”."
          : "Я пока не понял команду. Попробуй так: «Расход 5000 бензин», «Пробег 319740», «Покажи документы» или «Итоги расходов».",
      keyboard: keyboards.main
    };
  }
  return null;
}
