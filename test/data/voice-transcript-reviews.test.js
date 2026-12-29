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
  const expected = { transcript: "Пробег 320000", awaiting_correction: 0, voice_file_unique_id: "voice-file-1", created_at_epoch: 999 };
  const db = mockDb(expected);
  assert.equal(await getVoiceTranscriptReview(db, "123", 1000 * 1000), expected);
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
  const expected = { transcript: "Пробег 320000", awaiting_correction: 1, voice_file_unique_id: "voice-file-1", created_at_epoch: 4999, voice_busy: 0 };
  const db = mockDb(expected);
  assert.equal(await getVoiceAssistantInboxState(db, "123", 5000000), expected);
  assert.equal(db.calls.length, 1);
  assert.match(db.calls[0].sql, /voice_transcript_reviews/);
  assert.match(db.calls[0].sql, /voice_processing_locks/);
  assert.match(db.calls[0].sql, /expires_at > \?/);
  assert.deepEqual(db.calls[0].values, ["123", "123", "123", "123", "123", 5000000]);
});

test("expired voice transcript review is deleted and never returned", async () => {
  const calls = [];
  const db = {
    calls,
    prepare(sql) {
      const call = { sql };
      calls.push(call);
      return { bind(...values) { call.values = values; return {
        async first() { return { transcript: "old transcript", awaiting_correction: 0, voice_file_unique_id: "old-file", created_at_epoch: 100 }; },
        async run() { call.ran = true; return { success: true }; }
      }; } };
    }
  };
  assert.equal(await getVoiceTranscriptReview(db, "123", 1000 * 1000), null);
  assert.equal(calls.length, 2);
  assert.match(calls[1].sql, /DELETE FROM voice_transcript_reviews/);
  assert.deepEqual(calls[1].values, ["123"]);
  assert.equal(calls[1].ran, true);
});

test("expired inbox transcript is cleared while the active lock state is preserved", async () => {
  const calls = [];
  const db = {
    calls,
    prepare(sql) {
      const call = { sql };
      calls.push(call);
      return { bind(...values) { call.values = values; return {
        async first() { return { transcript: "old transcript", awaiting_correction: 0, voice_file_unique_id: "old-file", created_at_epoch: 100, voice_busy: 1 }; },
        async run() { call.ran = true; return { success: true }; }
      }; } };
    }
  };
  const result = await getVoiceAssistantInboxState(db, "123", 1000 * 1000);
  assert.deepEqual(result, { voice_busy: 1 });
  assert.equal(calls.length, 2);
  assert.match(calls[1].sql, /DELETE FROM voice_transcript_reviews/);
});
