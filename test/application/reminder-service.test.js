import test from "node:test";
import assert from "node:assert/strict";
import { createReminderForUser } from "../../src/application/reminder-service.js";
import { getKazakhstanToday } from "../../src/domain/dates.js";

test("reminder application use case validates title and ISO calendar date", async () => {
  let calls=0;
  const db={prepare(sql){return {bind(){calls++;return {async run(){return {success:true};}};}};}};
  await createReminderForUser(db,"u1",9,"Oil change","2027-01-01",10);
  assert.equal(calls,1);
  for(const [title,date] of [
    ["","2027-01-01"],
    ["x".repeat(121),"2027-01-01"],
    ["Oil change","2027-02-30"],
    ["Oil change","01.01.2027"],
    ["Oil change","2000-01-01"]
  ]) {
    await assert.rejects(createReminderForUser(db,"u1",9,title,date,10));
  }
  assert.equal(calls,1);
});

test("reminder application use case allows today's date and preserves scope", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async run(){return {success:true};}};}};}};
  const today=getKazakhstanToday();
  await createReminderForUser(db,"owner-1",17,"Inspection",today,88);
  assert.deepEqual(captured.values,["owner-1",17,"Inspection",today,88]);
});
