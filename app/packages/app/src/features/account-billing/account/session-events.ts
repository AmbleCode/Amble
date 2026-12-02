/** Synchronous account-lifetime fact; credentials and identity never cross it.
 * Only provable first startup discovery may retain same-account durable drafts.
 * Existing notifications default to retirement, including explicit sign-out. */
export type AccountSessionReason = "initial-discovery" | "retirement";
const listeners = new Set<(reason: AccountSessionReason) => void>();

export function subscribeAccountSession(
  listener: (reason: AccountSessionReason) => void,
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notifyAccountSession(reason: AccountSessionReason = "retirement"): void {
  // Deliver to the starting subscriptions even if a callback changes the set.
  const pendingListeners = Array.from(listeners);
  for (const listener of pendingListeners) {
    try {
      listener(reason);
    } catch {
      // A retired UI subscriber must not interrupt credential cleanup or keep
      // the remaining owners from observing an account transition.
    }
  }
}
