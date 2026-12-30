import test from "node:test";
import assert from "node:assert/strict";
import {
  prepareVoiceMessage,
  parseVoiceAssistantCommand,
  handleVoiceAssistantConfirmation,
  buildVoiceAssistantResponse,
  handleVoiceCorrectionOffer
} from "../../src/telegram/voice-assistant.js";

function createDb({ review = null, applied = null, userState = null } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const statement = { sql, values: [] };
      calls.push(statement);
      return {
        bind(...values) {
          statement.values = values;
          return {
            async first() {
              if (sql.includes("AS voice_busy")) return { ...(review || {}), created_at_epoch: Math.floor(Date.now() / 1000), voice_busy: 0 };
              if (sql.includes("SELECT transcript, awaiting_correction")) return review ? { ...review, created_at_epoch: Math.floor(Date.now() / 1000) } : null;
              if (sql.includes("SELECT 1 AS applied")) return applied;
              if (sql.includes("SELECT step, data FROM user_states")) return userState;
              if (sql.includes("SELECT 1 AS active")) return null;
              return null;
            },
            async run() {
              if (sql.includes("INSERT INTO voice_processing_locks")) return { meta: { changes: 1 } };
              return { success: true, meta: { changes: 1 } };
            }
          };
        }
      };
    }
  };
}

test("voice coordinator does not alter ordinary text messages", async () => {
  const db = createDb();
  const result = await prepareVoiceMessage({
    db, telegramId: "123", updateId: 1,
    message: { text: "Привет" }, locale: "ru"
  });
  assert.equal(result.rawText, "Привет");
  assert.equal(result.voiceBusy, false);
  assert.equal(result.voiceTranscript, null);
  assert.equal(result.lockToken, null);
});

test("voice transcription auto-detects the spoken language independently of the interface locale", async () => {
  const db = createDb();
  let transcriptionOptions;
  const result = await prepareVoiceMessage({
    db, telegramId: "123", updateId: 5,
    message: { voice: { file_id: "file", file_unique_id: "unique-new", duration: 4 } },
    locale: "ru", botToken: "token", ai: {},
    transcribeVoice: async options => {
      transcriptionOptions = options;
      return "Жүріс 320000";
    }
  });
  assert.equal(transcriptionOptions.language, undefined);
  assert.equal(result.voiceReviewStarted, true);
  assert.equal(result.voiceReviewTranscript, "Жүріс 320000");
  assert.equal(result.voiceOperationKey, "unique-new");
});

test("voice coordinator rejects forwarded recordings without transcribing or locking", async () => {
  const db = createDb();
  let transcriptions = 0;
  const result = await prepareVoiceMessage({
    db, telegramId: "123", updateId: 11,
    message: {
      voice: { file_id: "file", file_unique_id: "forwarded", duration: 4 },
      forward_origin: { type: "user", sender_user: { id: 456 } }
    },
    locale: "ru", botToken: "token", ai: {},
    transcribeVoice: async () => { transcriptions += 1; return "Пробег 320000"; }
  });
  assert.match(result.voiceInputError, /Пересланные/);
  assert.equal(transcriptions, 0);
  assert.equal(result.lockToken, null);
  assert.equal(db.calls.length, 0);
});

test("voice input errors are localized to the selected interface language", async () => {
  const expected = {
    ru: "Голосовое сообщение слишком длинное",
    kk: "Дауыстық хабарлама тым ұзақ",
    en: "The voice message is too long"
  };
  for (const locale of ["ru", "kk", "en"]) {
    const result = await prepareVoiceMessage({
      db: createDb(), telegramId: "123", updateId: 55,
      message: { voice: { file_id: "file", file_unique_id: "unique-" + locale, duration: 4 } },
      locale, botToken: "token", ai: {},
      transcribeVoice: async () => { throw Object.assign(new Error("internal details"), { code: "TOO_LONG" }); }
    });
    assert.match(result.voiceInputError, new RegExp(expected[locale]));
    assert.doesNotMatch(result.voiceInputError, /internal details/);
  }
});

test("voice coordinator rejects a previously accepted Telegram file without transcribing again", async () => {
  const db = createDb({ applied: { applied: 1 } });
  let transcriptions = 0;
  const result = await prepareVoiceMessage({
    db, telegramId: "123", updateId: 2,
    message: { voice: { file_id: "file", file_unique_id: "unique", duration: 4 } },
    locale: "ru", botToken: "token", ai: {},
    transcribeVoice: async () => { transcriptions += 1; return "Пробег 320000"; }
  });
  assert.equal(result.voiceDuplicate, true);
  assert.equal(transcriptions, 0);
  assert.equal(result.lockToken, "2");
});

