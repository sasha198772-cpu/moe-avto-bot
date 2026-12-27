import test from "node:test";
import assert from "node:assert/strict";
import {
  getLatestMaintenanceForVehicle,
  listMaintenanceHistory,
  getMaintenanceTotals,
  createMaintenanceRecord
} from "../../src/data/maintenance.js";

test("maintenance latest/history/totals remain owner and vehicle scoped", async () => {
  const calls=[];
  const db={prepare(sql){const call={sql};calls.push(call);return {bind(...values){call.values=values;return {async first(){return {record_count:2,total_cost:500,paid_count:1};},async all(){return {results:[]};}};}};}};
  await getLatestMaintenanceForVehicle(db,"u1",9);
  await listMaintenanceHistory(db,"u1",9);
  assert.deepEqual(await getMaintenanceTotals(db,"u1",9),{record_count:2,total_cost:500,paid_count:1});
  assert.deepEqual(calls.map(c=>c.values),[["u1",9],["u1",9],["u1",9]]);
  assert.match(calls[0].sql,/ORDER BY id DESC LIMIT 1/);
  assert.match(calls[1].sql,/ORDER BY id DESC LIMIT 20/);
  for(const call of calls) assert.match(call.sql,/telegram_id = \? AND vehicle_id = \?/);
});

test("maintenance insert preserves duplicate update protection and all fields", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async run(){return {success:true};}};}};}};
  const record={service_name:"Oil change",service_date:"21.12.2026",mileage:319000,cost:0,notes:"free"};
  await createMaintenanceRecord(db,"u1",9,record,555);
  assert.match(captured.sql,/INSERT OR IGNORE INTO maintenance/);
  assert.match(captured.sql,/telegram_update_id/);
  assert.deepEqual(captured.values,["u1",9,"Oil change","21.12.2026",319000,0,"free",555]);
});
