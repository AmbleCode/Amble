import type { PendingSignOut } from "./pending-sign-out.js";

/**
 * Tells the computer that the account is Free or signed out. An empty withdrawal (a quit, a lost
 * network, a lapsed lease) says neither. An older computer rejects this shape and withdraws the
 * lease, which is what it does for an empty one.
 */
export const PLAN_FREE = Object.freeze({ plan: "free" });

export function createPlanDelivery(deps: {
  /** A Free answer or a sign-out the computer has not accepted yet. */
  pendingFree: PendingSignOut;
  signedIn(): boolean;
  post(body: unknown): Promise<unknown>;
}) {
  return {
    /** The service said Free, or the person signed out. Kept until accepted, across quits. */
    free: () => deps.pendingFree.set(),
    async deliver(lease: unknown): Promise<void> {
      const free = !lease && deps.pendingFree.pending();
      await deps.post(lease ?? (free ? PLAN_FREE : {}));
      // A lease that raced a sign-out must not forget it.
      if (free || (lease && deps.signedIn())) deps.pendingFree.clear();
    },
  };
}
