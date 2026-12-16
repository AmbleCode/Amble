import { useCallback } from "react";
import { Text, View } from "react-native";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
import { requiresThirdPartyAiConsent } from "./gate";
import { isProviderAllowedByConsentPolicy } from "./policy";
import {
  THIRD_PARTY_AI_PROVIDERS,
  type ThirdPartyAiProvider,
  type ThirdPartyAiProviderId,
} from "./providers";
import { useThirdPartyAiConsent } from "./store";
import { isMacAppStoreDesktop } from "@/features/host-presence/host-distribution";
import { StoreRecipientConsentSection } from "./store-recipients";

export {
  THIRD_PARTY_AI_PROVIDERS,
  thirdPartyAiProvider,
  type ThirdPartyAiProvider,
  type ThirdPartyAiProviderId,
} from "./providers";
export { useThirdPartyAiConsent } from "./store";
export {
  assertThirdPartyAiAllowed,
  DICTATION_THIRD_PARTY_AI_MESSAGE,
  isThirdPartyAiAllowed,
  requiresThirdPartyAiConsent,
  THIRD_PARTY_AI_DISABLED_MESSAGE,
} from "./gate";
export { isProviderAllowedByConsentPolicy, platformRequiresThirdPartyAiConsent } from "./policy";

/**
 * Reactive form of `isThirdPartyAiAllowed` for UI that must re-render when the
 * user flips a switch: the composer's voice controls and dictation availability.
 * The non-reactive read stays the authority at the actual send/start boundary.
 */
export function useThirdPartyAiAllowed(id: ThirdPartyAiProviderId): boolean {
  const grantedProviderIds = useThirdPartyAiConsent((state) => state.grantedProviderIds);
  return isProviderAllowedByConsentPolicy(requiresThirdPartyAiConsent, grantedProviderIds, id);
}

/** Section-level explanation, rendered as the header's info tip. */
export const THIRD_PARTY_AI_INTRO =
  "These features send your content to a third-party AI provider. They are off until you turn them on, and you can turn them off again at any time.";

/**
 * Settings section: one switch per third-party AI provider, with the disclosure the
 * guideline asks for immediately beside it. Off by default; turning a switch off stops
 * the next share because every call site re-checks at send time. Renders only where
 * the platform requires the opt-in (see `requiresThirdPartyAiConsent`).
 */
export function ThirdPartyAiConsentSection({ serverId }: { serverId?: string } = {}) {
  const grantedProviderIds = useThirdPartyAiConsent((state) => state.grantedProviderIds);
  const accept = useThirdPartyAiConsent((state) => state.accept);
  const revoke = useThirdPartyAiConsent((state) => state.revoke);
  const setAllowed = useCallback(
    (id: ThirdPartyAiProviderId, allowed: boolean) => (allowed ? accept(id) : revoke(id)),
    [accept, revoke],
  );

  if (!requiresThirdPartyAiConsent) return null;

  return (
    <>
      <View style={settingsStyles.card}>
        {THIRD_PARTY_AI_PROVIDERS.map((provider, index) => (
          <ProviderConsentRow
            key={provider.id}
            provider={provider}
            granted={grantedProviderIds.includes(provider.id)}
            onSetAllowed={setAllowed}
            isFirst={index === 0}
          />
        ))}
      </View>
      {serverId && isMacAppStoreDesktop() ? (
        <StoreRecipientConsentSection serverId={serverId} />
      ) : null}
    </>
  );
}

function ProviderConsentRow({
  provider,
  granted,
  onSetAllowed,
  isFirst,
}: {
  provider: ThirdPartyAiProvider;
  granted: boolean;
  onSetAllowed(id: ThirdPartyAiProviderId, allowed: boolean): void;
  isFirst: boolean;
}) {
  const handleChange = useCallback(
    (next: boolean) => onSetAllowed(provider.id, next),
    [onSetAllowed, provider.id],
  );
  return (
    <View style={[settingsStyles.row, !isFirst && settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{provider.vendor}</Text>
        <Text style={settingsStyles.rowHint}>
          Sends {provider.dataLabel} to {provider.vendor} to {provider.purpose}.
        </Text>
      </View>
      <Switch
        value={granted}
        accessibilityLabel={`Allow ${provider.vendor}`}
        onValueChange={handleChange}
      />
    </View>
  );
}
