import test from "node:test";
import assert from "node:assert/strict";
import {
  claimProcessedUpdate,
  getProcessedUpdateResponse,
  saveProcessedUpdateResponse,
  releaseProcessedUpdateClaim,
  cleanupExpiredProcessedUpdates
} from "../../src/data/processed-updates.js";

test("processed update claim preserves insert-or-ignore idempotency", async () => {
  let call;
  const db={prepare(sql){return {bind(...values){call={sql,values};return {async run(){return {meta:{changes:0}};}};}};}};
  const result=await claimProcessedUpdate(db,123);
  assert.deepEqual(result,{meta:{changes:0}});
  assert.equal(call.sql,"INSERT OR IGNORE INTO processed_updates (update_id) VALUES (?)");
  assert.deepEqual(call.values,[123]);
});

test("cached response lookup and persistence keep the webhook cache contract", async () => {
  const calls=[];
  const cached={chat_id:"123",response_text:"hello",response_markup:"{}",processed_at:"2026-12-27 12:00:00"};
  const db={prepare(sql){const call={sql};calls.push(call);return {bind(...values){call.values=values;return {async first(){return cached;},async run(){return {success:true};}};}};}};
  assert.equal(await getProcessedUpdateResponse(db,123),cached);
  await saveProcessedUpdateResponse(db,123,"response","markup",456);
  assert.deepEqual(calls.map(call=>call.values),[[123],["123","response","markup",456]]);
  assert.match(calls[0].sql,/response_text, response_markup, processed_at/);
  assert.match(calls[1].sql,/SET chat_id = \?, response_text = \?, response_markup = \?/);
});

test("failed update cleanup deletes only the matching update claim", async () => {
  let call;
  const db={prepare(sql){return {bind(...values){call={sql,values};return {async run(){return {success:true};}};}};}};
  await releaseProcessedUpdateClaim(db,789);
  assert.equal(call.sql,"DELETE FROM processed_updates WHERE update_id = ?");
  assert.deepEqual(call.values,[789]);
});

test("processed update cleanup retains the 30-day retention predicate", async () => {
  let sql;
  const db={prepare(value){sql=value;return {async run(){return {success:true};}};}};
  await cleanupExpiredProcessedUpdates(db);
  assert.equal(sql,"DELETE FROM processed_updates WHERE processed_at < datetime('now', '-30 days')");
});
