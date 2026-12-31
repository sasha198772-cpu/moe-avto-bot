import { getActiveVehicle, getVehicleCardForUser, getVehicleMileageDetailsForUser, getOilChangeSettings, listVehicleCardsForUser, setActiveVehicleForUser, registerVehicleForUser, updateVehicleForUserValidated, deleteVehicleAndRelatedRecords, updateCurrentMileageForUser, setLastOilChangeMileageForUser, setOilChangeIntervalForUser } from "./vehicle-service.js";
import { getUserLanguage, getUserProfileData, setUserLanguage } from "./user-service.js";
import { listExpenseHistory, getExpenseTotals, getExpenseForOwnerAndVehicle, createExpenseForUser, updateExpenseForUser, deleteExpenseForOwnerAndVehicle } from "./expense-service.js";
import { getLatestMaintenanceForVehicle, listMaintenanceHistory, getMaintenanceTotals, createMaintenanceRecordForUser } from "./maintenance-service.js";
import { listUpcomingReminders, createReminderForUser } from "./reminder-service.js";
import { listDocumentsForVehicle, getDocumentForOwnerAndVehicle, getDocumentHistoryForOwnerAndVehicle, createDocumentForUser, updateDocumentForUser, deleteDocumentWithHistory } from "./document-service.js";

export class MiniAppNotFoundError extends Error {
  constructor(message = "Resource not found") {
    super(message);
    this.name = "MiniAppNotFoundError";
    this.status = 404;
  }
}

function assertId(value, label = "ID") {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new RangeError(`${label} must be a positive integer`);
  }
  return id;
}

async function requireOwnedVehicle(db, ownerId, vehicleId) {
  const id = assertId(vehicleId, "Vehicle ID");
  const vehicle = await getVehicleCardForUser(db, id, ownerId);
  if (!vehicle) throw new MiniAppNotFoundError("Vehicle not found");
  return { id, ...vehicle };
}

export async function getMiniAppBootstrap(db, ownerId) {
  const [profile, vehicles, activeVehicle, language] = await Promise.all([
    getUserProfileData(db, ownerId),
    listVehicleCardsForUser(db, ownerId),
    getActiveVehicle(db, ownerId),
    getUserLanguage(db, ownerId)
  ]);
  return {
    user: { telegramId: String(ownerId), language: ["kk", "ru", "en"].includes(language) ? language : "ru" },
    profile: {
      expenseCount: Number(profile.expenseCount?.total || 0),
      maintenanceCount: Number(profile.maintenanceCount?.total || 0),
      documentCount: Number(profile.documentCount?.total || 0)
    },
    vehicles,
    activeVehicle
  };
}

export async function getMiniAppVehicleDashboard(db, ownerId, vehicleId) {
  const vehicle = await requireOwnedVehicle(db, ownerId, vehicleId);
  const [mileage, oil, expenses, expenseTotals, maintenance, maintenanceTotals, latestMaintenance, reminders, documents] = await Promise.all([
    getVehicleMileageDetailsForUser(db, vehicle.id, ownerId),
    getOilChangeSettings(db, vehicle.id, ownerId),
    listExpenseHistory(db, ownerId, vehicle.id),
    getExpenseTotals(db, ownerId, vehicle.id),
    listMaintenanceHistory(db, ownerId, vehicle.id),
    getMaintenanceTotals(db, ownerId, vehicle.id),
    getLatestMaintenanceForVehicle(db, ownerId, vehicle.id),
    listUpcomingReminders(db, ownerId, vehicle.id),
    listDocumentsForVehicle(db, ownerId, vehicle.id)
  ]);
  return { vehicle, mileage, oil, expenses, expenseTotals, maintenance, maintenanceTotals, latestMaintenance, reminders, documents };
}

export async function createMiniAppVehicle(db, ownerId, vehicle) {
  return registerVehicleForUser(db, ownerId, { ...vehicle, engine_volume: vehicle?.engine_volume ?? null, vin: vehicle?.vin ?? null });
}

export async function updateMiniAppVehicle(db, ownerId, vehicleId, vehicle) {
  const id = assertId(vehicleId, "Vehicle ID");
  const current = await requireOwnedVehicle(db, ownerId, id);
  return updateVehicleForUserValidated(db, ownerId, id, {
    ...current,
    ...vehicle,
    engine_volume: vehicle?.engine_volume !== undefined ? vehicle.engine_volume : current.engine_volume ?? null,
    vin: vehicle?.vin !== undefined ? vehicle.vin : current.vin ?? null
  });
}

export async function switchMiniAppVehicle(db, ownerId, vehicleId) {
  const selected = await setActiveVehicleForUser(db, ownerId, assertId(vehicleId, "Vehicle ID"));
  if (!selected) throw new MiniAppNotFoundError("Vehicle not found");
  return selected;
}

export async function deleteMiniAppVehicle(db, ownerId, vehicleId) {
  const id = assertId(vehicleId, "Vehicle ID");
  await requireOwnedVehicle(db, ownerId, id);
  return deleteVehicleAndRelatedRecords(db, id, ownerId);
}

export async function updateMiniAppMileage(db, ownerId, vehicleId, mileage) {
  const id = assertId(vehicleId, "Vehicle ID");
  const current = await getVehicleMileageDetailsForUser(db, id, ownerId);
  if (!current) throw new MiniAppNotFoundError("Vehicle not found");
  return updateCurrentMileageForUser(db, mileage, id, ownerId);
}

