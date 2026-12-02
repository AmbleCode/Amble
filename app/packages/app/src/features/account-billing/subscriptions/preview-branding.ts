import type { HeldTierId } from "./plans";

/**
 * Free-tier preview branding.
 *
 * Fail closed: an unknown or unavailable tier shows no branding. Branding is a benefit of
 * the free plan, so a paid or unresolved account must never see it.
 */
export function showsPreviewSplash(tier: HeldTierId | "free" | null | undefined): boolean {
  return tier === "free";
}
