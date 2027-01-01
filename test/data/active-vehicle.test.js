import test from "node:test";
import assert from "node:assert/strict";
import { getActiveVehicle } from "../../src/data/active-vehicle.js";

function createDb({ active = null, first = null } = {}) {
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
            async first() {
              call.method = "first";
              return call.sql.startsWith("SELECT v.id") ? active : first;
            },
            async run() {
              call.method = "run";
              return { success: true };
            }
          };
        }
      };
    }
  };
}

test("returns the valid active vehicle without changing the active link", async () => {
  const active = { id: 7, brand: "Mitsubishi", model: "Pajero", mileage: 319740 };
  const db = createDb({ active });

  assert.equal(await getActiveVehicle(db, "telegram-123"), active);
  assert.equal(db.calls.length, 1);
  assert.equal(
    db.calls[0].sql,
    "SELECT v.id, v.brand, v.model, v.year, v.engine, v.engine_volume, v.mileage, v.vin FROM user_active_vehicle a JOIN vehicles v ON v.id = a.vehicle_id AND v.telegram_id = a.telegram_id WHERE a.telegram_id = ?"
  );
  assert.deepEqual(db.calls[0].values, ["telegram-123"]);
});

test("selects and activates the first vehicle when no valid active link exists", async () => {
  const first = { id: 11, brand: "Toyota", model: "RAV4", mileage: 120000 };
  const db = createDb({ first });

  assert.equal(await getActiveVehicle(db, "telegram-456"), first);
  assert.equal(db.calls.length, 3);
  assert.deepEqual(db.calls.map(({ sql }) => sql), [
    "SELECT v.id, v.brand, v.model, v.year, v.engine, v.engine_volume, v.mileage, v.vin FROM user_active_vehicle a JOIN vehicles v ON v.id = a.vehicle_id AND v.telegram_id = a.telegram_id WHERE a.telegram_id = ?",
    "SELECT id, brand, model, year, engine, engine_volume, mileage, vin FROM vehicles WHERE telegram_id = ? ORDER BY id LIMIT 1",
    "INSERT INTO user_active_vehicle (telegram_id, vehicle_id) VALUES (?, ?) ON CONFLICT(telegram_id) DO UPDATE SET vehicle_id = excluded.vehicle_id"
  ]);
  assert.deepEqual(db.calls[1].values, ["telegram-456"]);
  assert.deepEqual(db.calls[2].values, ["telegram-456", 11]);
});

test("returns null when the user has no valid active or owned vehicle", async () => {
  const db = createDb();

  assert.equal(await getActiveVehicle(db, "telegram-789"), null);
  assert.equal(db.calls.length, 2);
  assert.equal(db.calls[1].sql, "SELECT id, brand, model, year, engine, engine_volume, mileage, vin FROM vehicles WHERE telegram_id = ? ORDER BY id LIMIT 1");
});

test("propagates database errors instead of silently selecting another vehicle", async () => {
  const expected = new Error("D1 unavailable");
  const db = {
    prepare() {
      return {
        bind() {
          return { async first() { throw expected; } };
        }
      };
    }
  };

  await assert.rejects(getActiveVehicle(db, "telegram-123"), (error) => error === expected);
});
