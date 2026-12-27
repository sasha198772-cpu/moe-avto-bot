import test from "node:test";
import assert from "node:assert/strict";
import { listUpcomingReminders, createReminder } from "../../src/data/reminders.js";

test("upcoming reminder list keeps owner, vehicle, Kazakhstan date offset, ordering and limit", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async all(){return {results:[{title:"Oil",reminder_date:"2027-01-01"}]};}};}};}};
  assert.deepEqual(await listUpcomingReminders(db,"u1",9),[{title:"Oil",reminder_date:"2027-01-01"}]);
  assert.deepEqual(captured.values,["u1",9]);
  assert.match(captured.sql,/telegram_id = \? AND vehicle_id = \?/);
  assert.match(captured.sql,/date\('now', '\+5 hours'\)/);
  assert.match(captured.sql,/ORDER BY reminder_date ASC LIMIT 30/);
});

test("reminder insert preserves duplicate update protection", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async run(){return {success:true};}};}};}};
  await createReminder(db,"u1",9,"Oil","2027-01-01",123);
  assert.match(captured.sql,/INSERT OR IGNORE INTO reminders/);
  assert.match(captured.sql,/telegram_update_id/);
  assert.deepEqual(captured.values,["u1",9,"Oil","2027-01-01",123]);
});
