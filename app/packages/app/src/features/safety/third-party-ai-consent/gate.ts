import { Platform } from "react-native";
import { getDesktopDistribution } from "@/features/host-presence/host-distribution";
import { isProviderAllowedByConsentPolicy, platformRequiresThirdPartyAiConsent } from "./policy";
import {
  THIRD_PARTY_AI_PROVIDERS,
  type ThirdPartyAiProvider,
  type ThirdPartyAiProviderId,
} from "./providers";
import { useThirdPartyAiConsent } from "./store";

/** Whether this runtime must show and enforce the third-party-AI opt-in. */
export const requiresThirdPartyAiConsent = platformRequiresThirdPartyAiConsent(
  Platform.OS,
  getDesktopDistribution(),
);

/**
 * Shown wherever a gated feature is unavailable, so the next step is always visible.
 * The consent platforms use the host settings sidebar, which
 * names this destination **AI & agents** (`ai`) and the switches live on its
 * **Connections** tab. `providers` is only a routable legacy slug and is not listed.
 */
export const THIRD_PARTY_AI_DISABLED_MESSAGE =
  "Turn on third-party AI in Settings > AI & Agents > Connections.";

/** Shown only when the connected computer would send dictation audio to the hosted provider. */
export const DICTATION_THIRD_PARTY_AI_MESSAGE =
  "Dictation sends audio to Groq. Turn on Groq in Settings > AI & Agents > Connections.";

/**
 * Whether a provider may receive user data. Call this at send time: permission is a
 * switch the user controls, so it can be withdrawn between two shares.
 */
export function isThirdPartyAiAllowed(id: ThirdPartyAiProviderId): boolean {
  return isProviderAllowedByConsentPolicy(
    requiresThirdPartyAiConsent,
    useThirdPartyAiConsent.getState().grantedProviderIds,
    id,
  );
}

/** Throws with actionable copy when the user has not granted the provider. */
export function assertThirdPartyAiAllowed(id: ThirdPartyAiProviderId): void {
  if (isThirdPartyAiAllowed(id)) return;
  const { vendor } = thirdPartyAiProviderLocal(id);
  throw new Error(`Sharing with ${vendor} is off. ${THIRD_PARTY_AI_DISABLED_MESSAGE}`);
}

function thirdPartyAiProviderLocal(id: ThirdPartyAiProviderId): ThirdPartyAiProvider {
  const provider = THIRD_PARTY_AI_PROVIDERS.find((entry) => entry.id === id);
  if (!provider) throw new Error(`Unknown third-party AI provider: ${id}`);
  return provider;
}
