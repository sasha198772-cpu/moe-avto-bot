export {
  getLatestMaintenanceForVehicle,
  listMaintenanceHistory,
  getMaintenanceTotals,
  createMaintenanceRecord
} from "../data/maintenance.js";


import { parseDayMonthYear } from "../domain/dates.js";
import { createMaintenanceRecord as insertMaintenanceRecord } from "../data/maintenance.js";

export async function createMaintenanceRecordForUser(db, telegramId, vehicleId, record, updateId) {
  if (!record || typeof record.service_name !== "string" || !record.service_name.trim()) {
    throw new TypeError("Service name is required");
  }
  if (!parseDayMonthYear(record.service_date)) {
    throw new RangeError("Service date must be a valid DD.MM.YYYY date");
  }
  if (!Number.isSafeInteger(record.mileage) || record.mileage < 0) {
    throw new RangeError("Service mileage must be a nonnegative integer");
  }
  if (!Number.isFinite(Number(record.cost)) || Number(record.cost) < 0) {
    throw new RangeError("Service cost must be nonnegative");
  }
  if (record.notes !== undefined && typeof record.notes !== "string") {
    throw new TypeError("Service notes must be a string");
  }
  return insertMaintenanceRecord(db, telegramId, vehicleId, record, updateId);
}
