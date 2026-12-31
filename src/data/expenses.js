/**
 * Expense persistence scoped to both the Telegram owner and selected vehicle.
 */

export async function listExpensesForEdit(db, telegramId, vehicleId) {
  const result = await db.prepare(
    "SELECT id, category, expense_date, amount, notes FROM expenses WHERE telegram_id = ? AND vehicle_id = ? ORDER BY id DESC LIMIT 10"
  ).bind(telegramId, vehicleId).all();
  return result.results || [];
}

export async function listExpenseHistory(db, telegramId, vehicleId) {
  const result = await db.prepare(
    "SELECT id, category, expense_date, amount, notes FROM expenses WHERE telegram_id = ? AND vehicle_id = ? ORDER BY id DESC LIMIT 20"
  ).bind(telegramId, vehicleId).all();
  return result.results || [];
}

export async function getExpenseTotals(db, telegramId, vehicleId) {
  const result = await db.prepare(
    "SELECT category, SUM(amount) AS total FROM expenses WHERE telegram_id = ? AND vehicle_id = ? GROUP BY category ORDER BY total DESC"
  ).bind(telegramId, vehicleId).all();
  return result.results || [];
}

export async function getExpenseForOwnerAndVehicle(db, expenseId, telegramId, vehicleId) {
  return db.prepare(
    "SELECT id, category, expense_date, amount, notes FROM expenses WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
  ).bind(expenseId, telegramId, vehicleId).first();
}

export async function createExpense(db, telegramId, vehicleId, expense, updateId) {
  return db.prepare(
    "INSERT OR IGNORE INTO expenses (telegram_id, vehicle_id, category, expense_date, amount, notes, telegram_update_id) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).bind(telegramId, vehicleId, expense.category, expense.expense_date, expense.amount, expense.notes, updateId).run();
}

export async function updateExpenseForOwnerAndVehicle(db, expense, expenseId, telegramId, vehicleId) {
  return db.prepare(
    "UPDATE expenses SET category = ?, expense_date = ?, amount = ?, notes = ? WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
  ).bind(expense.category, expense.expense_date, expense.amount, expense.notes, expenseId, telegramId, vehicleId).run();
}

export async function deleteExpenseForOwnerAndVehicle(db, expenseId, telegramId, vehicleId) {
  return db.prepare(
    "DELETE FROM expenses WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
  ).bind(expenseId, telegramId, vehicleId).run();
}
