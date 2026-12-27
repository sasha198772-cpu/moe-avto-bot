import test from "node:test";
import assert from "node:assert/strict";
import { registerVehicleForUser, updateVehicleForUserValidated } from "../../src/application/vehicle-service.js";

const validVehicle = () => ({
  brand:"Mitsubishi",
  model:"Pajero",
  year:1996,
  engine:"Diesel",
  engine_volume:2.8,
  mileage:319740,
  vin:"V46-4304945"
});

test("vehicle application use cases validate all persisted vehicle fields", async () => {
  let calls=0;
  const db={prepare(sql){return {bind(){calls++;return {async run(){return {meta:{last_row_id:10,changes:1}};}};}};}};
  await registerVehicleForUser(db,"u1",validVehicle());
  await updateVehicleForUserValidated(db,"u1",10,validVehicle());
  assert.equal(calls,3);
  const invalid=[
    {...validVehicle(),brand:""},
    {...validVehicle(),model:""},
    {...validVehicle(),year:1899},
    {...validVehicle(),year:2101},
    {...validVehicle(),engine:""},
    {...validVehicle(),engine_volume:-0.1},
    {...validVehicle(),engine_volume:20.1},
    {...validVehicle(),engine_volume:"2.8"},
    {...validVehicle(),mileage:-1},
    {...validVehicle(),mileage:1.5},
    {...validVehicle(),vin:"invalid-frame"}
  ];
  for(const vehicle of invalid) await assert.rejects(registerVehicleForUser(db,"u1",vehicle));
  assert.equal(calls,3);
});

test("vehicle application accepts null capacity and optional frame/VIN", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async run(){return {meta:{last_row_id:10}};}};}};}};
  const vehicle={...validVehicle(),engine_volume:null,vin:null};
  await registerVehicleForUser(db,"owner-1",vehicle);
  assert.deepEqual(captured.values,["owner-1","Mitsubishi","Pajero",1996,"Diesel",null,319740,null]);
});

test("vehicle update use case keeps vehicle and owner IDs in the repository call", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async run(){return {meta:{changes:1}};}};}};}};
  await updateVehicleForUserValidated(db,"owner-1",17,validVehicle());
  assert.deepEqual(captured.values,["Mitsubishi","Pajero",1996,"Diesel",2.8,319740,"V46-4304945",17,"owner-1"]);
});
