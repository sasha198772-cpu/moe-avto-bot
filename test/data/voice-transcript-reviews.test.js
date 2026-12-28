import test from "node:test";
import assert from "node:assert/strict";
import {
  getVoiceTranscriptReview,
  getVoiceAssistantInboxState,
  saveVoiceTranscriptReview,
  setVoiceTranscriptReviewCorrection,
  clearVoiceTranscriptReview
} from "../../src/data/voice-transcript-reviews.js";

function mockDb(result = null) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const call = { sql };
      calls.push(call);
      return {
        bind(...values) {
          call.values = values;
          return {
            async first() { return result; },
            async run() { call.ran = true; return { success: true }; }
          };
        }
      };
    }
  };
}

test("voice transcript review is isolated by Telegram user", async () => {
  const expected = { transcript: "Пробег 320000", awaiting_correction: 0, voice_file_unique_id: "voice-file-1" };
  const db = mockDb(expected);
  assert.equal(await getVoiceTranscriptReview(db, "123"), expected);
  assert.match(db.calls[0].sql, /WHERE telegram_id = \?/);
  assert.deepEqual(db.calls[0].values, ["123"]);
});

test("saving a transcript replaces only that user's temporary review", async () => {
  const db = mockDb();
  await saveVoiceTranscriptReview(db, "123", "Пробег 320000", "voice-file-1");
  assert.match(db.calls[0].sql, /ON CONFLICT\(telegram_id\) DO UPDATE/);
  assert.deepEqual(db.calls[0].values, ["123", "Пробег 320000", "voice-file-1"]);
  assert.equal(db.calls[0].ran, true);
});

test("correction mode and clearing target only the requested user", async () => {
  const db = mockDb();
  await setVoiceTranscriptReviewCorrection(db, "123");
  await clearVoiceTranscriptReview(db, "456");
  assert.match(db.calls[0].sql, /awaiting_correction = 1/);
  assert.deepEqual(db.calls[0].values, ["123"]);
  assert.match(db.calls[1].sql, /DELETE FROM voice_transcript_reviews/);
  assert.deepEqual(db.calls[1].values, ["456"]);
});


test("ordinary message inbox state combines transcript and lock checks into one D1 read", async () => {
  const expected = { transcript: "Пробег 320000", awaiting_correction: 1, voice_file_unique_id: "voice-file-1", voice_busy: 0 };
  const db = mockDb(expected);
  assert.equal(await getVoiceAssistantInboxState(db, "123", 5000), expected);
  assert.equal(db.calls.length, 1);
  assert.match(db.calls[0].sql, /voice_transcript_reviews/);
  assert.match(db.calls[0].sql, /voice_processing_locks/);
  assert.match(db.calls[0].sql, /expires_at > \?/);
  assert.deepEqual(db.calls[0].values, ["123", "123", "123", "123", 5000]);
});
