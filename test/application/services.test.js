import test from "node:test";
import assert from "node:assert/strict";
import * as vehicles from "../../src/application/vehicle-service.js";
import * as expenses from "../../src/application/expense-service.js";
import * as maintenance from "../../src/application/maintenance-service.js";
import * as reminders from "../../src/application/reminder-service.js";
import * as documents from "../../src/application/document-service.js";
import * as support from "../../src/application/support-service.js";
import * as users from "../../src/application/user-service.js";
import * as account from "../../src/application/account-service.js";
import * as updates from "../../src/application/telegram-update-service.js";
import * as conversationState from "../../src/telegram/conversation-state.js";

test("application services expose the feature operations used by Telegram and future API adapters", () => {
  const required = [
    [vehicles, ["getActiveVehicle","listVehiclesForUser","setActiveVehicleForUser","registerVehicleForUser","updateVehicleForUserValidated","updateCurrentMileageForUser","setLastOilChangeMileageForUser","setOilChangeIntervalForUser","createVehicleForUser","updateVehicleForUser","deleteVehicleAndRelatedRecords","saveVehiclePhotoForOwner"]],
    [expenses, ["listExpensesForEdit","listExpenseHistory","getExpenseTotals","createExpenseForUser","updateExpenseForUser","updateExpenseForOwnerAndVehicle","deleteExpenseForOwnerAndVehicle"]],
    [maintenance, ["getLatestMaintenanceForVehicle","listMaintenanceHistory","getMaintenanceTotals","createMaintenanceRecordForUser","createMaintenanceRecord"]],
    [reminders, ["listUpcomingReminders","createReminderForUser","createReminder"]],
    [documents, ["listDocumentsForVehicle","getDocumentForOwnerAndVehicle","getDocumentHistoryForOwnerAndVehicle","createDocumentForUser","updateDocumentForUser","createDocument","updateDocumentWithHistory","deleteDocumentWithHistory"]],
    [support, ["listOpenTicketsForUser","createSupportTicket","getOpenTicketForUser","getUserSupportHistory","getAdminSupportHistory","addUserMessageToSupportTicket"]],
    [users, ["getUserLanguage","setUserLanguage","getUserProfileData"]],
    [conversationState, ["saveUserState","getUserState","clearUserState","getActiveVehicleOrSupportWorkflowState"]],
    [account, ["deleteAccountData"]],
    [updates, ["claimProcessedUpdate","getProcessedUpdateResponse","saveProcessedUpdateResponse","releaseProcessedUpdateClaim"]]
  ];
  for (const [service, names] of required) {
    for (const name of names) assert.equal(typeof service[name], "function", name + " must be exposed by its application service");
  }
});
