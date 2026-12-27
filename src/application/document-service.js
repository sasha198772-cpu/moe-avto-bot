export {
  listDocumentsForVehicle,
  getDocumentForOwnerAndVehicle,
  getDocumentHistoryForOwnerAndVehicle,
  createDocument,
  updateDocumentWithHistory,
  deleteDocumentWithHistory
} from "../data/documents.js";


import { parseISODate, getKazakhstanToday } from "../domain/dates.js";
import {
  createDocument as insertDocument,
  updateDocumentWithHistory as updateDocumentRecord
} from "../data/documents.js";

function assertDocument(document) {
  if (!document || typeof document.document_type !== "string" || !document.document_type.trim()) {
    throw new TypeError("Document type is required");
  }
  if (document.expiry_date !== null && document.expiry_date !== undefined) {
    if (!parseISODate(document.expiry_date)) {
      throw new RangeError("Document expiry date must be a valid ISO calendar date");
    }
    if (document.expiry_date < getKazakhstanToday()) {
      throw new RangeError("Document expiry date cannot be in the past");
    }
  }
  if (document.notes !== undefined && typeof document.notes !== "string") {
    throw new TypeError("Document notes must be a string");
  }
}

export async function createDocumentForUser(db, telegramId, vehicleId, document, updateId) {
  assertDocument(document);
  return insertDocument(db, telegramId, vehicleId, document, updateId);
}

export async function updateDocumentForUser(db, current, telegramId, vehicleId, document) {
  assertDocument({ ...document, document_type: current.document_type });
  return updateDocumentRecord(db, current, telegramId, vehicleId, document);
}
