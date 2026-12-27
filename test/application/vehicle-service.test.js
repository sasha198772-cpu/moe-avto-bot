import test from "node:test";
import assert from "node:assert/strict";
import { registerVehicleForUser, updateVehicleForUserValidated, updateCurrentMileageForUser, setLastOilChangeMileageForUser, setOilChangeIntervalForUser } from "../../src/application/vehicle-service.js";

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
    {...validVehicle(),vin:"bad--frame"}
  ];
  for(const vehicle of invalid) await assert.rejects(registerVehicleForUser(db,"u1",vehicle));
  assert.equal(calls,3);
});

test("vehicle application accepts null capacity and optional frame/VIN", async () => {
  const captured=[];
  const db={prepare(sql){return {bind(...values){captured.push({sql,values});return {async run(){return captured.length===1?{meta:{last_row_id:10}}:{success:true};}};}};}};
  const vehicle={...validVehicle(),engine_volume:null,vin:null};
  await registerVehicleForUser(db,"owner-1",vehicle);
  assert.deepEqual(captured[0].values,["owner-1","Mitsubishi","Pajero",1996,"Diesel",null,319740,null]);
  assert.deepEqual(captured[1].values,["owner-1",10]);
});

test("vehicle update use case keeps vehicle and owner IDs in the repository call", async () => {
  let captured;
  const db={prepare(sql){return {bind(...values){captured={sql,values};return {async run(){return {meta:{changes:1}};}};}};}};
  await updateVehicleForUserValidated(db,"owner-1",17,validVehicle());
  assert.deepEqual(captured.values,["Mitsubishi","Pajero",1996,"Diesel",2.8,319740,"V46-4304945",17,"owner-1"]);
});


test("mileage and oil application use cases enforce legacy numeric bounds", async () => {
  let calls=0;
  const db={prepare(sql){return {bind(){calls++;return {async run(){return {success:true};}};}};}};
  await updateCurrentMileageForUser(db,319740,17,"owner-1");
  await setLastOilChangeMileageForUser(db,319000,17,"owner-1",319740);
  await setOilChangeIntervalForUser(db,8000,17,"owner-1");
  assert.equal(calls,3);
  await assert.rejects(updateCurrentMileageForUser(db,-1,17,"owner-1"));
  await assert.rejects(updateCurrentMileageForUser(db,1.5,17,"owner-1"));
  await assert.rejects(setLastOilChangeMileageForUser(db,320000,17,"owner-1",319740));
  await assert.rejects(setLastOilChangeMileageForUser(db,-1,17,"owner-1",319740));
  await assert.rejects(setOilChangeIntervalForUser(db,999,17,"owner-1"));
  await assert.rejects(setOilChangeIntervalForUser(db,50001,17,"owner-1"));
  assert.equal(calls,3);
});