export async function updateMiniAppOilSettings(db, ownerId, vehicleId, values) {
  const id = assertId(vehicleId, "Vehicle ID");
  const current = await getVehicleMileageDetailsForUser(db, id, ownerId);
  if (!current) throw new MiniAppNotFoundError("Vehicle not found");
  if (values.lastOilChangeMileage !== undefined) {
    await setLastOilChangeMileageForUser(db, values.lastOilChangeMileage, id, ownerId, current.mileage);
  }
  if (values.intervalKm !== undefined) {
    await setOilChangeIntervalForUser(db, values.intervalKm, id, ownerId);
  }
  return getOilChangeSettings(db, id, ownerId);
}

export async function createMiniAppExpense(db, ownerId, vehicleId, expense) {
  const id = assertId(vehicleId, "Vehicle ID");
  await requireOwnedVehicle(db, ownerId, id);
  return createExpenseForUser(db, ownerId, id, { ...expense, amount: Number(expense?.amount), notes: expense?.notes ?? "" }, null);
}

export async function updateMiniAppExpense(db, ownerId, vehicleId, expenseId, expense) {
  const vehicle = assertId(vehicleId, "Vehicle ID");
  const id = assertId(expenseId, "Expense ID");
  await requireOwnedVehicle(db, ownerId, vehicle);
  const current = await getExpenseForOwnerAndVehicle(db, id, ownerId, vehicle);
  if (!current) throw new MiniAppNotFoundError("Expense not found");
  return updateExpenseForUser(db, {
    ...current,
    ...expense,
    amount: Number(expense?.amount ?? current.amount),
    notes: expense?.notes ?? current.notes ?? ""
  }, id, ownerId, vehicle);
}

export async function deleteMiniAppExpense(db, ownerId, vehicleId, expenseId) {
  const vehicle = assertId(vehicleId, "Vehicle ID");
  const id = assertId(expenseId, "Expense ID");
  await requireOwnedVehicle(db, ownerId, vehicle);
  const current = await getExpenseForOwnerAndVehicle(db, id, ownerId, vehicle);
  if (!current) throw new MiniAppNotFoundError("Expense not found");
  return deleteExpenseForOwnerAndVehicle(db, id, ownerId, vehicle);
}

export async function createMiniAppMaintenance(db, ownerId, vehicleId, record) {
  const id = assertId(vehicleId, "Vehicle ID");
  await requireOwnedVehicle(db, ownerId, id);
  const saved = await createMaintenanceRecordForUser(db, ownerId, id, { ...record, cost: Number(record?.cost), notes: record?.notes ?? "" }, null);
  const intervalKm = Number(record?.interval_km);
  if (Number.isSafeInteger(intervalKm) && intervalKm >= 1000 && intervalKm <= 50000) {
    const mileage = await getVehicleMileageDetailsForUser(db, id, ownerId);
    const lastOilChangeMileage = Number(record?.mileage);
    if (mileage && Number.isSafeInteger(lastOilChangeMileage) && lastOilChangeMileage >= 0) {
      await setLastOilChangeMileageForUser(db, lastOilChangeMileage, id, ownerId, mileage.mileage);
      await setOilChangeIntervalForUser(db, intervalKm, id, ownerId);
    }
  }
  return saved;
}

export async function createMiniAppReminder(db, ownerId, vehicleId, title, reminderDate) {
  const id = assertId(vehicleId, "Vehicle ID");
  await requireOwnedVehicle(db, ownerId, id);
  return createReminderForUser(db, ownerId, id, title, reminderDate, null);
}

export async function createMiniAppDocument(db, ownerId, vehicleId, document) {
  const id = assertId(vehicleId, "Vehicle ID");
  await requireOwnedVehicle(db, ownerId, id);
  return createDocumentForUser(db, ownerId, id, { ...document, expiry_date: document?.expiry_date ?? null, notes: document?.notes ?? "" }, null);
}

export async function getMiniAppDocumentHistory(db, ownerId, vehicleId, documentId) {
  const vehicle = assertId(vehicleId, "Vehicle ID");
  const id = assertId(documentId, "Document ID");
  await requireOwnedVehicle(db, ownerId, vehicle);
  const document = await getDocumentForOwnerAndVehicle(db, id, ownerId, vehicle);
  if (!document) throw new MiniAppNotFoundError("Document not found");
  return getDocumentHistoryForOwnerAndVehicle(db, id, ownerId, vehicle);
}

export async function updateMiniAppDocument(db, ownerId, vehicleId, documentId, document) {
  const vehicle = assertId(vehicleId, "Vehicle ID");
  const id = assertId(documentId, "Document ID");
  await requireOwnedVehicle(db, ownerId, vehicle);
  const current = await getDocumentForOwnerAndVehicle(db, id, ownerId, vehicle);
  if (!current) throw new MiniAppNotFoundError("Document not found");
  return updateDocumentForUser(db, current, ownerId, vehicle, {
    ...document,
    expiry_date: document?.expiry_date !== undefined ? document.expiry_date : current.expiry_date,
    notes: document?.notes ?? current.notes ?? ""
  });
}

export async function deleteMiniAppDocument(db, ownerId, vehicleId, documentId) {
  const vehicle = assertId(vehicleId, "Vehicle ID");
  const id = assertId(documentId, "Document ID");
  await requireOwnedVehicle(db, ownerId, vehicle);
  const current = await getDocumentForOwnerAndVehicle(db, id, ownerId, vehicle);
  if (!current) throw new MiniAppNotFoundError("Document not found");
  return deleteDocumentWithHistory(db, current, ownerId, vehicle);
}

export async function updateMiniAppLanguage(db, ownerId, language) {
  if (!["kk", "ru", "en"].includes(language)) throw new RangeError("Unsupported language");
  return setUserLanguage(db, ownerId, language);
}
