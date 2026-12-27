/**
 * Support-ticket persistence. Authorization remains explicit in every user-owned query.
 */

export async function listOpenTicketsForUser(db, telegramId) {
  const result = await db.prepare(
    "SELECT id, created_at FROM support_tickets WHERE user_telegram_id = ? AND status = 'open' ORDER BY updated_at DESC LIMIT 25"
  ).bind(telegramId).all();
  return result.results || [];
}

export async function listOpenSupportTickets(db) {
  const result = await db.prepare(
    "SELECT id, user_first_name, username FROM support_tickets WHERE status = 'open' ORDER BY updated_at DESC LIMIT 25"
  ).all();
  return result.results || [];
}

export async function createSupportTicket(db, telegramId, firstName, username, messageText) {
  const created = await db.prepare(
    "INSERT INTO support_tickets (user_telegram_id, user_first_name, username, status) VALUES (?, ?, ?, 'open')"
  ).bind(telegramId, firstName, username).run();
  const ticketId = Number(created.meta?.last_row_id);
  if (!Number.isInteger(ticketId) || ticketId <= 0) return null;

  await db.prepare(
    "INSERT INTO support_messages (ticket_id, sender_type, message_text) VALUES (?, 'user', ?)"
  ).bind(ticketId, messageText).run();
  await db.prepare(
    "UPDATE support_tickets SET updated_at = CURRENT_TIMESTAMP WHERE id = ?"
  ).bind(ticketId).run();

  return ticketId;
}

export async function getOpenTicketForUser(db, ticketId, telegramId) {
  return db.prepare(
    "SELECT id FROM support_tickets WHERE id = ? AND user_telegram_id = ? AND status = 'open'"
  ).bind(ticketId, telegramId).first();
}

export async function getSupportHistory(db, ticketId, limit) {
  if (limit !== 8 && limit !== 12) throw new RangeError("Unsupported support history limit");
  const result = await db.prepare(
    "SELECT sender_type, message_text FROM support_messages WHERE ticket_id = ? ORDER BY id DESC LIMIT ?"
  ).bind(ticketId, limit).all();
  return result.results || [];
}

export async function closeSupportTicketForUser(db, ticketId, telegramId) {
  return db.prepare(
    "UPDATE support_tickets SET status = 'closed', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_telegram_id = ?"
  ).bind(ticketId, telegramId).run();
}

export async function addUserMessageToSupportTicket(db, ticketId, telegramId, messageText) {
  const ticket = await getOpenTicketForUser(db, ticketId, telegramId);
  if (!ticket) return null;

  await db.prepare(
    "INSERT INTO support_messages (ticket_id, sender_type, message_text) VALUES (?, 'user', ?)"
  ).bind(ticket.id, messageText).run();
  await db.prepare(
    "UPDATE support_tickets SET updated_at = CURRENT_TIMESTAMP WHERE id = ?"
  ).bind(ticket.id).run();

  return ticket;
}

export async function getSupportTicketForAdminReply(db, ticketId) {
  return db.prepare(
    "SELECT user_telegram_id, status FROM support_tickets WHERE id = ?"
  ).bind(ticketId).first();
}

export async function addAdminMessageToSupportTicket(db, ticketId, messageText) {
  await db.prepare(
    "INSERT INTO support_messages (ticket_id, sender_type, message_text) VALUES (?, 'admin', ?)"
  ).bind(ticketId, messageText).run();
  return db.prepare(
    "UPDATE support_tickets SET updated_at = CURRENT_TIMESTAMP WHERE id = ?"
  ).bind(ticketId).run();
}

export async function closeSupportTicketByAdmin(db, ticketId) {
  return db.prepare(
    "UPDATE support_tickets SET status = 'closed', updated_at = CURRENT_TIMESTAMP WHERE id = ?"
  ).bind(ticketId).run();
}
