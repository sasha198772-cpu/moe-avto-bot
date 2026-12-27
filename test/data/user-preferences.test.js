import test from "node:test";
import assert from "node:assert/strict";
import { getUserLanguage, setUserLanguage } from "../../src/data/user-preferences.js";

test("language preference lookup is account-scoped and returns null when unset", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async first(){return null;}};}};}};
  assert.equal(await getUserLanguage(db,"u1"),null);
  assert.equal(captured.sql,"SELECT language FROM user_preferences WHERE telegram_id = ?");
  assert.deepEqual(captured.values,["u1"]);
});

test("language preference upsert preserves allowed value and timestamp behavior", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async run(){return {success:true};}};}};}};
  await setUserLanguage(db,"u1","kk");
  assert.match(captured.sql,/ON CONFLICT\(telegram_id\) DO UPDATE SET language = excluded\.language, updated_at = CURRENT_TIMESTAMP/);
  assert.deepEqual(captured.values,["u1","kk"]);
});
