import { getActiveVehicle, getVehicleCardForUser, getVehicleMileageDetailsForUser, getOilChangeSettings, listVehicleCardsForUser, setActiveVehicleForUser, registerVehicleForUser, updateVehicleForUserValidated, deleteVehicleAndRelatedRecords, updateCurrentMileageForUser, setLastOilChangeMileageForUser, setOilChangeIntervalForUser } from "./vehicle-service.js";
import { getUserLanguage, getUserProfileData, countVehicleOwners, setUserLanguage } from "./user-service.js";
import { listExpenseHistory, getExpenseTotals, getExpenseForOwnerAndVehicle, createExpenseForUser, updateExpenseForUser, deleteExpenseForOwnerAndVehicle } from "./expense-service.js";
import { getLatestMaintenanceForVehicle, listMaintenanceHistory, getMaintenanceTotals, createMaintenanceRecordForUser } from "./maintenance-service.js";
import { listUpcomingReminders, createReminderForUser } from "./reminder-service.js";
import { listDocumentsForVehicle, getDocumentForOwnerAndVehicle, getDocumentHistoryForOwnerAndVehicle, createDocumentForUser, updateDocumentForUser, deleteDocumentWithHistory } from "./document-service.js";
import { listOilChangeSettingsForVehicle, upsertOilChangeSettings, deleteOilChangeSettings } from "../data/oil-change-settings.js";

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


function oilDateToStorage(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RangeError("Oil change date must be a valid date");
  }
  const [year, month, day] = value.split("-");
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) {
    throw new RangeError("Oil change date must be a valid date");
  }
  return `${day}.${month}.${year}`;
}

async function getOilMaintenanceRecords(db, ownerId, vehicleId, oilType = "engine") {
  const result = await db.prepare(
    "SELECT id, service_name, service_date, mileage, cost, notes FROM maintenance WHERE telegram_id = ? AND vehicle_id = ?"
  ).bind(ownerId, vehicleId).all();
  return (result.results || []).filter((item) => {
    const label = `${item.service_name || ""} ${item.notes || ""}`;
    if (!/масл|oil/i.test(label)) return false;
    const transmission = /короб|transmission|gearbox/i.test(label);
    return oilType === "transmission" ? transmission : !transmission;
  });
}

