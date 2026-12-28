import test from "node:test";
import assert from "node:assert/strict";
import {
  isVoiceOperationApplied,
  createVoiceExpenseOnce,
  updateVoiceMileageOnce
} from "../../src/data/voice-operation-receipts.js";

function mockBatchDb(results = []) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const call = { sql };
      calls.push(call);
      return {
        bind(...values) {
          call.values = values;
          return call;
        }
      };
    },
    async batch(statements) {
      calls.push({ batch: statements });
      return results;
    }
  };
}

test("applied voice operation lookup is scoped to the owner, key and retention window", async () => {
  let captured;
  const db = {
    prepare(sql) {
      return { bind(...values) { captured = { sql, values }; return { async first() { return { applied: 1 }; } }; } };
    }
  };
  assert.equal(await isVoiceOperationApplied(db, "123", "voice-file-abc"), true);
  assert.match(captured.sql, /telegram_id = \? AND operation_key = \?/);
  assert.match(captured.sql, /created_at >= datetime\('now', '-30 days'\)/);
  assert.deepEqual(captured.values, ["123", "voice-file-abc"]);
});

test("voice expense write uses an atomic receipt-gated insert", async () => {
  const db = mockBatchDb([{}, {}, { meta: { changes: 1 } }, { meta: { changes: 1 } }]);
  const result = await createVoiceExpenseOnce(db, "123", 7, {
    category: "Fuel", expense_date: "29.12.2026", amount: 15000, notes: ""
  }, "voice-file-abc", 901);
  assert.equal(result.applied, true);
  const batch = db.calls.at(-1).batch;
  assert.equal(batch.length, 4);
  assert.match(batch[1].sql, /INSERT OR IGNORE INTO voice_operation_receipts/);
  assert.match(batch[2].sql, /INSERT OR IGNORE INTO expenses/);
  assert.match(batch[2].sql, /EXISTS \(SELECT 1 FROM voice_operation_receipts/);
  assert.match(batch[3].sql, /status = 'applied'.*EXISTS/);
  assert.deepEqual(batch[2].values, ["123", 7, "Fuel", "29.12.2026", 15000, "", 901, "123", "voice-file-abc"]);
});

test("voice mileage write is receipt-gated and duplicate batches report no application", async () => {
  const db = mockBatchDb([{}, {}, { meta: { changes: 0 } }, { meta: { changes: 0 } }]);
  const result = await updateVoiceMileageOnce(db, "123", 7, 320000, "voice-file-abc");
  assert.equal(result.applied, false);
  const batch = db.calls.at(-1).batch;
  assert.match(batch[2].sql, /UPDATE vehicles SET mileage/);
  assert.match(batch[2].sql, /EXISTS \(SELECT 1 FROM voice_operation_receipts/);
  assert.deepEqual(batch[2].values, [320000, 7, "123", "123", "voice-file-abc"]);
});
