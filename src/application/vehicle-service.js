export {
  getActiveVehicle
} from "../data/active-vehicle.js";

export {
  listVehiclesForUser,
  listVehicleCardsForUser,
  setActiveVehicleForUser,
  getVehicleCardForUser,
  getVehicleMileageDetailsForUser,
  getVehicleForDeletion,
  updateVehicleMileage,
  getOilChangeSettings,
  markOilChangeNotified,
  updateLastOilChangeMileage,
  updateOilChangeInterval,
  createVehicleForUser,
  updateVehicleForUser,
  deleteVehicleAndRelatedRecords,
  listVehiclesForDeletion,
  getLastOilChangeMileage
} from "../data/vehicles.js";

export {
  saveVehiclePhotoForOwner,
  getVehiclePhotoForOwner,
  deleteVehiclePhotoForOwner
} from "../data/vehicle-photos.js";


import {
  createVehicleForUser as insertVehicle,
  updateVehicleForUser as updateVehicleRecord
} from "../data/vehicles.js";

function assertVehicle(vehicle) {
  if (!vehicle || typeof vehicle.brand !== "string" || !vehicle.brand.trim()) {
    throw new TypeError("Vehicle brand is required");
  }
  if (typeof vehicle.model !== "string" || !vehicle.model.trim()) {
    throw new TypeError("Vehicle model is required");
  }
  if (!Number.isInteger(vehicle.year) || vehicle.year < 1900 || vehicle.year > 2100) {
    throw new RangeError("Vehicle year must be between 1900 and 2100");
  }
  if (typeof vehicle.engine !== "string" || !vehicle.engine.trim()) {
    throw new TypeError("Vehicle engine type is required");
  }
  if (vehicle.engine_volume !== null && (!Number.isFinite(vehicle.engine_volume) || vehicle.engine_volume < 0 || vehicle.engine_volume > 20)) {
    throw new RangeError("Engine volume must be between 0 and 20 litres or null");
  }
  if (!Number.isSafeInteger(vehicle.mileage) || vehicle.mileage < 0) {
    throw new RangeError("Vehicle mileage must be a nonnegative integer");
  }
  if (vehicle.vin !== null && vehicle.vin !== undefined && vehicle.vin !== "") {
    const vin = String(vehicle.vin).trim().replace(/\s+/g, "").toUpperCase();
    const normalizedVin = vin.replace(/-/g, "");
    const isStandardVin = /^[A-HJ-NPR-Z0-9]{17}$/.test(normalizedVin);
    const isFrameNumber = /^[A-Z0-9]{1,8}-[A-Z0-9]{1,12}$/.test(vin);
    if (!isStandardVin && !isFrameNumber) {
      throw new RangeError("Vehicle VIN or frame number is invalid");
    }
  }
}

export async function registerVehicleForUser(db, telegramId, vehicle) {
  assertVehicle(vehicle);
  return insertVehicle(db, telegramId, vehicle);
}

export async function updateVehicleForUserValidated(db, telegramId, vehicleId, vehicle) {
  assertVehicle(vehicle);
  return updateVehicleRecord(db, telegramId, vehicleId, vehicle);
}


import {
  updateVehicleMileage as persistVehicleMileage,
  updateLastOilChangeMileage as persistLastOilChangeMileage,
  updateOilChangeInterval as persistOilChangeInterval
} from "../data/vehicles.js";

export async function updateCurrentMileageForUser(db, mileage, vehicleId, telegramId) {
  if (!Number.isSafeInteger(mileage) || mileage < 0) {
    throw new RangeError("Current mileage must be a nonnegative integer");
  }
  return persistVehicleMileage(db, mileage, vehicleId, telegramId);
}

export async function setLastOilChangeMileageForUser(db, mileage, vehicleId, telegramId, currentMileage) {
  if (!Number.isSafeInteger(mileage) || mileage < 0) {
    throw new RangeError("Last oil change mileage must be a nonnegative integer");
  }
  if (currentMileage !== null && currentMileage !== undefined && mileage > Number(currentMileage)) {
    throw new RangeError("Last oil change mileage cannot exceed current mileage");
  }
  return persistLastOilChangeMileage(db, mileage, vehicleId, telegramId);
}

export async function setOilChangeIntervalForUser(db, interval, vehicleId, telegramId) {
  if (!Number.isInteger(interval) || interval < 1000 || interval > 50000) {
    throw new RangeError("Oil change interval must be between 1000 and 50000 km");
  }
  return persistOilChangeInterval(db, interval, vehicleId, telegramId);
}
