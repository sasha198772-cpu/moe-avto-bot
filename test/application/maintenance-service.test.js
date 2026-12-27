import test from "node:test";
import assert from "node:assert/strict";
import { createMaintenanceRecordForUser } from "../../src/application/maintenance-service.js";

test("maintenance application use case validates date, mileage, cost and required fields", async () => {
  const valid={service_name:"Oil change",service_date:"27.12.2026",mileage:319000,cost:0,notes:""};
  let calls=0;
  const db={prepare(sql){return {bind(){calls++;return {async run(){return {success:true};}};}};}};
  await createMaintenanceRecordForUser(db,"u1",9,valid,10);
  assert.equal(calls,1);
  const invalid=[
    {...valid,service_name:""},
    {...valid,service_date:"31.02.2026"},
    {...valid,mileage:-1},
    {...valid,mileage:1.5},
    {...valid,cost:-1},
    {...valid,cost:NaN},
    {...valid,notes:7}
  ];
  for(const record of invalid) await assert.rejects(createMaintenanceRecordForUser(db,"u1",9,record,10));
  assert.equal(calls,1);
});

test("maintenance application use case preserves zero cost and owner/vehicle scope", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async run(){return {success:true};}};}};}};
  const record={service_name:"Inspection",service_date:"01.01.2027",mileage:0,cost:0,notes:"free"};
  await createMaintenanceRecordForUser(db,"owner-1",17,record,88);
  assert.deepEqual(captured.values,["owner-1",17,"Inspection","01.01.2027",0,0,"free",88]);
});
