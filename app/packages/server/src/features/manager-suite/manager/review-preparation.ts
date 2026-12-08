import { isAbortError } from "../abort-error.js";
import { ManagerReviewError } from "../manager-review/contracts.js";
import { ManagerPeerError } from "../manager-peer/errors.js";
import { ManagerError } from "./errors.js";

export const REVIEW_PREPARATION_ATTEMPTS = 3;

/**
 * A review packet is prepared from live output and peer state. A preparation that was
 * canceled, superseded, or lost its peer connection did not produce a verdict, so the
 * same preparation can be attempted again. A ManagerError is a real refusal and is not
 * retried.
 */
export function isRetryableReviewPreparation(error: unknown): boolean {
  if (error instanceof ManagerReviewError) return true;
  if (error instanceof ManagerPeerError)
    return error.code === "MANAGER_PEER_UNAVAILABLE" || error.code === "MANAGER_PEER_EXPIRED";
  return isAbortError(error);
}

/**
 * Runs a bounded number of preparation attempts. After the last one the task surfaces
 * MANAGER_REVIEW_UNAVAILABLE with the final cause attached, so it leaves in_review with
 * the real reason instead of an anonymous MANAGER_REVIEW_REQUIRED.
 */
export async function prepareReviewWithRetry<T>(
  prepare: () => Promise<T>,
  attempts = REVIEW_PREPARATION_ATTEMPTS,
): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < Math.max(1, attempts); attempt++) {
    try {
      return await prepare();
    } catch (error) {
      if (!isRetryableReviewPreparation(error)) throw error;
      last = error;
    }
  }
  throw new ManagerError("MANAGER_REVIEW_UNAVAILABLE", last);
}