test("voice coordinator resumes the reviewed transcript after Continue", async () => {
  const db = createDb({ review: {
    transcript: "Пробег 320000",
    awaiting_correction: 0,
    voice_file_unique_id: "unique"
  } });
  const result = await prepareVoiceMessage({
    db, telegramId: "123", updateId: 3,
    message: { text: "Продолжить" }, locale: "ru"
  });
  assert.equal(result.voiceTranscript, "Пробег 320000");
  assert.equal(result.rawText, "Пробег 320000");
  assert.equal(result.voiceOperationKey, "unique");
  assert.ok(db.calls.some(call => call.sql.includes("INSERT OR IGNORE INTO voice_operation_receipts")));
  assert.ok(db.calls.some(call => call.sql.includes("DELETE FROM voice_transcript_reviews")));
});

test("cancelling a transcript review clears it without accepting or applying the voice input", async () => {
  const db = createDb({ review: {
    transcript: "Потратил 5000 на бензин",
    awaiting_correction: 0,
    voice_file_unique_id: "voice-review-cancel"
  } });
  const result = await prepareVoiceMessage({
    db, telegramId: "123", updateId: 31,
    message: { text: "Отмена" }, locale: "ru"
  });
  assert.equal(result.voiceReviewCancelled, true);
  assert.equal(result.rawText, "");
  assert.equal(result.voiceTranscript, null);
  assert.ok(db.calls.some(call => call.sql.includes("DELETE FROM voice_transcript_reviews")));
  assert.equal(db.calls.some(call => call.sql.includes("INSERT OR IGNORE INTO voice_operation_receipts")), false);
});

test("voice coordinator releases its lease when setup fails after acquisition", async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() {
              if (sql.includes("SELECT step, data FROM user_states")) throw new Error("simulated state read failure");
              return null;
            },
            async run() {
              calls.push({ sql, values });
              return { meta: { changes: 1 } };
            }
          };
        }
      };
    }
  };
  await assert.rejects(prepareVoiceMessage({
    db, telegramId: "123", updateId: 4,
    message: { voice: { file_id: "file", file_unique_id: "unique", duration: 4 } },
    locale: "ru", botToken: "token", ai: {}
  }), /simulated state read failure/);
  assert.ok(calls.some(call => call.sql.includes("INSERT INTO voice_processing_locks")));
  assert.ok(calls.some(call => call.sql.includes("DELETE FROM voice_processing_locks")));
});

test("voice confirmation expiry clears state and does not write data", async () => {
  const db = createDb();
  let writes = 0;
  const result = await handleVoiceAssistantConfirmation({
    db, telegramId: "123", chatId: 123, vehicleId: 7,
    data: { intent: "add_expense", expires_at: 1, operation_key: "voice-id" },
    text: "Да", locale: "ru", updateId: 6, botToken: "token",
    categoryLabels: {}, keyboards: { main: "main", vehicles: "vehicles", expenses: "expenses" },
    createExpense: async () => { writes += 1; return { applied: true }; }
  });
  assert.equal(result.keyboard, "main");
  assert.match(result.reply, /истекло/);
  assert.equal(writes, 0);
});

test("voice confirmation cancellation releases the pending receipt and never writes data", async () => {
  const db = createDb();
  let writes = 0;
  const result = await handleVoiceAssistantConfirmation({
    db, telegramId: "123", chatId: 123, vehicleId: 7,
    data: {
      intent: "add_expense",
      data: { category: "fuel", amount: 15000 },
      operation_key: "voice-cancelled",
      expires_at: Date.now() + 180000
    },
    text: "Отмена", locale: "ru", updateId: 61, botToken: "token",
    categoryLabels: {}, keyboards: { main: "main", vehicles: "vehicles", expenses: "expenses" },
    createExpense: async () => { writes += 1; return { applied: true }; }
  });
  assert.match(result.reply, /Ничего не сохранено/);
  assert.equal(result.keyboard, "main");
  assert.equal(writes, 0);
  assert.ok(db.calls.some(call => call.sql.includes("DELETE FROM voice_operation_receipts")));
  assert.ok(db.calls.some(call => call.sql.includes("DELETE FROM user_states")));
});

