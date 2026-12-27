import test from "node:test";
import assert from "node:assert/strict";
import {
  listDocumentsExpiringInFourteenDays,
  listDocumentsExpiringInThreeDays,
  listDocumentsExpiringToday,
  listRemindersInThreeDays,
  listRemindersToday,
  markReminderNotificationSent,
  markDocumentNotificationSent
} from "../../src/data/scheduled-notifications.js";

test("scheduled document and reminder queries retain date flags and owner-matched vehicle joins", async () => {
  const calls=[];
  const db={prepare(sql){const call={sql};calls.push(call);return {bind(...values){call.values=values;return {async all(){return {results:[]};}};}};}};
  await listDocumentsExpiringInFourteenDays(db,"2027-01-14");
  await listDocumentsExpiringInThreeDays(db,"2027-01-03");
  await listDocumentsExpiringToday(db,"2027-01-01");
  await listRemindersInThreeDays(db,"2027-01-03");
  await listRemindersToday(db,"2027-01-01");
  assert.deepEqual(calls.map(c=>c.values),[["2027-01-14"],["2027-01-03"],["2027-01-01"],["2027-01-03"],["2027-01-01"]]);
  for(const call of calls) {
    assert.match(call.sql,/JOIN vehicles v ON v\.id = [dr]\.vehicle_id AND v\.telegram_id = [dr]\.telegram_id/);
    assert.match(call.sql,/LEFT JOIN user_preferences p ON p\.telegram_id = [dr]\.telegram_id/);
  }
  assert.match(calls[0].sql,/notified_14_days = 0/);
  assert.match(calls[1].sql,/notified_before = 0/);
  assert.match(calls[2].sql,/notified_on_day = 0/);
  assert.match(calls[3].sql,/notified_before = 0/);
  assert.match(calls[4].sql,/notified_on_day = 0/);
});

test("notification flags update only after a successful delivery and are whitelisted", async () => {
  const calls=[];
  const db={prepare(sql){const call={sql};calls.push(call);return {bind(...values){call.values=values;return {async run(){return {success:true};}};}};}};
  const item={id:3,telegram_id:"u1",vehicle_id:9};
  await markReminderNotificationSent(db,item,"notified_before");
  await markReminderNotificationSent(db,item,"notified_on_day");
  await markDocumentNotificationSent(db,item,"notified_14_days");
  await markDocumentNotificationSent(db,item,"notified_before");
  await markDocumentNotificationSent(db,item,"notified_on_day");
  assert.deepEqual(calls.map(c=>c.values),Array(5).fill([3,"u1",9]));
  assert.match(calls[0].sql,/UPDATE reminders SET notified_before = 1/);
  assert.match(calls[2].sql,/UPDATE documents SET notified_14_days = 1/);
  await assert.rejects(markReminderNotificationSent(db,item,"telegram_id"),RangeError);
  await assert.rejects(markDocumentNotificationSent(db,item,"telegram_id"),RangeError);
  assert.equal(calls.length,5);
});
