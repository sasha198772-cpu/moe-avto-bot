import { parseDayMonthYear } from "../domain/dates.js";
import {
  isVoiceOperationApplied,
  markVoiceInputAccepted,
  releaseVoiceInputReceipt,
  createVoiceExpenseOnce,
  updateVoiceMileageOnce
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