test("voice expense confirmation delegates the write and clears the pending state", async () => {
  const db = createDb();
  let writeArgs;
  const result = await handleVoiceAssistantConfirmation({
    db, telegramId: "123", chatId: 123, vehicleId: 7,
    data: {
      intent: "add_expense",
      data: { category: "fuel", amount: 15000, notes: "заправка" },
      operation_key: "voice-id",
      expires_at: Date.now() + 180000
    },
    text: "⛽ Топливо", locale: "ru", updateId: 7, botToken: "token",
    categoryLabels: { fuel: "⛽ Топливо" },
    keyboards: { main: "main", vehicles: "vehicles", expenses: "expenses" },
    getToday: () => "2026-12-28",
    createExpense: async (...args) => { writeArgs = args; return { applied: true }; }
  });
  assert.equal(result.keyboard, "expenses");
  assert.match(result.reply, /15.000/);
  assert.equal(writeArgs[0], db);
  assert.equal(writeArgs[1], "123");
  assert.equal(writeArgs[2], 7);
  assert.equal(writeArgs[3].amount, 15000);
  assert.equal(writeArgs[3].notes, "заправка");
  assert.equal(writeArgs[4], "voice-id");
  assert.ok(db.calls.some(call => call.sql.includes("DELETE FROM user_states")));
});

test("voice mileage confirmation delegates the update without changing reminder behavior", async () => {
  const db = createDb();
  let mileageArgs;
  const result = await handleVoiceAssistantConfirmation({
    db, telegramId: "123", chatId: 123, vehicleId: 7,
    data: {
      intent: "update_mileage",
      data: { mileage: 320000 },
      operation_key: "voice-mileage",
      expires_at: Date.now() + 180000
    },
    text: "Да", locale: "en", updateId: 8, botToken: "token",
    categoryLabels: {},
    keyboards: { main: "main", vehicles: "vehicles", expenses: "expenses" },
    updateMileage: async (...args) => { mileageArgs = args; return { applied: true }; },
    getOilSettings: async () => null
  });
  assert.equal(result.keyboard, "main");
  assert.match(result.reply, /320,000 km/);
  assert.equal(mileageArgs[3], 320000);
  assert.equal(mileageArgs[4], "voice-mileage");
});

test("voice mileage confirmation accepts a lower odometer reading after explicit confirmation", async () => {
  const db = createDb();
  let updatedMileage;
  const result = await handleVoiceAssistantConfirmation({
    db, telegramId: "123", chatId: 123, vehicleId: 7,
    data: {
      intent: "update_mileage",
      data: { mileage: 319000 },
      operation_key: "voice-mileage-lower",
      expires_at: Date.now() + 180000
    },
    text: "Да", locale: "ru", updateId: 9, botToken: "token",
    categoryLabels: {},
    keyboards: { main: "main", vehicles: "vehicles", expenses: "expenses" },
    updateMileage: async (...args) => { updatedMileage = args[3]; return { applied: true }; },
    getOilSettings: async () => null
  });
  assert.equal(updatedMileage, 319000);
  assert.match(result.reply, /319.000/);
  assert.match(result.reply, /обновлён/);
  assert.equal(result.keyboard, "main");
});

test("voice response builder confirms a direct language switch in the selected language", async () => {
  const result = await buildVoiceAssistantResponse({
    context: {},
    command: { intent: "set_language", status: "ready", data: { language: "en" } },
    text: "Switch language to English",
    locale: "en",
    voiceInputLabel: "🎤 Voice assistant",
    keyboards: { main: "main", review: "review", vehicles: "vehicles", confirmation: "confirm" },
    categoryLabels: {}, saveState: async () => {}
  });
  assert.match(result.reply, /changed to English/);
  assert.equal(result.keyboard, "main");
});

test("voice response builder returns null for ordinary non-voice messages", async () => {
  const result = await buildVoiceAssistantResponse({
    context: {}, command: null, text: "Открыть профиль", locale: "ru",
    voiceInputLabel: "🎙️ Голосовой ввод",
    keyboards: { main: "main", review: "review", vehicles: "vehicles", confirmation: "confirm" },
    categoryLabels: {}, saveState: async () => {}
  });
  assert.equal(result, null);
});

