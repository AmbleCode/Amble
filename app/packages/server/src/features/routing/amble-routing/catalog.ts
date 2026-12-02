import { connectionSwitchingSource } from "@getpaseo/protocol/connection-switching";
import { directKeySource } from "@getpaseo/protocol/direct-key-sources";
import {
  providerSwitchingSource,
  type SwitchableProvider,
} from "@getpaseo/protocol/provider-switching";
import type { CredentialClass, RoutingConnection } from "./policy.js";

export interface RoutingProviderDefinition extends SwitchableProvider {
  label?: string;
  enabled?: boolean;
}

/**
 * Describe a registered provider as a routing connection. The service is the native session
 * owner: connections of one model service (a login and a key for the same agent) share it and
 * can resume one native session; everything else is its own service.
 */
export function describeRoutingConnection(
  providerId: string,
  definition: RoutingProviderDefinition | undefined,
  enabled = true,
): RoutingConnection | undefined {
  if (!definition) return undefined;
  let credentialClass: CredentialClass = "other";
  if (definition.cliAccountSource) credentialClass = "subscription";
  else if (definition.directKeySource) credentialClass = "api-key";
  const label = definition.label?.trim();
  const vendor = vendorOf(definition);
  return {
    providerId,
    // Profiles that share one native login home share its sessions; otherwise only the same
    // connection does. Adapter-declared cross-connection resume is not available yet.
    sessionOwner: definition.cliAccountKey
      ? `home:${definition.cliAccountKey}`
      : `connection:${providerId}`,
    service:
      connectionSwitchingSource(definition) ?? providerSwitchingSource(definition) ?? providerId,
    credentialClass,
    ...(vendor ? { vendor } : {}),
    available: enabled && definition.enabled !== false,
    ...(label ? { displayName: label } : {}),
  };
}

/** Only vendors that carry a list warning are named; this reads ids, never credentials. */
function vendorOf(definition: RoutingProviderDefinition): string | undefined {
  if (definition.cliAccountSource === "copilot") return "github-copilot";
  const source = definition.directKeySource
    ? directKeySource(definition.directKeySource)
    : undefined;
  return source?.modelProvider === "openrouter" ? "openrouter" : undefined;
}
