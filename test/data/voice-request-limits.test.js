import test from "node:test";
import assert from "node:assert/strict";
import { consumeVoiceRequestLimit } from "../../src/data/voice-request-limits.js";

function mockDb(changes) {
  let captured;
  return {
    get captured() { return captured; },
    prepare(sql) {
      return {
        bind(...values) {
          captured = { sql, values };
          return { async run() { return { meta: { changes } }; } };
        }
      };
    }
  };
}

test("allows a request and atomically increments a rolling five-minute counter", async () => {
  const db = mockDb(1);
  assert.equal(await consumeVoiceRequestLimit(db, "123", 600000, 10, 300000), true);
  assert.match(db.captured.sql, /ON CONFLICT\(telegram_id\) DO UPDATE/);
  assert.match(db.captured.sql, /request_count < \?/);
  assert.deepEqual(db.captured.values, ["123", 600000, 300000, 300000, 300000, 10]);
});

test("rejects a request when the ten-request window is exhausted", async () => {
  const db = mockDb(0);
  assert.equal(await consumeVoiceRequestLimit(db, "123", 600000, 10, 300000), false);
});
