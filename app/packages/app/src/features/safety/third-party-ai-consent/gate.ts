import { Platform } from "react-native";
import { getDesktopDistribution } from "@/features/host-presence/host-distribution";
import { platformRequiresThirdPartyAiConsent } from "./policy";

/** Whether this runtime is one where a store requires third-party AI permissions. */
export const requiresThirdPartyAiConsent = platformRequiresThirdPartyAiConsent(
  Platform.OS,
  getDesktopDistribution(),
);
