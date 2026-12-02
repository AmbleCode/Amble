import { PLAN_FACTS, normalizeTierId, type HeldTierId, type PaidTierId } from "./plans";

/**
 * Internal entitlement tiers (`packages/server/src/features/account-billing/entitlements/tier-limits.ts`)
 * as the app can observe them: the account-level free/paid baseline plus the two
 * self-serve paid tiers (`premium` is Amble Premium, `ai` is Amble Pro), `business` and
 * the contact-sales `enterprise` tier. The badge names a held plan like any other.
 */
export type DisplayTier = "free" | HeldTierId;

/**
 * User-facing plan names. `premium` and `ai` reuse the landing/plan-card names from
 * `plan-facts.json` so a badge can never drift from the upgrade copy. `free` is the
 * baseline. Business and Enterprise are not sold in the app; a held one is still named.
 */
const PAID_TIER_NAMES: ReadonlyMap<PaidTierId, string> = new Map(
  PLAN_FACTS.map((plan) => [plan.tier, plan.name] as const),
);

/** Accepts any tier id a host may send (COMPAT: `pro` reads as `ai`); unknown ids have no label. */
export function tierDisplayName(tier: DisplayTier | string | null | undefined): string | null {
  const id = normalizeTierId(tier);
  if (!id) return null;
  if (id === "free") return "Free";
  if (id === "business") return "Amble Business";
  if (id === "enterprise") return "Amble Enterprise";
  return PAID_TIER_NAMES.get(id) ?? null;
}

/**
 * The label a subscription badge may show, or null when it must stay hidden. A badge
 * renders only for a signed-in account whose verified billing tier is known, so loading,
 * signed-out and unreachable-billing states never claim a plan.
 */
export function subscriptionBadgeLabel(input: {
  known: boolean;
  connected: boolean;
  currentTier: DisplayTier | null;
}): string | null {
  if (!input.known || !input.connected) return null;
  return tierDisplayName(input.currentTier);
}
