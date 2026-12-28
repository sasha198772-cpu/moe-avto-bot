/**
 * Idempotency receipts for accepted voice inputs and confirmed voice writes.
 * Only a Telegram file_unique_id is retained; no audio or transcript is stored.
 */

export async function isVoiceOperationApplied(db, telegramId, operationKey) {
  if (!operationKey) return false;
  const row = await db.prepare(
    "SELECT 1 AS applied FROM voice_operation_receipts WHERE telegram_id = ? AND operation_key = ? AND status = 'applied' AND created_at >= datetime('now', '-30 days')"
  ).bind(String(telegramId), String(operationKey)).first();
  return Boolean(row);
}

export async function markVoiceInputAccepted(db, telegramId, operationKey) {
  if (!operationKey) return { success: false };
  return db.prepare(
    "INSERT OR IGNORE INTO voice_operation_receipts (telegram_id, operation_key, operation_type, vehicle_id, status) VALUES (?, ?, 'input', NULL, 'applied')"
  ).bind(String(telegramId), String(operationKey)).run();
}

export async function releaseVoiceInputReceipt(db, telegramId, operationKey) {
  if (!operationKey) return { success: false };
  return db.prepare(
    "DELETE FROM voice_operation_receipts WHERE telegram_id = ? AND operation_key = ? AND operation_type = 'input' AND status = 'applied'"
  ).bind(String(telegramId), String(operationKey)).run();
}

export async function createVoiceExpenseOnce(db, telegramId, vehicleId, expense, operationKey, updateId) {
  const results = await db.batch([
    db.prepare(
      "DELETE FROM voice_operation_receipts WHERE created_at < datetime('now', '-30 days')"
    ),
    db.prepare(
      "INSERT OR IGNORE INTO voice_operation_receipts (telegram_id, operation_key, operation_type, vehicle_id, status) VALUES (?, ?, 'expense', ?, 'pending')"
    ).bind(String(telegramId), String(operationKey), Number(vehicleId)),
    db.prepare(
      "UPDATE voice_operation_receipts SET operation_type = 'expense', vehicle_id = ?, status = 'pending' WHERE telegram_id = ? AND operation_key = ? AND operation_type = 'input' AND status = 'applied'"
    ).bind(Number(vehicleId), String(telegramId), String(operationKey)),
    db.prepare(
      "INSERT OR IGNORE INTO expenses (telegram_id, vehicle_id, category, expense_date, amount, notes, telegram_update_id) SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM voice_operation_receipts WHERE telegram_id = ? AND operation_key = ? AND operation_type = 'expense' AND status = 'pending')"
    ).bind(String(telegramId), Number(vehicleId), expense.category, expense.expense_date, expense.amount, expense.notes || "", updateId, String(telegramId), String(operationKey)),
    db.prepare(
      "UPDATE voice_operation_receipts SET status = 'applied' WHERE telegram_id = ? AND operation_key = ? AND operation_type = 'expense' AND status = 'pending' AND EXISTS (SELECT 1 FROM expenses WHERE telegram_id = ? AND vehicle_id = ? AND telegram_update_id = ?)"
    ).bind(String(telegramId), String(operationKey), String(telegramId), Number(vehicleId), updateId)
  ]);
  return { applied: Number(results?.[4]?.meta?.changes || 0) === 1 };
}

export async function updateVoiceMileageOnce(db, telegramId, vehicleId, mileage, operationKey) {
  const results = await db.batch([
    db.prepare(
      "DELETE FROM voice_operation_receipts WHERE created_at < datetime('now', '-30 days')"
    ),
    db.prepare(
      "INSERT OR IGNORE INTO voice_operation_receipts (telegram_id, operation_key, operation_type, vehicle_id, status) VALUES (?, ?, 'mileage', ?, 'pending')"
    ).bind(String(telegramId), String(operationKey), Number(vehicleId)),
    db.prepare(
      "UPDATE voice_operation_receipts SET operation_type = 'mileage', vehicle_id = ?, status = 'pending' WHERE telegram_id = ? AND operation_key = ? AND operation_type = 'input' AND status = 'applied'"
    ).bind(Number(vehicleId), String(telegramId), String(operationKey)),
    db.prepare(
      "UPDATE vehicles SET mileage = ? WHERE id = ? AND telegram_id = ? AND CAST(COALESCE(mileage, 0) AS INTEGER) <= ? AND EXISTS (SELECT 1 FROM voice_operation_receipts WHERE telegram_id = ? AND operation_key = ? AND operation_type = 'mileage' AND status = 'pending')"
    ).bind(Number(mileage), Number(vehicleId), String(telegramId), Number(mileage), String(telegramId), String(operationKey)),
    db.prepare(
      "UPDATE voice_operation_receipts SET status = 'applied' WHERE telegram_id = ? AND operation_key = ? AND operation_type = 'mileage' AND status = 'pending' AND EXISTS (SELECT 1 FROM vehicles WHERE id = ? AND telegram_id = ? AND CAST(COALESCE(mileage, 0) AS INTEGER) = ?)"
    ).bind(String(telegramId), String(operationKey), Number(vehicleId), String(telegramId), Number(mileage)),
    db.prepare(
      "DELETE FROM voice_operation_receipts WHERE telegram_id = ? AND operation_key = ? AND operation_type = 'mileage' AND status = 'pending' AND (EXISTS (SELECT 1 FROM vehicles WHERE id = ? AND telegram_id = ? AND CAST(COALESCE(mileage, 0) AS INTEGER) > ?) OR NOT EXISTS (SELECT 1 FROM vehicles WHERE id = ? AND telegram_id = ?))"
    ).bind(String(telegramId), String(operationKey), Number(vehicleId), String(telegramId), Number(mileage), Number(vehicleId), String(telegramId))
  ]);

  if (Number(results?.[4]?.meta?.changes || 0) === 1) return { applied: true };
  if (
    Number(results?.[1]?.meta?.changes || 0) === 0 &&
    Number(results?.[2]?.meta?.changes || 0) === 0
  ) {
    return { applied: false, reason: "already_applied" };
  }

  const current = await db.prepare(
    "SELECT mileage FROM vehicles WHERE id = ? AND telegram_id = ?"
  ).bind(Number(vehicleId), String(telegramId)).first();
  if (!current) return { applied: false, reason: "vehicle_not_found" };
  if (Number(current.mileage) > Number(mileage)) {
    return { applied: false, reason: "lower_than_current", currentMileage: Number(current.mileage) };
  }
  return { applied: false, reason: "not_applied" };
}

/** Physically remove duplicate-protection identifiers after the 30-day retention window. */
export async function cleanupExpiredVoiceOperationReceipts(db) {
  return db.prepare(
    "DELETE FROM voice_operation_receipts WHERE created_at < datetime('now', '-30 days')"
  ).run();
}
