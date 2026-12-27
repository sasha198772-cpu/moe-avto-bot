/**
 * Telegram conversation-state adapter.
 * Conversation steps belong to Telegram's chat interaction flow, not to the
 * reusable vehicle/account application services.
 */
export {
  saveUserState,
  getUserState,
  clearUserState,
  getActiveVehicleOrSupportWorkflowState
} from "../data/user-states.js";
