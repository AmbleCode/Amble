import { isMacAppStoreDesktop } from "@/features/host-presence/host-distribution";
import { StoreRecipientConsentSection } from "./store-recipients";

export { requiresThirdPartyAiConsent } from "./gate";
export { platformRequiresThirdPartyAiConsent } from "./policy";

/** Section-level explanation, rendered as the header's info tip. */
export const THIRD_PARTY_AI_INTRO =
  "These features send your content to a third-party AI provider. They are off until you turn them on, and you can turn them off again at any time.";

/** Per-recipient permissions of the Mac App Store build. */
export function ThirdPartyAiConsentSection({ serverId }: { serverId?: string } = {}) {
  if (!serverId || !isMacAppStoreDesktop()) return null;
  return <StoreRecipientConsentSection serverId={serverId} />;
}
