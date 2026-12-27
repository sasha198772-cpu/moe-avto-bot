import test from "node:test";
import assert from "node:assert/strict";
import {
  listExpensesForEdit,
  listExpenseHistory,
  getExpenseTotals,
  getExpenseForOwnerAndVehicle,
  createExpense,
  updateExpenseForOwnerAndVehicle,
  deleteExpenseForOwnerAndVehicle
} from "../../src/data/expenses.js";

test("expense lists and totals are scoped to owner and vehicle", async () => {
  const calls=[];
  const db={prepare(sql){const call={sql};calls.push(call);return {bind(...values){call.values=values;return {async all(){return {results:[]};}};}};}};
  await listExpensesForEdit(db,"u1",9);
  await listExpenseHistory(db,"u1",9);
  await getExpenseTotals(db,"u1",9);
  assert.deepEqual(calls.map(c=>c.values),[["u1",9],["u1",9],["u1",9]]);
  assert.match(calls[0].sql,/ORDER BY id DESC LIMIT 10/);
  assert.match(calls[1].sql,/ORDER BY id DESC LIMIT 20/);
  assert.match(calls[2].sql,/GROUP BY category ORDER BY total DESC/);
  for(const call of calls) assert.match(call.sql,/telegram_id = \? AND vehicle_id = \?/);
});

test("expense lookup, update and delete include record, owner and vehicle IDs", async () => {
  const calls=[];
  const db={prepare(sql){const call={sql};calls.push(call);return {bind(...values){call.values=values;return {async first(){return {id:3};},async run(){return {meta:{changes:1}};}};}};}};
  const item={category:"Fuel",expense_date:"27.12.2026",amount:15000,notes:"test"};
  assert.deepEqual(await getExpenseForOwnerAndVehicle(db,3,"u1",9),{id:3});
  await updateExpenseForOwnerAndVehicle(db,item,3,"u1",9);
  await deleteExpenseForOwnerAndVehicle(db,3,"u1",9);
  assert.deepEqual(calls.map(c=>c.values),[
    [3,"u1",9],
    ["Fuel","27.12.2026",15000,"test",3,"u1",9],
    [3,"u1",9]
  ]);
  for(const call of calls) assert.match(call.sql,/WHERE .*id = \?.*telegram_id = \?.*vehicle_id = \?/);
});

test("expense creation keeps INSERT OR IGNORE and update ID deduplication", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async run(){return {success:true};}};}};}};
  const item={category:"Fuel",expense_date:"27.12.2026",amount:15000,notes:"note"};
  await createExpense(db,"u1",9,item,777);
  assert.match(captured.sql,/INSERT OR IGNORE INTO expenses/);
  assert.match(captured.sql,/telegram_update_id/);
  assert.deepEqual(captured.values,["u1",9,"Fuel","27.12.2026",15000,"note",777]);
});
