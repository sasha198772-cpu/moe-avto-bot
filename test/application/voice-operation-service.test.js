import test from "node:test";
import assert from "node:assert/strict";
import {
  createVoiceExpenseOnceForUser,
  updateVoiceMileageOnceForUser
} from "../../src/application/voice-operation-service.js";

function dbStub() {
  return {
    prepare(sql) {
      return { sql, bind(...values) { return { sql, values }; } };
    },
    async batch() {
      return [{}, {}, {}, { meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  };
}

test("voice expense service validates values and idempotency context", async () => {
  const valid = { category: "Fuel", expense_date: "29.12.2026", amount: 15000, notes: "" };
  const db = dbStub();
  const result = await createVoiceExpenseOnceForUser(db, "123", 7, valid, "file-id", 900);
  assert.equal(result.applied, true);
  await assert.rejects(createVoiceExpenseOnceForUser(db, "123", 7, { ...valid, amount: 0 }, "file-id", 900));
  await assert.rejects(createVoiceExpenseOnceForUser(db, "123", 7, { ...valid, expense_date: "31.02.2026" }, "file-id", 900));
  await assert.rejects(createVoiceExpenseOnceForUser(db, "123", 7, valid, "", 900));
});

test("voice mileage service rejects invalid values before persistence", async () => {
  const db = dbStub();
  const result = await updateVoiceMileageOnceForUser(db, "123", 7, 320000, "file-id");
  assert.equal(result.applied, true);
  await assert.rejects(updateVoiceMileageOnceForUser(db, "123", 7, -1, "file-id"));
  await assert.rejects(updateVoiceMileageOnceForUser(db, "123", 7, 320000, ""));
});
