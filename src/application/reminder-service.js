export {
  listUpcomingReminders,
  createReminder
} from "../data/reminders.js";


import { parseISODate, getKazakhstanToday } from "../domain/dates.js";
import { createReminder as insertReminder } from "../data/reminders.js";

export async function createReminderForUser(db, telegramId, vehicleId, title, reminderDate, updateId) {
  if (typeof title !== "string" || !title.trim() || title.length > 120) {
    throw new RangeError("Reminder title must contain 1 to 120 characters");
  }
  if (!parseISODate(reminderDate)) {
    throw new RangeError("Reminder date must be a valid ISO calendar date");
  }
  if (reminderDate < getKazakhstanToday()) {
    throw new RangeError("Reminder date cannot be in the past");
  }
  return insertReminder(db, telegramId, vehicleId, title, reminderDate, updateId);
}
