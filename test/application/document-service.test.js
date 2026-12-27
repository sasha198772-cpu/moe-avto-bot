import test from "node:test";
import assert from "node:assert/strict";
import { createDocumentForUser, updateDocumentForUser } from "../../src/application/document-service.js";

test("document application use cases validate document type, expiry date and notes", async () => {
  let calls=0;
  const db={prepare(sql){return {bind(){calls++;return {async run(){return {success:true};}};}};}};
  await createDocumentForUser(db,"u1",9,{document_type:"Insurance",expiry_date:"2999-12-31",notes:""},10);
  await createDocumentForUser(db,"u1",9,{document_type:"Registration",expiry_date:null,notes:""},11);
  assert.equal(calls,2);
  for(const document of [
    {document_type:"",expiry_date:null,notes:""},
    {document_type:"Insurance",expiry_date:"2999-02-30",notes:""},
    {document_type:"Insurance",expiry_date:"2000-01-01",notes:""},
    {document_type:"Insurance",expiry_date:null,notes:42}
  ]) {
    await assert.rejects(createDocumentForUser(db,"u1",9,document,12));
  }
  assert.equal(calls,2);
});

test("document edit use case preserves history batch and owner/vehicle IDs", async () => {
  let captured;
  const db={
    prepare(sql){return {sql,bind(...values){return {sql,values};}};},
    async batch(statements){captured=statements;return [];}
  };
  const current={id:5,document_type:"Insurance",expiry_date:"2027-01-01",notes:"old"};
  await updateDocumentForUser(db,current,"owner-1",17,{expiry_date:"2999-12-31",notes:"new"});
  assert.equal(captured.length,2);
  assert.deepEqual(captured[0].values,[5,"owner-1",17,"Insurance","2027-01-01","old"]);
  assert.deepEqual(captured[1].values,["2999-12-31","new",5,"owner-1",17]);
});
