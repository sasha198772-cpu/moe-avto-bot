import test from "node:test";
import assert from "node:assert/strict";
import {
  prepareVoiceMessage,
  parseVoiceAssistantCommand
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
              if (sql.includes("SELECT transcript, awaiting_correction")) return review;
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

test("voice command parsing stays behind the coordinator boundary", () => {
  assert.equal(parseVoiceAssistantCommand(null, "ru"), null);
  assert.equal(parseVoiceAssistantCommand("Пробег 320000", "ru", true), null);
  assert.equal(parseVoiceAssistantCommand("Пробег 320000", "ru").intent, "update_mileage");
});
