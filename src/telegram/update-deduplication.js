/**
 * Telegram update idempotency adapter.
 * This persistence is specific to webhook delivery and response replay.
 */
export {
  claimProcessedUpdate,
  getProcessedUpdateResponse,
  saveProcessedUpdateResponse,
  releaseProcessedUpdateClaim
} from "../data/processed-updates.js";
