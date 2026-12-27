import test from "node:test";
import assert from "node:assert/strict";
import { createExpenseForUser, updateExpenseForUser } from "../../src/application/expense-service.js";

test("expense application use cases validate business input before persistence", async () => {
  const valid={category:"Fuel",expense_date:"27.12.2026",amount:15000,notes:""};
  let calls=0;
  const db={prepare(sql){return {bind(){calls++;return {async run(){return {success:true};}};}};}};
  await createExpenseForUser(db,"u1",9,valid,10);
  await updateExpenseForUser(db,valid,3,"u1",9);
  assert.equal(calls,2);
  for(const invalid of [
    {...valid,category:""},
    {...valid,expense_date:"31.02.2026"},
    {...valid,amount:0},
    {...valid,amount:NaN},
    {...valid,notes:42}
  ]) {
    await assert.rejects(createExpenseForUser(db,"u1",9,invalid,10));
  }
  assert.equal(calls,2);
});

test("expense application validation preserves owner and vehicle parameters", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async run(){return {success:true};}};}};}};
  const valid={category:"Repair",expense_date:"01.01.2027",amount:1,notes:"ok"};
  await createExpenseForUser(db,"owner-1",17,valid,88);
  assert.deepEqual(captured.values,["owner-1",17,"Repair","01.01.2027",1,"ok",88]);
});
