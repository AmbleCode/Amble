/**
 * The service refuses a merge that would exceed its budget with this one code. It is a
 * property of the account's accumulated state, not a transient fault, so callers use it
 * to stop retrying instead of backing off. Only the code is inspected; a service error
 * body is never surfaced.
 */
export const ACCOUNT_SYNC_LIMIT = "ACCOUNT_SYNC_LIMIT";
export function isCapacityRefusal(error: unknown): boolean {
  return error instanceof Error && error.message === ACCOUNT_SYNC_LIMIT;
}
