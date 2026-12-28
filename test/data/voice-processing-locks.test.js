import test from "node:test";
import assert from "node:assert/strict";
import { acquireVoiceProcessingLock, releaseVoiceProcessingLock } from "../../src/data/voice-processing-locks.js";

function mockDb(changes) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const call = { sql };
      calls.push(call);
      return {
        bind(...values) {
          call.values = values;
          return { async run() { return { meta: { changes } }; } };
        }
      };
    }
  };
}

test("voice lock acquisition is an atomic per-user lease", async () => {
  const db = mockDb(1);
  assert.equal(await acquireVoiceProcessingLock(db, "123", "update-1", 1000, 180000), true);
  assert.match(db.calls[0].sql, /ON CONFLICT\(telegram_id\) DO UPDATE/);
  assert.match(db.calls[0].sql, /expires_at <= \?/);
  assert.deepEqual(db.calls[0].values, ["123", "update-1", 181000, 1000]);
});

test("a user cannot acquire a lock while another lease is active", async () => {
  const db = mockDb(0);
  assert.equal(await acquireVoiceProcessingLock(db, "123", "update-2", 2000, 180000), false);
});

test("lock release is scoped to both user and lease token", async () => {
  const db = mockDb(1);
  await releaseVoiceProcessingLock(db, "123", "update-1");
  assert.match(db.calls[0].sql, /WHERE telegram_id = \? AND token = \?/);
  assert.deepEqual(db.calls[0].values, ["123", "update-1"]);
});

test("active lock lookup checks only a non-expired lease for the user", async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      calls.push({ sql });
      return { bind(...values) { calls[0].values = values; return { async first() { return { active: 1 }; } }; } };
    }
  };
  const { hasActiveVoiceProcessingLock } = await import("../../src/data/voice-processing-locks.js");
  assert.equal(await hasActiveVoiceProcessingLock(db, "789", 5000), true);
  assert.match(calls[0].sql, /expires_at > \?/);
  assert.deepEqual(calls[0].values, ["789", 5000]);
});
