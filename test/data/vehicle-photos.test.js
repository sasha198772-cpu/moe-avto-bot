import test from "node:test";
import assert from "node:assert/strict";
import { saveVehiclePhotoForOwner, getVehiclePhotoForOwner, deleteVehiclePhotoForOwner } from "../../src/data/vehicle-photos.js";

test("saveVehiclePhotoForOwner verifies vehicle ownership before upsert", async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      const call = { sql };
      calls.push(call);
      return { bind(...values) {
        call.values = values;
        return {
          async first() { return { id: 9 }; },
          async run() { return { success: true }; }
        };
      } };
    }
  };

  assert.equal(await saveVehiclePhotoForOwner(db, 9, "owner-1", "telegram-file-id"), true);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].values, [9, "owner-1"]);
  assert.match(calls[0].sql, /WHERE id = \? AND telegram_id = \?/);
  assert.deepEqual(calls[1].values, [9, "owner-1", "telegram-file-id"]);
});

test("saveVehiclePhotoForOwner refuses a vehicle belonging to another user", async () => {
  const calls = [];
  const db = { prepare(sql) { calls.push(sql); return { bind: () => ({ async first() { return null; }, async run() { throw new Error("must not write"); } }) }; } };
  assert.equal(await saveVehiclePhotoForOwner(db, 9, "owner-1", "file"), false);
  assert.equal(calls.length, 1);
});

test("vehicle photo reads and deletes are owner-scoped", async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      const call = { sql };
      calls.push(call);
      return { bind(...values) {
        call.values = values;
        return { async first() { return { file_id: "file" }; }, async run() { return { meta: { changes: 1 } }; } };
      } };
    }
  };
  assert.deepEqual(await getVehiclePhotoForOwner(db, 9, "owner-1"), { file_id: "file" });
  await deleteVehiclePhotoForOwner(db, 9, "owner-1");
  assert.deepEqual(calls.map(call => call.values), [[9, "owner-1"], [9, "owner-1"]]);
  for (const call of calls) assert.match(call.sql, /vehicle_id = \? AND telegram_id = \?/);
});
