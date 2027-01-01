import test from "node:test";
import assert from "node:assert/strict";
import {
  listOilChangeSettingsForVehicle,
  upsertOilChangeSettings,
  deleteOilChangeSettings,
  listOilChangesDueForNotification,
  markOilChangeSettingNotified
} from "../../src/data/oil-change-settings.js";

test("oil settings are listed for the exact owner and vehicle", async () => {
  let captured;
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          captured = { sql, values };
          return { async all() { return { results: [{ oil_type: "engine" }, { oil_type: "transmission" }] }; } };
        }
      };
    }
  };
  const result = await listOilChangeSettingsForVehicle(db, 14, "owner-1");
  assert.deepEqual(captured.values, [14, "owner-1"]);
  assert.match(captured.sql, /vehicle_id = \? AND telegram_id = \?/);
  assert.deepEqual(result.map((item) => item.oil_type), ["engine", "transmission"]);
});

test("oil settings upsert one selected type without touching the other", async () => {
  let captured;
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          captured = { sql, values };
          return { async run() { return { success: true }; } };
        }
      };
    }
  };
  await upsertOilChangeSettings(db, "owner-1", 14, {
    oilType: "transmission",
    lastOilChangeDate: "01.01.2027",
    lastOilChangeMileage: 320000,
    intervalKm: 40000,
    notes: "ATF"
  });
  assert.match(captured.sql, /ON CONFLICT\(telegram_id, vehicle_id, oil_type\) DO UPDATE/);
  assert.deepEqual(captured.values, ["owner-1", 14, "transmission", "01.01.2027", 320000, 40000, "ATF"]);
});

test("oil deletion is scoped to one type and one owner/vehicle", async () => {
  let captured;
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          captured = { sql, values };
          return { async run() { return { success: true }; } };
        }
      };
    }
  };
  await deleteOilChangeSettings(db, "owner-1", 14, "engine");
  assert.match(captured.sql, /telegram_id = \? AND vehicle_id = \? AND oil_type = \?/);
  assert.deepEqual(captured.values, ["owner-1", 14, "engine"]);
});

test("due oil reminders are calculated independently against the owning vehicle", async () => {
  let captured;
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          captured = { sql, values };
          return { async all() { return { results: [{ oil_type: "transmission" }] }; } };
        }
      };
    }
  };
  const result = await listOilChangesDueForNotification(db);
  assert.match(captured.sql, /v\.mileage >= o\.last_change_mileage \+ o\.interval_km - 500/);
  assert.match(captured.sql, /v\.telegram_id = o\.telegram_id/);
  assert.deepEqual(captured.values, []);
  assert.equal(result[0].oil_type, "transmission");
});

test("oil reminder sent flag is scoped to its exact record", async () => {
  let captured;
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          captured = { sql, values };
          return { async run() { return { success: true }; } };
        }
      };
    }
  };
  await markOilChangeSettingNotified(db, { id: 8, telegram_id: "owner-1", vehicle_id: 14 });
  assert.match(captured.sql, /WHERE id = \? AND telegram_id = \? AND vehicle_id = \?/);
  assert.deepEqual(captured.values, [8, "owner-1", 14]);
});
