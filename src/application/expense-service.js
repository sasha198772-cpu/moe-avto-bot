export {
  listExpensesForEdit,
  listExpenseHistory,
  getExpenseTotals,
  getExpenseForOwnerAndVehicle,
  createExpense,
  updateExpenseForOwnerAndVehicle,
  deleteExpenseForOwnerAndVehicle
} from "../data/expenses.js";


import { parseDayMonthYear } from "../domain/dates.js";
import {
  createExpense as insertExpense,
  updateExpenseForOwnerAndVehicle as updateExpenseRecord
} from "../data/expenses.js";

function assertExpense(expense) {
  if (!expense || typeof expense.category !== "string" || !expense.category.trim()) {
    throw new TypeError("Expense category is required");
  }
  if (!parseDayMonthYear(expense.expense_date)) {
    throw new RangeError("Expense date must be a valid DD.MM.YYYY date");
  }
  if (!Number.isFinite(Number(expense.amount)) || Number(expense.amount) <= 0) {
    throw new RangeError("Expense amount must be greater than zero");
  }
  if (expense.notes !== undefined && typeof expense.notes !== "string") {
    throw new TypeError("Expense notes must be a string");
  }
}

export async function createExpenseForUser(db, telegramId, vehicleId, expense, updateId) {
  assertExpense(expense);
  return insertExpense(db, telegramId, vehicleId, expense, updateId);
}

export async function updateExpenseForUser(db, expense, expenseId, telegramId, vehicleId) {
  assertExpense(expense);
  return updateExpenseRecord(db, expense, expenseId, telegramId, vehicleId);
}
