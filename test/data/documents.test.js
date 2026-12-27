import test from "node:test";
import assert from "node:assert/strict";
import {
  listDocumentsForVehicle,
  getDocumentForOwnerAndVehicle,
  getDocumentHistoryForOwnerAndVehicle,
  createDocument,
  updateDocumentWithHistory,
  deleteDocumentWithHistory
} from "../../src/data/documents.js";

test("document list and document lookup are scoped to owner and vehicle", async () => {
  const calls=[];
  const db={prepare(sql){const call={sql};calls.push(call);return {bind(...values){call.values=values;return {async all(){return {results:[]};},async first(){return {id:2};}};}};}};
  await listDocumentsForVehicle(db,"u1",9);
  assert.deepEqual(await getDocumentForOwnerAndVehicle(db,2,"u1",9),{id:2});
  assert.deepEqual(calls.map(c=>c.values),[["u1",9],[2,"u1",9]]);
  assert.match(calls[0].sql,/ORDER BY CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END.*LIMIT 30/);
  assert.match(calls[1].sql,/WHERE id = \? AND telegram_id = \? AND vehicle_id = \?/);
});

test("document history is scoped and ordered newest first", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async all(){return {results:[]};}};}};}};
  await getDocumentHistoryForOwnerAndVehicle(db,2,"u1",9);
  assert.deepEqual(captured.values,[2,"u1",9]);
  assert.match(captured.sql,/WHERE document_id = \? AND telegram_id = \? AND vehicle_id = \? ORDER BY id DESC LIMIT 20/);
});

test("document creation keeps INSERT OR IGNORE and update idempotency", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async run(){return {success:true};}};}};}};
  await createDocument(db,"u1",9,{document_type:"Insurance",expiry_date:"2027-01-01",notes:"note"},123);
  assert.match(captured.sql,/INSERT OR IGNORE INTO documents/);
  assert.deepEqual(captured.values,["u1",9,"Insurance","2027-01-01","note",123]);
});

test("document edit and deletion preserve atomic history batches", async () => {
  const batches=[];
  const db={
    prepare(sql){return {sql,bind(...values){return {sql,values};}};},
    async batch(statements){batches.push(statements);return [{success:true},{success:true}];}
  };
  const current={id:2,document_type:"Insurance",expiry_date:"2026-12-31",notes:"old"};
  await updateDocumentWithHistory(db,current,"u1",9,{expiry_date:"2027-01-31",notes:"new"});
  await deleteDocumentWithHistory(db,current,"u1",9);
  assert.equal(batches.length,2);
  assert.match(batches[0][0].sql,/INSERT INTO document_history.*'updated'/);
  assert.deepEqual(batches[0][0].values,[2,"u1",9,"Insurance","2026-12-31","old"]);
  assert.match(batches[0][1].sql,/notified_14_days = 0, notified_before = 0, notified_on_day = 0/);
  assert.deepEqual(batches[0][1].values,["2027-01-31","new",2,"u1",9]);
  assert.match(batches[1][0].sql,/INSERT INTO document_history.*'deleted'/);
  assert.match(batches[1][1].sql,/DELETE FROM documents WHERE id = \? AND telegram_id = \? AND vehicle_id = \?/);
});
