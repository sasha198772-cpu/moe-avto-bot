import test from "node:test";
import assert from "node:assert/strict";
import { listVehiclesForUser, setActiveVehicleForUser, getVehicleCardForUser, getVehicleForDeletion, updateVehicleMileage, getOilChangeSettings, markOilChangeNotified, updateLastOilChangeMileage, updateOilChangeInterval, createVehicleForUser, updateVehicleForUser, deleteVehicleAndRelatedRecords, listVehiclesForDeletion, getLastOilChangeMileage } from "../../src/data/vehicles.js";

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


test("vehicle detail and deletion lookups are owner-scoped", async () => {
  const expected = { id: 7, brand: "Mitsubishi" };
  const calls = [];
  const db = {
    prepare(sql) {
      const call = { sql };
      calls.push(call);
      return { bind(...values) { call.values = values; return { async first() { return expected; } }; } };
    }
  };

  assert.equal(await getVehicleCardForUser(db, 7, "owner-1"), expected);
  assert.equal(await getVehicleForDeletion(db, 7, "owner-1"), expected);
  assert.equal(calls[0].values[0], 7);
  assert.equal(calls[0].values[1], "owner-1");
  assert.equal(calls[1].values[0], 7);
  assert.equal(calls[1].values[1], "owner-1");
  assert.match(calls[0].sql, /WHERE id = \? AND telegram_id = \?/);
  assert.match(calls[1].sql, /WHERE id = \? AND telegram_id = \?/);
});

test("mileage and oil operations retain owner filters and exact bindings", async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      const call = { sql };
      calls.push(call);
      return { bind(...values) {
        call.values = values;
        return {
          async run() { return { success: true }; },
          async first() { return { oil_change_mileage: 1000, oil_change_interval_km: 5000, oil_change_notified: 0 }; }
        };
      } };
    }
  };

  await updateVehicleMileage(db, 320000, 7, "owner-1");
  await getOilChangeSettings(db, 7, "owner-1");
  await markOilChangeNotified(db, 7, "owner-1");
  await updateLastOilChangeMileage(db, 319000, 7, "owner-1");
  await updateOilChangeInterval(db, 8000, 7, "owner-1");

  assert.deepEqual(calls.map(call => call.values), [
    [320000, 7, "owner-1"],
    [7, "owner-1"],
    [7, "owner-1"],
    [319000, 7, "owner-1"],
    [8000, 7, "owner-1"]
  ]);
  for (const call of calls) assert.match(call.sql, /WHERE id = \? AND telegram_id = \?/);
});

test("createVehicleForUser inserts vehicle and activates the returned ID", async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      const call = { sql };
      calls.push(call);
      return { bind(...values) {
        call.values = values;
        return { async run() {
          return calls.length === 1 ? { meta: { last_row_id: 42 } } : { success: true };
        } };
      } };
    }
  };
  const vehicle = { brand: "Mitsubishi", model: "Pajero", year: 1996, engine: "Diesel", engine_volume: 2.8, mileage: 319740, vin: "FRAME-123" };
  const result = await createVehicleForUser(db, "owner-1", vehicle);

  assert.equal(result.vehicleId, 42);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].values, ["owner-1", "Mitsubishi", "Pajero", 1996, "Diesel", 2.8, 319740, "FRAME-123"]);
  assert.deepEqual(calls[1].values, ["owner-1", 42]);
});

test("createVehicleForUser does not activate a vehicle when D1 returns no inserted ID", async () => {
  let calls = 0;
  const db = { prepare: () => ({ bind: () => ({ async run() { calls++; return { meta: {} }; } }) }) };
  const result = await createVehicleForUser(db, "owner-1", {});
  assert.equal(result.vehicleId, undefined);
  assert.equal(calls, 1);
});

