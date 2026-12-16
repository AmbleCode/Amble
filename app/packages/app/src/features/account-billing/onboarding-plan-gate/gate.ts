import { normalizeTierId } from "@/features/account-billing/subscriptions";

/**
 * Display guidance only: signed-in Free and paid hosts may both connect through the relay.
 * Retained as a named helper for existing callers.
 */
export function relayNeedsPaidPlan(_hostTier: string | null | undefined): boolean {
  void normalizeTierId;
  return false;
}
