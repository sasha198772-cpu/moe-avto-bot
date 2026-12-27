import {
  listOpenTicketsForUser,
  listOpenSupportTickets,
  createSupportTicket,
  getOpenTicketForUser,
  getSupportHistory,
  closeSupportTicketForUser,
  addUserMessageToSupportTicket,
  getSupportTicketForAdminReply,
  addAdminMessageToSupportTicket,
  closeSupportTicketByAdmin
} from "../data/support-tickets.js";

export {
  listOpenTicketsForUser,
  listOpenSupportTickets,
  createSupportTicket,
  getOpenTicketForUser,
  closeSupportTicketForUser,
  addUserMessageToSupportTicket,
  getSupportTicketForAdminReply,
  addAdminMessageToSupportTicket,
  closeSupportTicketByAdmin
};

export async function getUserSupportHistory(db, ticketId, telegramId, limit = 8) {
  const ticket = await getOpenTicketForUser(db, ticketId, telegramId);
  if (!ticket) return null;
  return {
    ticket,
    messages: await getSupportHistory(db, ticket.id, limit)
  };
}

export async function getAdminSupportHistory(db, ticketId, limit = 12) {
  return getSupportHistory(db, ticketId, limit);
}
