export {
  getActiveVehicle
} from "../data/active-vehicle.js";

export {
  listVehiclesForUser,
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
