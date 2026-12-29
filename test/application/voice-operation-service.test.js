import test from "node:test";
import assert from "node:assert/strict";
import {
  createVoiceExpenseOnceForUser,
  updateVoiceMileageOnceForUser,
  incrementVoiceMileageOnceForUser,
  createVoiceMaintenanceOnceForUser
} from "../../src/application/voice-operation-service.js";

function dbStub() {
  return {
    prepare(sql) {
      return { sql, bind(...values) { return { sql, values, async first() { return { mileage: 320090 }; } }; } };
    },
    async batch() {
      return [{}, {}, {}, { meta: { changes: 1 } }, { meta: { changes: 1 } }, { meta: { changes: 1 } }];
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

test("voice mileage increment service validates positive distances", async () => {
  const db = dbStub();
  const result = await incrementVoiceMileageOnceForUser(db, "123", 7, 350, "file-id");
  assert.equal(result.applied, true);
  await assert.rejects(incrementVoiceMileageOnceForUser(db, "123", 7, 0, "file-id"));
  await assert.rejects(incrementVoiceMileageOnceForUser(db, "123", 7, -1, "file-id"));
  await assert.rejects(incrementVoiceMileageOnceForUser(db, "123", 7, 350, ""));
});

test("voice maintenance service validates date and mileage", async () => {
  const db = dbStub();
  const valid = { service_name: "Замена масла", service_date: "29.12.2026", mileage: 319740, cost: null, interval_km: 8000 };
  const result = await createVoiceMaintenanceOnceForUser(db, "123", 7, valid, "file-id", 901);
  assert.equal(result.applied, true);
  await assert.rejects(createVoiceMaintenanceOnceForUser(db, "123", 7, { ...valid, service_date: "31.02.2026" }, "file-id", 901));
  await assert.rejects(createVoiceMaintenanceOnceForUser(db, "123", 7, { ...valid, mileage: -1 }, "file-id", 901));
  await assert.rejects(createVoiceMaintenanceOnceForUser(db, "123", 7, valid, "", 901));
});
