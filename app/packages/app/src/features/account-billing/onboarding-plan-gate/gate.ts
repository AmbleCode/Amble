import { normalizeTierId } from "@/features/account-billing/subscriptions/plans";

/**
 * Display guidance only: the relay refuses Free hosts at the server, so the first-time setup
 * says so up front instead of letting a Free person scan a code that cannot connect.
 * An unknown host plan (not yet reported, or an unrecognised id) keeps the relay offered.
 */
export function relayNeedsPaidPlan(hostTier: string | null | undefined): boolean {
  return normalizeTierId(hostTier) === "free";
}
