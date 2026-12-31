import { parseDayMonthYear } from "../domain/dates.js";
import {
  isVoiceOperationApplied,
  markVoiceInputAccepted,
  releaseVoiceInputReceipt,
  createVoiceExpenseOnce,
  updateVoiceMileageOnce,
  incrementVoiceMileageOnce,
  createVoiceMaintenanceOnce
} from "../data/voice-operation-receipts.js";

export async function hasAppliedVoiceOperationForUser(db, telegramId, operationKey) {
  return isVoiceOperationApplied(db, telegramId, operationKey);
}

export async function markVoiceInputAcceptedForUser(db, telegramId, operationKey) {
  return markVoiceInputAccepted(db, telegramId, operationKey);
}

export async function releaseVoiceInputReceiptForUser(db, telegramId, operationKey) {
  return releaseVoiceInputReceipt(db, telegramId, operationKey);
}

export async function createVoiceExpenseOnceForUser(db, telegramId, vehicleId, expense, operationKey, updateId) {
  if (!expense || typeof expense.category !== "string" || !expense.category.trim()) {
    throw new TypeError("Expense category is required");
  }
  if (!parseDayMonthYear(expense.expense_date)) {
    throw new RangeError("Expense date must use DD.MM.YYYY");
  }
  if (!Number.isSafeInteger(Number(expense.amount)) || Number(expense.amount) <= 0) {
    throw new RangeError("Expense amount must be a positive safe integer");
  }
  if (!operationKey || !Number.isInteger(Number(vehicleId)) || !Number.isInteger(Number(updateId))) {
    throw new TypeError("Voice expense idempotency context is required");
  }
  return createVoiceExpenseOnce(db, telegramId, vehicleId, expense, operationKey, updateId);
}

export async function updateVoiceMileageOnceForUser(db, telegramId, vehicleId, mileage, operationKey) {
  if (!Number.isSafeInteger(mileage) || mileage < 0) {
    throw new RangeError("Current mileage must be a nonnegative safe integer");
  }
  if (!operationKey || !Number.isInteger(Number(vehicleId))) {
    throw new TypeError("Voice mileage idempotency context is required");
  }
  return updateVoiceMileageOnce(db, telegramId, vehicleId, mileage, operationKey);
}


export async function incrementVoiceMileageOnceForUser(db, telegramId, vehicleId, distanceKm, operationKey) {
  if (!Number.isSafeInteger(distanceKm) || distanceKm <= 0) {
    throw new RangeError("Trip distance must be a positive safe integer");
  }
  if (!operationKey || !Number.isInteger(Number(vehicleId))) {
    throw new TypeError("Voice mileage increment idempotency context is required");
  }
  return incrementVoiceMileageOnce(db, telegramId, vehicleId, distanceKm, operationKey);
}

export async function createVoiceMaintenanceOnceForUser(db, telegramId, vehicleId, record, operationKey, updateId) {
  if (!record || typeof record.service_name !== "string" || !record.service_name.trim()) {
    throw new TypeError("Service name is required");
  }
  if (!parseDayMonthYear(record.service_date)) {
    throw new RangeError("Service date must use DD.MM.YYYY");
  }
  if (!Number.isSafeInteger(record.mileage) || record.mileage < 0) {
    throw new RangeError("Service mileage must be a nonnegative integer");
  }
  if (record.cost !== null && record.cost !== undefined && (!Number.isSafeInteger(Number(record.cost)) || Number(record.cost) < 0)) {
    throw new RangeError("Service cost must be a nonnegative safe integer or null");
  }
  if (record.interval_km !== undefined && (!Number.isInteger(record.interval_km) || record.interval_km < 1000 || record.interval_km > 50000)) {
    throw new RangeError("Oil change interval must be between 1000 and 50000 km");
  }
  if (!operationKey || !Number.isInteger(Number(vehicleId)) || !Number.isInteger(Number(updateId))) {
    throw new TypeError("Voice maintenance idempotency context is required");
  }
  return createVoiceMaintenanceOnce(db, telegramId, vehicleId, record, operationKey, updateId);
}
