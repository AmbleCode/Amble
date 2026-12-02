import type { ThirdPartyAiProviderId } from "./providers";
import type { DesktopDistribution } from "@/features/host-presence/host-distribution";

/**
 * The per-provider disclosure and opt-in satisfy Apple's App Store requirement
 * (Guideline 5.1.2(i)) and Google Play's User Data policy for third-party AI
 * integrations. Store desktop uses the same reachable per-provider switches;
 * ordinary web and direct desktop retain their existing behavior.
 */
export function platformRequiresThirdPartyAiConsent(
  platform: string,
  distribution: DesktopDistribution = "direct",
): boolean {
  return platform === "ios" || platform === "android" || distribution === "mac-app-store-host";
}

/**
 * Whether `id` may receive user data under a consent policy. A platform that does
 * not require the opt-in allows every provider; a platform that does require it
 * allows only the providers the user granted.
 */
export function isProviderAllowedByConsentPolicy(
  requiresConsent: boolean,
  grantedProviderIds: readonly ThirdPartyAiProviderId[],
  id: ThirdPartyAiProviderId,
): boolean {
  return requiresConsent ? grantedProviderIds.includes(id) : true;
}
