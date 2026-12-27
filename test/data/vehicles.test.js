import test from "node:test";
import assert from "node:assert/strict";
import { listVehiclesForUser, setActiveVehicleForUser } from "../../src/data/vehicles.js";

test("listVehiclesForUser returns only rows from the requested owner query", async () => {
  const rows = [{ id: 1, brand: "Mitsubishi", model: "Pajero" }];
  const calls = [];
  const db = {
    prepare(sql) {
      calls.push({ sql });
      return {
        bind(...values) {
          calls[0].values = values;
          return { async all() { calls[0].read = true; return { results: rows }; } };
        }
      };
    }
  };

  assert.equal(await listVehiclesForUser(db, "telegram-123"), rows);
  assert.equal(calls[0].sql, "SELECT id, brand, model FROM vehicles WHERE telegram_id = ? ORDER BY id");
  assert.deepEqual(calls[0].values, ["telegram-123"]);
  assert.equal(calls[0].read, true);
});

test("listVehiclesForUser returns an empty list when D1 has no results array", async () => {
  const db = { prepare: () => ({ bind: () => ({ async all() { return {}; } }) }) };
  assert.deepEqual(await listVehiclesForUser(db, "telegram-123"), []);
});

test("setActiveVehicleForUser verifies ownership before updating the active link", async () => {
  const vehicle = { id: 7, brand: "Mitsubishi", model: "Pajero" };
  const calls = [];
  const db = {
    prepare(sql) {
      const call = { sql };
      calls.push(call);
      return {
        bind(...values) {
          call.values = values;
          return {
            async first() { call.method = "first"; return vehicle; },
            async run() { call.method = "run"; return { success: true }; }
          };
        }
      };
    }
  };

  assert.equal(await setActiveVehicleForUser(db, "telegram-123", 7), vehicle);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].sql, "SELECT id, brand, model FROM vehicles WHERE id = ? AND telegram_id = ?");
  assert.deepEqual(calls[0].values, [7, "telegram-123"]);
  assert.equal(calls[1].sql, "INSERT INTO user_active_vehicle (telegram_id, vehicle_id) VALUES (?, ?) ON CONFLICT(telegram_id) DO UPDATE SET vehicle_id = excluded.vehicle_id");
  assert.deepEqual(calls[1].values, ["telegram-123", 7]);
});

test("setActiveVehicleForUser does not update the active link for a foreign or missing vehicle", async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      calls.push({ sql });
      return {
        bind(...values) {
          calls[0].values = values;
          return { async first() { return null; }, async run() { throw new Error("must not run"); } };
        }
      };
    }
  };

  assert.equal(await setActiveVehicleForUser(db, "telegram-123", 999), null);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].sql, "SELECT id, brand, model FROM vehicles WHERE id = ? AND telegram_id = ?");
  assert.deepEqual(calls[0].values, [999, "telegram-123"]);
});

test("setActiveVehicleForUser propagates database errors", async () => {
  const expected = new Error("D1 unavailable");
  const db = { prepare: () => ({ bind: () => ({ async first() { throw expected; } }) }) };
  await assert.rejects(setActiveVehicleForUser(db, "telegram-123", 7), (error) => error === expected);
});
