import type { ServerInfoStatusPayload } from "../../../server/messages.js";
import { resolveHostDistribution } from "./edition.js";
import type { HostDistribution } from "./policy.js";

type Features = NonNullable<ServerInfoStatusPayload["features"]>;

/** What a Mac App Store host refuses (policy.ts), so server_info must not offer it. */
const MAC_APP_STORE_OFF: Partial<Features> = {
  providerInstallation: false,
  providerInstallConsent: false,
  providerCliAccounts: false,
  providerClaudeAccounts: false,
  providerNativeAccounts: [],
  connectedCliAgents: false,
  cliToolDiscovery: false,
  pluginManagement: false,
  pluginGitManagement: false,
  pluginSourceInstallation: false,
  pluginAddonDownload: false,
  pluginSourceUpdates: false,
  pluginTrustedUpdates: false,
  pluginGlobalSwitch: false,
  pluginConnectedAccounts: false,
  nativeProjectSetup: false,
  storePublish: false,
  storePublishActions: false,
  storePublishWeb: false,
};

/** Applies the host edition's restrictions to an assembled server_info payload. */
export function applyHostEditionFeatures<T extends { features?: Features }>(
  payload: T,
  distribution: HostDistribution = resolveHostDistribution(),
): T {
  if (distribution.edition !== "mac-app-store-host" || !payload.features) return payload;
  return { ...payload, features: { ...payload.features, ...MAC_APP_STORE_OFF } };
}