export async function getMiniAppBootstrap(db, ownerId) {
  const [profile, vehicles, activeVehicle, language, communityCount] = await Promise.all([
    getUserProfileData(db, ownerId),
    listVehicleCardsForUser(db, ownerId),
    getActiveVehicle(db, ownerId),
    getUserLanguage(db, ownerId),
    countVehicleOwners(db)
  ]);
  return {
    user: { telegramId: String(ownerId), language: ["kk", "ru", "en"].includes(language) ? language : "ru" },
    communityCount: Number(communityCount?.total || 0),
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
  const [mileage, legacyOil, oils, expenses, expenseTotals, maintenance, maintenanceTotals, latestMaintenance, reminders, documents] = await Promise.all([
    getVehicleMileageDetailsForUser(db, vehicle.id, ownerId),
    getOilChangeSettings(db, vehicle.id, ownerId),
    listOilChangeSettingsForVehicle(db, vehicle.id, ownerId),
    listExpenseHistory(db, ownerId, vehicle.id),
    getExpenseTotals(db, ownerId, vehicle.id),
    listMaintenanceHistory(db, ownerId, vehicle.id),
    getMaintenanceTotals(db, ownerId, vehicle.id),
    getLatestMaintenanceForVehicle(db, ownerId, vehicle.id),
    listUpcomingReminders(db, ownerId, vehicle.id),
    listDocumentsForVehicle(db, ownerId, vehicle.id)
  ]);
  const engineOil = oils.find((item) => item.oil_type === "engine");
  const oil = engineOil ? {
    oil_change_mileage: engineOil.last_change_mileage,
    oil_change_interval_km: engineOil.interval_km,
    last_change_date: engineOil.last_change_date,
    notes: engineOil.notes,
    oil_change_notified: engineOil.notified
  } : legacyOil;
  return { vehicle, mileage, oil, oils, expenses, expenseTotals, maintenance, maintenanceTotals, latestMaintenance, reminders, documents };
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
  const oilType = values?.oilType === "transmission" ? "transmission" : values?.oilType === "engine" || !values?.oilType ? "engine" : null;
  if (!oilType) throw new RangeError("Oil type must be engine or transmission");
  if (!values || !Number.isSafeInteger(values.lastOilChangeMileage) || !Number.isInteger(values.intervalKm)) {
    throw new RangeError("Oil change mileage and interval are required");
  }
  if (values.intervalKm < 1000 || values.intervalKm > 50000) {
    throw new RangeError("Oil change interval must be between 1000 and 50000 km");
  }
  if (values.lastOilChangeMileage > Number(current.mileage)) {
    throw new RangeError("Last oil change mileage cannot exceed current mileage");
  }
  const serviceDate = oilDateToStorage(values.lastOilChangeDate);
  const notes = String(values.notes ?? "").trim();
  await upsertOilChangeSettings(db, ownerId, id, {
    oilType,
    lastOilChangeDate: serviceDate,
    lastOilChangeMileage: values.lastOilChangeMileage,
    intervalKm: values.intervalKm,
    notes
  });
  if (oilType === "engine") {
    await setLastOilChangeMileageForUser(db, values.lastOilChangeMileage, id, ownerId, current.mileage);
    await setOilChangeIntervalForUser(db, values.intervalKm, id, ownerId);
  }
  const records = await getOilMaintenanceRecords(db, ownerId, id, oilType);
  const latest = records.sort((a, b) => Number(b.id) - Number(a.id))[0];
  const serviceName = oilType === "transmission" ? "Замена масла в коробке передач" : "Замена моторного масла";
  if (latest) {
    await db.prepare(
      "UPDATE maintenance SET service_name = ?, service_date = ?, mileage = ?, notes = ? WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
    ).bind(serviceName, serviceDate, values.lastOilChangeMileage, notes, latest.id, ownerId, id).run();
  } else {
    await createMaintenanceRecordForUser(db, ownerId, id, {
      service_name: serviceName,
      service_date: serviceDate,
      mileage: values.lastOilChangeMileage,
      cost: 0,
      notes
    }, null);
  }
  return listOilChangeSettingsForVehicle(db, id, ownerId);
}

export async function deleteMiniAppOilSettings(db, ownerId, vehicleId, oilType = "engine") {
  const id = assertId(vehicleId, "Vehicle ID");
  await requireOwnedVehicle(db, ownerId, id);
  if (!["engine", "transmission"].includes(oilType)) throw new RangeError("Oil type must be engine or transmission");
  const records = await getOilMaintenanceRecords(db, ownerId, id, oilType);
  const statements = records.map((record) => db.prepare(
    "DELETE FROM maintenance WHERE id = ? AND telegram_id = ? AND vehicle_id = ?"
  ).bind(record.id, ownerId, id));
  statements.push(db.prepare(
    "DELETE FROM oil_change_settings WHERE telegram_id = ? AND vehicle_id = ? AND oil_type = ?"
  ).bind(ownerId, id, oilType));
  if (oilType === "engine") {
    statements.push(db.prepare(
      "UPDATE vehicles SET oil_change_mileage = NULL, oil_change_interval_km = NULL, oil_change_notified = 0 WHERE id = ? AND telegram_id = ?"
    ).bind(id, ownerId));
  }
  await db.batch(statements);
  return { deletedHistoryRecords: records.length, oilType };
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
  return createMaintenanceRecordForUser(db, ownerId, id, { ...record, cost: Number(record?.cost), notes: record?.notes ?? "" }, null);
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
