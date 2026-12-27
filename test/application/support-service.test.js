import test from "node:test";
import assert from "node:assert/strict";
import { getUserSupportHistory, getAdminSupportHistory } from "../../src/application/support-service.js";

test("user support history never reads messages for a ticket not owned and open", async () => {
  const calls=[];
  const db={prepare(sql){calls.push(sql);return {bind(...values){return {async first(){return null;},async all(){return {results:[]};}};}};}};
  assert.equal(await getUserSupportHistory(db,42,"owner-1",8),null);
  assert.equal(calls.length,1);
  assert.match(calls[0],/user_telegram_id = \? AND status = 'open'/);
});

test("user support history returns messages only after owner and status verification", async () => {
  const calls=[];
  const db={prepare(sql){const call={sql};calls.push(call);return {bind(...values){call.values=values;return {async first(){return {id:42};},async all(){return {results:[{sender_type:"user",message_text:"Help"}]};}};}};}};
  const result=await getUserSupportHistory(db,42,"owner-1",8);
  assert.deepEqual(result,{ticket:{id:42},messages:[{sender_type:"user",message_text:"Help"}]});
  assert.deepEqual(calls.map(x=>x.values),[[42,"owner-1"],[42,8]]);
});

test("admin history retains the requested bounded repository limit", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async all(){return {results:[]};}};}};}};
  assert.deepEqual(await getAdminSupportHistory(db,42,12),[]);
  assert.deepEqual(captured.values,[42,12]);
});