test("voice response builder releases the accepted file receipt if saving confirmation state fails", async () => {
  const db = createDb();
  const resultError = new Error("state save failed");
  await assert.rejects(buildVoiceAssistantResponse({
    context: { voiceOperationKey: "voice-file-failed" },
    command: {
      intent: "add_expense",
      status: "needs_confirmation",
      data: { category: "fuel", amount: 15000 }
    },
    text: "Заправка 15000",
    locale: "ru",
    voiceInputLabel: "🎙️ Голосовой ввод",
    categoryLabels: { fuel: "⛽ Топливо" },
    keyboards: { main: "main", review: "review", vehicles: "vehicles", confirmation: "confirm" },
    saveState: async () => { throw resultError; },
    db,
    telegramId: "123",
    getToday: () => "2026-12-28"
  }), /state save failed/);
  assert.ok(db.calls.some(call => call.sql.includes("DELETE FROM voice_operation_receipts")));
});

test("voice response builder creates a localized expense confirmation card", async () => {
  let saved;
  const result = await buildVoiceAssistantResponse({
    context: { voiceOperationKey: "voice-file-123" },
    command: {
      intent: "add_expense",
      status: "needs_confirmation",
      data: { category: "fuel", amount: 15000 }
    },
    text: "Заправка 15000",
    locale: "ru",
    voiceInputLabel: "🎙️ Голосовой ввод",
    categoryLabels: { fuel: "⛽ Топливо" },
    keyboards: { main: "main", review: "review", vehicles: "vehicles", confirmation: "confirm", expenseCategories: "expense-categories" },
    saveState: async (...args) => { saved = args; },
    getToday: () => "2026-12-28"
  });
  assert.equal(result.keyboard, "expense-categories");
  assert.match(result.reply, /15.000/);
  assert.match(result.reply, /выбери категорию/i);
  assert.equal(saved[0], "voice_pending_confirmation");
  assert.equal(saved[1].operation_key, "voice-file-123");
  assert.equal(saved[1].expires_at > Date.now(), true);
});

test("voice expense confirmation card displays the parsed spoken date", async () => {
  const result = await buildVoiceAssistantResponse({
    context: { voiceOperationKey: "voice-date-1" },
    command: {
      intent: "add_expense",
      status: "needs_confirmation",
      data: { category: "fuel", amount: 15000, expense_date: "27.12.2026" }
    },
    text: "Вчера потратил 15 тысяч на бензин",
    locale: "ru",
    voiceInputLabel: "🎤 Голосовой помощник",
    categoryLabels: { fuel: "⛽ Топливо" },
    keyboards: { main: "main", review: "review", vehicles: "vehicles", confirmation: "confirm" },
    saveState: async () => {},
    getToday: () => "2026-12-28"
  });
  assert.match(result.reply, /Дата: 27\.12\.2026/);
  assert.doesNotMatch(result.reply, /Дата: 28\.12\.2026/);
});

test("confirmed voice expense persists the spoken date instead of replacing it with today", async () => {
  const db = createDb();
  let savedExpense;
  await handleVoiceAssistantConfirmation({
    db, telegramId: "123", chatId: 123, vehicleId: 7,
    data: {
      intent: "add_expense",
      data: { category: "fuel", amount: 15000, expense_date: "27.12.2026" },
      operation_key: "voice-date-write",
      expires_at: Date.now() + 180000
    },
    text: "⛽ Топливо", locale: "ru", updateId: 88, botToken: "token",
    categoryLabels: { fuel: "⛽ Топливо" },
    keyboards: { main: "main", vehicles: "vehicles", expenses: "expenses" },
    getToday: () => "2026-12-28",
    createExpense: async (...args) => { savedExpense = args[3]; return { applied: true }; }
  });
  assert.equal(savedExpense.expense_date, "27.12.2026");
});

test("voice response builder explains that unfinished intents are not active", async () => {
  const result = await buildVoiceAssistantResponse({
    context: {},
    command: { intent: "add_maintenance", status: "not_implemented" },
    text: "Запиши замену масла",
    locale: "ru",
    voiceInputLabel: "🎙️ Голосовой ввод",
    keyboards: { main: "main", review: "review", vehicles: "vehicles", confirmation: "confirm" },
    categoryLabels: {}, saveState: async () => {}
  });
  assert.match(result.reply, /пока не подключено/);
  assert.equal(result.keyboard, "main");
});

