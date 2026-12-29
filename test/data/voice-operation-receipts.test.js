import test from "node:test";
import assert from "node:assert/strict";
import {
  isVoiceOperationApplied,
  markVoiceInputAccepted,
  releaseVoiceInputReceipt,
  createVoiceExpenseOnce,
  updateVoiceMileageOnce,
  incrementVoiceMileageOnce,
  createVoiceMaintenanceOnce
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
          call.run = async () => ({ success: true });
          return call;
        },
        async first() { return null; },
        async run() { return { success: true }; }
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

test("accepted voice input can be marked and later released when the user cancels", async () => {
  const db = mockBatchDb();
  await markVoiceInputAccepted(db, "123", "voice-file-abc");
  await releaseVoiceInputReceipt(db, "123", "voice-file-abc");
  assert.match(db.calls[0].sql, /VALUES \(\?, \?, 'input', NULL, 'applied'\)/);
  assert.deepEqual(db.calls[0].values, ["123", "voice-file-abc"]);
  assert.match(db.calls[1].sql, /operation_type = 'input' AND status = 'applied'/);
  assert.deepEqual(db.calls[1].values, ["123", "voice-file-abc"]);
});

test("voice expense write converts accepted input receipt and inserts atomically", async () => {
  const db = mockBatchDb([{}, {}, { meta: { changes: 1 } }, { meta: { changes: 1 } }, { meta: { changes: 1 } }]);
  const result = await createVoiceExpenseOnce(db, "123", 7, {
    category: "Fuel", expense_date: "29.12.2026", amount: 15000, notes: ""
  }, "voice-file-abc", 901);
  assert.equal(result.applied, true);
  const batch = db.calls.at(-1).batch;
  assert.equal(batch.length, 5);
  assert.match(batch[1].sql, /INSERT OR IGNORE INTO voice_operation_receipts/);
  assert.match(batch[2].sql, /operation_type = 'input'/);
  assert.match(batch[3].sql, /INSERT OR IGNORE INTO expenses/);
  assert.match(batch[3].sql, /EXISTS \(SELECT 1 FROM voice_operation_receipts/);
  assert.match(batch[4].sql, /status = 'applied'.*EXISTS/);
  assert.deepEqual(batch[3].values, ["123", 7, "Fuel", "29.12.2026", 15000, "", 901, "123", "voice-file-abc"]);
});

test("voice mileage write is monotonic and does not apply a duplicate receipt", async () => {
  const db = mockBatchDb([{}, {}, { meta: { changes: 0 } }, { meta: { changes: 0 } }, { meta: { changes: 0 } }, { meta: { changes: 0 } }]);
  const result = await updateVoiceMileageOnce(db, "123", 7, 320000, "voice-file-abc");
  assert.equal(result.applied, false);
  assert.equal(result.reason, "already_applied");
  const batch = db.calls.at(-1).batch;
  assert.equal(batch.length, 6);
  assert.match(batch[2].sql, /operation_type = 'input'/);
  assert.match(batch[3].sql, /UPDATE vehicles SET mileage/);
  assert.match(batch[3].sql, /CAST\(COALESCE\(mileage, 0\) AS INTEGER\) <= \?/);
  assert.deepEqual(batch[3].values, [320000, 7, "123", 320000, "123", "voice-file-abc"]);
  assert.match(batch[4].sql, /CAST\(COALESCE\(mileage, 0\) AS INTEGER\) = \?/);
  assert.match(batch[5].sql, /status = 'pending'/);
});

test("voice mileage write returns a lower-than-current result and removes the pending receipt", async () => {
  const db = mockBatchDb([{}, {}, { meta: { changes: 1 } }, { meta: { changes: 0 } }, { meta: { changes: 0 } }, { meta: { changes: 1 } }]);
  db.prepare = function(sql) {
    const call = { sql };
    this.calls.push(call);
    return { bind(...values) { call.values = values; return { async first() { return { mileage: 320000 }; }, run: async () => ({ success: true }) }; } };
  };
  const result = await updateVoiceMileageOnce(db, "123", 7, 319000, "voice-file-xyz");
  assert.equal(result.applied, false);
  assert.equal(result.reason, "lower_than_current");
  assert.equal(result.currentMileage, 320000);
  assert.match(db.calls.at(-1).sql, /SELECT mileage FROM vehicles/);
});

test("expired voice operation identifiers are physically removed after 30 days", async () => {
  let captured;
  const db = {
    prepare(sql) {
      return { sql, async run() { captured = sql; return { success: true }; } };
    }
  };
  const { cleanupExpiredVoiceOperationReceipts } = await import("../../src/data/voice-operation-receipts.js");
  await cleanupExpiredVoiceOperationReceipts(db);
  assert.match(captured, /DELETE FROM voice_operation_receipts WHERE created_at < datetime\('now', '-30 days'\)/);
});

test("voice trip distance is added once to the current mileage", async () => {
  const db = mockBatchDb([{}, {}, { meta: { changes: 1 } }, { meta: { changes: 1 } }, { meta: { changes: 1 } }]);
  db.prepare = function(sql) {
    const call = { sql };
    this.calls.push(call);
    return { sql, bind(...values) { call.values = values; return { sql, values, async first() { return { mileage: 320090 }; }, run: async () => ({ success: true }) }; } };
  };
  const result = await incrementVoiceMileageOnce(db, "123", 7, 350, "voice-trip-1");
  assert.equal(result.applied, true);
  assert.equal(result.mileage, 320090);
  const batch = db.calls.find(call => call.batch).batch;
  assert.match(batch[3].sql, /SET mileage = CAST\(COALESCE\(mileage, 0\) AS INTEGER\) \+ \?/);
  assert.deepEqual(batch[3].values, [350, 7, "123", "123", "voice-trip-1"]);
});

test("voice maintenance is inserted once and can store a null cost", async () => {
  const db = mockBatchDb([{}, {}, {}, { meta: { changes: 1 } }, { meta: { changes: 1 } }, { meta: { changes: 1 } }]);
  const result = await createVoiceMaintenanceOnce(db, "123", 7, {
    service_name: "Замена масла", service_date: "29.12.2026", mileage: 319740, cost: null, notes: "", interval_km: 8000
  }, "voice-maintenance-1", 902);
  assert.equal(result.applied, true);
  const batch = db.calls.find(call => call.batch).batch;
  assert.match(batch[3].sql, /INSERT OR IGNORE INTO maintenance/);
  assert.equal(batch[3].values[5], null);
  assert.match(batch[4].sql, /UPDATE vehicles SET oil_change_mileage/);
});