test("updateVehicleForUser includes both vehicle ID and owner ID", async () => {
  let captured;
  const db = { prepare(sql) { return { bind(...values) { captured = { sql, values }; return { async run() { return { meta: { changes: 1 } }; } }; } }; } };
  const vehicle = { brand: "Mitsubishi", model: "Pajero", year: 1996, engine: "Diesel", engine_volume: 2.8, mileage: 319740, vin: "FRAME-123" };
  await updateVehicleForUser(db, "owner-1", 42, vehicle);
  assert.deepEqual(captured.values, ["Mitsubishi", "Pajero", 1996, "Diesel", 2.8, 319740, "FRAME-123", 42, "owner-1"]);
  assert.match(captured.sql, /WHERE id = \? AND telegram_id = \?/);
});


test("vehicle deletion refuses a foreign vehicle without executing the batch", async () => {
  const calls=[];
  const db={prepare(sql){calls.push(sql);return {bind(...values){return {async first(){return null;},async run(){throw new Error("must not write");}};}};},async batch(){throw new Error("must not batch");}};
  const result=await deleteVehicleAndRelatedRecords(db,7,"owner-1");
  assert.deepEqual(result,{deleted:false,nextVehicle:null});
  assert.equal(calls.length,1);
  assert.match(calls[0],/WHERE id = \? AND telegram_id = \?/);
});

test("vehicle deletion batches related data in legacy order and reselects active vehicle", async () => {
  const calls=[];
  const batches=[];
  const db={
    prepare(sql){const call={sql};calls.push(call);return {bind(...values){call.values=values;return {sql,async first(){if(sql.includes("SELECT id FROM vehicles WHERE id"))return {id:7};if(sql.includes("SELECT vehicle_id"))return {vehicle_id:7};if(sql.includes("SELECT id FROM vehicles WHERE telegram_id"))return {id:8};return null;},async run(){return {success:true};}};}};},
    async batch(statements){batches.push(statements);return [];}
  };
  const result=await deleteVehicleAndRelatedRecords(db,7,"owner-1");
  assert.equal(result.deleted,true);
  assert.equal(result.wasActive,true);
  assert.deepEqual(result.nextVehicle,{id:8});
  assert.equal(batches.length,1);
  assert.equal(batches[0].length,7);
  assert.deepEqual(batches[0].map(x=>x.sql.match(/DELETE FROM (\w+)/)[1]),["expenses","maintenance","reminders","documents","vehicle_photos","user_active_vehicle","vehicles"]);
  assert.deepEqual(calls.slice(0,2).map(x=>x.values),[[7,"owner-1"],["owner-1"]]);
  assert.deepEqual(calls[9].values,["owner-1"]);
  assert.deepEqual(calls[10].values,["owner-1",8]);
});

test("deleting a non-active vehicle does not change the active link", async () => {
  const calls=[];
  let batchCount=0;
  const db={
    prepare(sql){const call={sql};calls.push(call);return {bind(...values){call.values=values;return {sql,async first(){if(sql.includes("SELECT id FROM vehicles WHERE id"))return {id:7};if(sql.includes("SELECT vehicle_id"))return {vehicle_id:6};return null;},async run(){return {success:true};}};}};},
    async batch(){batchCount++;return [];}
  };
  const result=await deleteVehicleAndRelatedRecords(db,7,"owner-1");
  assert.equal(result.deleted,true);
  assert.equal(result.wasActive,false);
  assert.equal(result.nextVehicle,null);
  assert.equal(batchCount,1);
  assert.equal(calls.length,9);
});


test("vehicle deletion list is owner-scoped and ordered", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async all(){return {results:[{id:1}]};}};}};}};
  assert.deepEqual(await listVehiclesForDeletion(db,"owner-1"),[{id:1}]);
  assert.deepEqual(captured.values,["owner-1"]);
  assert.match(captured.sql,/WHERE telegram_id = \? ORDER BY id/);
});

test("last oil change mileage lookup includes the owner ID", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async first(){return {oil_change_mileage:319000};}};}};}};
  assert.deepEqual(await getLastOilChangeMileage(db,7,"owner-1"),{oil_change_mileage:319000});
  assert.deepEqual(captured.values,[7,"owner-1"]);
  assert.match(captured.sql,/WHERE id = \? AND telegram_id = \?/);
});