test("voice response builder clearly blocks unsupported incremental mileage", async () => {
  const result = await buildVoiceAssistantResponse({
    context: {},
    command: { intent: "increment_mileage", status: "unsupported_mileage_mode" },
    text: "Прибавь к пробегу 500 км",
    locale: "ru",
    voiceInputLabel: "🎙️ Голосовой ввод",
    keyboards: { main: "main", review: "review", vehicles: "vehicles", confirmation: "confirm" },
    categoryLabels: {}, saveState: async () => {}
  });
  assert.match(result.reply, /Прибавление расстояния поездки ещё не подключено/);
  assert.equal(result.keyboard, "main");
});

test("voice command parsing stays behind the coordinator boundary", () => {
  assert.equal(parseVoiceAssistantCommand(null, "ru"), null);
  assert.equal(parseVoiceAssistantCommand("Пробег 320000", "ru", true), null);
  assert.equal(parseVoiceAssistantCommand("Пробег 320000", "ru").intent, "update_mileage");
});

 
test("corrected transcript proposes saving only a single changed word", async () => {
  const db = createDb({ review: {
    transcript: "Добавь расход 5000 gazo",
    awaiting_correction: 1,
    voice_file_unique_id: "voice-correction-1"
  } });
  const result = await prepareVoiceMessage({
    db, telegramId: "123", updateId: 901,
    message: { text: "Добавь расход 5000 бензин" }, locale: "ru"
  });
  assert.deepEqual(result.voiceCorrectionCandidate, { from_word: "gazo", to_word: "бензин" });
  assert.equal(result.voiceTranscript, "Добавь расход 5000 бензин");
});

test("voice correction offer requires explicit Yes before saving", async () => {
  const db = createDb();
  const result = await handleVoiceCorrectionOffer({
    db, telegramId: "123",
    data: { from_word: "gazo", to_word: "бензин" },
    text: "Да", locale: "ru",
    keyboards: { main: "main", correctionOffer: "offer" }
  });
  assert.match(result.reply, /Правило сохранено/);
  assert.ok(db.calls.some(call => call.sql.includes("INSERT INTO voice_correction_dictionary")));
  assert.ok(db.calls.some(call => call.sql.includes("DELETE FROM user_states")));
});

test("declining a voice correction offer never writes a dictionary rule", async () => {
  const db = createDb();
  const result = await handleVoiceCorrectionOffer({
    db, telegramId: "123",
    data: { from_word: "gazo", to_word: "бензин" },
    text: "Нет", locale: "ru",
    keyboards: { main: "main", correctionOffer: "offer" }
  });
  assert.match(result.reply, /правило не сохранено/);
  assert.equal(db.calls.some(call => call.sql.includes("INSERT INTO voice_correction_dictionary")), false);
});

test("a second voice note cannot replace an unfinished transcript review", async () => {
  const db = createDb({ review: {
    transcript: "Пробег 320000",
    awaiting_correction: 0,
    voice_file_unique_id: "first-voice"
  } });
  let transcriptions = 0;
  const context = await prepareVoiceMessage({
    db, telegramId: "123", updateId: 902,
    message: { voice: { file_id: "second-file", file_unique_id: "second-voice", duration: 3 } },
    locale: "ru", botToken: "token", ai: {},
    transcribeVoice: async () => {
      transcriptions += 1;
      return "Добавь расход 15000";
    }
  });

  assert.equal(transcriptions, 0);
  assert.equal(context.voiceReviewPrompt, true);
  assert.equal(context.voiceReviewStarted, false);
  assert.equal(context.voiceReviewTranscript, "Пробег 320000");
  assert.equal(context.voiceOperationKey, "first-voice");

  const response = await buildVoiceAssistantResponse({
    context,
    command: null,
    text: "",
    locale: "ru",
    voiceInputLabel: "🎙️ Голосовой помощник",
    keyboards: { main: "main", review: "review", vehicles: "vehicles", confirmation: "confirm" },
    categoryLabels: {},
    saveState: async () => {}
  });
  assert.match(response.reply, /Сначала проверь распознанный текст/);
  assert.equal(response.keyboard, "review");
});

