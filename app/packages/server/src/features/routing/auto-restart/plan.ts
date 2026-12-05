/** One account a chat is waiting on, and what the provider said about it. */
export interface LimitedAccount {
  name: string;
  reason: "usage" | "rate";
  /** Epoch ms the provider reported; absent when it did not say. */
  resetsAt?: number;
}

export interface RestartPlan {
  /** Epoch ms the continuation is sent. */
  at: number;
  /** Epoch ms the provider reported usage returns; the grace and minimum delay are not applied. */
  resetsAt: number;
  account: string;
}

/** Providers round reset times down to the minute; wait a little so the limit has cleared. */
export const RESET_GRACE_MS = 30_000;
/** Never continue sooner than this, whatever a provider reports. */
export const MINIMUM_DELAY_MS = 60_000;

/**
 * The soonest reported reset among a chat's exhausted accounts. Null, meaning no automatic
 * continuation, unless at least one account hit a usage limit and some account reported a time
 * that is still ahead. A time is never invented.
 */
export function chooseRestart(
  accounts: readonly LimitedAccount[],
  now: number,
): RestartPlan | null {
  // Short request throttling on its own clears through ordinary retries.
  if (!accounts.some((account) => account.reason === "usage")) return null;
  let soonest: { name: string; resetsAt: number } | null = null;
  for (const { name, resetsAt } of accounts) {
    if (resetsAt === undefined || !Number.isFinite(resetsAt) || resetsAt <= now) continue;
    if (!soonest || resetsAt < soonest.resetsAt) soonest = { name, resetsAt };
  }
  if (!soonest) return null;
  return {
    at: Math.max(soonest.resetsAt + RESET_GRACE_MS, now + MINIMUM_DELAY_MS),
    resetsAt: soonest.resetsAt,
    account: soonest.name,
  };
}
