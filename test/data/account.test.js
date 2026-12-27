import test from "node:test";
import assert from "node:assert/strict";
import { deleteAccountData } from "../../src/data/account.js";

test("account deletion batches the same owned tables and update cleanup in order", async () => {
  const prepared=[];
  let batch;
  const db={
    prepare(sql){return {bind(...values){prepared.push({sql,values});return {sql,values};}};},
    async batch(statements){batch=statements;return [];}
  };
  await deleteAccountData(db,"u1",123,456);
  assert.equal(batch.length,11);
  assert.deepEqual(prepared.map(x=>x.sql.match(/DELETE FROM (\w+)/)[1]),[
    "expenses","maintenance","documents","reminders","vehicle_photos","user_active_vehicle",
    "vehicles","vehicles_old","user_preferences","user_states","processed_updates"
  ]);
  for(let i=0;i<10;i++) assert.deepEqual(prepared[i].values,["u1"]);
  assert.deepEqual(prepared[10].values,["123",456]);
  assert.match(prepared[10].sql,/chat_id = \? AND update_id < \?/);
  assert.equal(prepared.some(x=>/document_history|support_tickets|support_messages|pinned_stats_messages/.test(x.sql)),false);
});