test("voice correction dictionary list renders real line breaks", async () => {
  const db = {
    prepare() {
      return {
        bind() {
          return {
            async all() {
              return { results: [{ id: 1, from_word: "gazo", to_word: "бензин" }] };
            }
          };
        }
      };
    }
  };
  const result = await buildVoiceAssistantResponse({
    context: {},
    command: { intent: "list_voice_corrections", status: "ready" },
    text: "Покажи словарь исправлений",
    locale: "ru",
    voiceInputLabel: "🎤 Голосовой помощник",
    keyboards: { main: "main" },
    categoryLabels: {},
    db,
    telegramId: "123"
  });
  assert.match(result.reply, /\n\n/);
  assert.doesNotMatch(result.reply, /\\n/);
});

test("voice trip-distance confirmation applies an atomic mileage increment", async () => {
  const db = createDb();
  let args;
  const result = await handleVoiceAssistantConfirmation({
    db, telegramId: "123", chatId: 123, vehicleId: 7,
    data: {
      intent: "increment_mileage",
      data: { distance_km: 350 },
      operation_key: "voice-trip-distance",
      expires_at: Date.now() + 180000
    },
    text: "Да", locale: "ru", updateId: 901, botToken: "token",
    categoryLabels: {},
    keyboards: { main: "main", vehicles: "vehicles", expenses: "expenses" },
    incrementMileage: async (...values) => { args = values; return { applied: true, mileage: 320090 }; },
    getOilSettings: async () => null
  });
  assert.equal(args[1], "123");
  assert.equal(args[2], 7);
  assert.equal(args[3], 350);
  assert.equal(args[4], "voice-trip-distance");
  assert.match(result.reply, /Добавил 350 км/);
  assert.match(result.reply, /320.090 км/);
});

test("voice maintenance confirmation stores a service with optional cost and oil interval", async () => {
  const db = createDb();
  let args;
  const result = await handleVoiceAssistantConfirmation({
    db, telegramId: "123", chatId: 123, vehicleId: 7,
    data: {
      intent: "add_maintenance",
      data: { service_name: "Замена масла", service_date: "29.12.2026", interval_km: 8000 },
      operation_key: "voice-oil-service",
      expires_at: Date.now() + 180000
    },
    text: "Да", locale: "ru", updateId: 902, botToken: "token",
    categoryLabels: {},
    keyboards: { main: "main", vehicles: "vehicles", expenses: "expenses" },
    getVehicleMileage: async () => ({ mileage: 319740 }),
    createMaintenance: async (...values) => { args = values; return { applied: true }; }
  });
  assert.equal(args[1], "123");
  assert.equal(args[2], 7);
  assert.equal(args[3].mileage, 319740);
  assert.equal(args[3].cost, null);
  assert.equal(args[3].interval_km, 8000);
  assert.equal(args[4], "voice-oil-service");
  assert.equal(args[5], 902);
  assert.match(result.reply, /Пробег: 319.740 км/);
  assert.match(result.reply, /Следующая замена масла: 327.740 км/);
  assert.doesNotMatch(result.reply, /Стоимость:/);
});

test("voice response asks the user to name the document for an incomplete expiry question", async () => {
  for (const [locale, expected] of [
    ["ru", /водительские права, страховка или техосмотр/],
    ["kk", /жүргізуші куәлігі, сақтандыру немесе техникалық байқау/],
    ["en", /driver's license, insurance, or vehicle inspection/]
  ]) {
    const result = await buildVoiceAssistantResponse({
      context: {},
      command: { intent: "document_expiry", status: "needs_clarification", missing: ["document_type"] },
      text: "Expiry date", locale,
      voiceInputLabel: "Voice", keyboards: { main: "main" }, categoryLabels: {}, saveState: async () => {}
    });
    assert.match(result.reply, expected);
    assert.equal(result.keyboard, "main");
  }
});


test("lower mileage replacement confirmation is explicit in Russian, Kazakh and English", async () => {
  const expected = {
    ru: /Даже если оно меньше предыдущего/,
    kk: /төмен болса да/,
    en: /allow a lower reading/
  };
  for (const locale of ["ru", "kk", "en"]) {
    const result = await buildVoiceAssistantResponse({
      context: {},
      command: { intent: "update_mileage", status: "needs_confirmation", data: { mileage: 319000 } },
      text: "update mileage",
      locale,
      voiceInputLabel: "🎤 Voice assistant",
      keyboards: { main: "main", review: "review", vehicles: "vehicles", confirmation: "confirm" },
      categoryLabels: {},
      saveState: async () => {}
    });
    assert.match(result.reply, expected[locale]);
    assert.equal(result.keyboard, "confirm");
  }
});
