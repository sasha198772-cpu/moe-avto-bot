import test from "node:test";
import assert from "node:assert/strict";
import { getUserProfileData, countVehicleOwners, getPinnedStatsMessage, savePinnedStatsMessage } from "../../src/data/profile.js";

test("profile query group returns vehicle list and all three owner counts", async () => {
  const calls=[];
  const db={prepare(sql){const call={sql};calls.push(call);return {bind(...values){call.values=values;return {async all(){return {results:[{brand:"Mitsubishi"}]};},async first(){return {total:2};}};},async first(){return {total:5};}};}};
  const result=await getUserProfileData(db,"u1");
  assert.deepEqual(result.vehicles,[{brand:"Mitsubishi"}]);
  assert.deepEqual(result.expenseCount,{total:2});
  assert.deepEqual(result.maintenanceCount,{total:2});
  assert.deepEqual(result.documentCount,{total:2});
  assert.equal(calls.length,4);
  for(const call of calls) assert.deepEqual(call.values,["u1"]);
  assert.match(calls[0].sql,/WHERE telegram_id = \? ORDER BY id/);
});

test("community and pinned message queries retain current identifiers", async () => {
  const calls=[];
  const db={prepare(sql){const call={sql};calls.push(call);return {bind(...values){call.values=values;return {async first(){return {total:5,message_id:11};},async run(){return {success:true};}};},async first(){return {total:5};}};}};
  assert.deepEqual(await countVehicleOwners(db),{total:5});
  assert.deepEqual(await getPinnedStatsMessage(db,123),{total:5,message_id:11});
  await savePinnedStatsMessage(db,123,123,11);
  assert.equal(calls[0].sql,"SELECT COUNT(DISTINCT telegram_id) AS total FROM vehicles WHERE telegram_id IS NOT NULL");
  assert.deepEqual(calls[1].values,["123"]);
  assert.deepEqual(calls[2].values,["123","123",11]);
  assert.match(calls[2].sql,/ON CONFLICT\(telegram_id\) DO UPDATE/);
});
