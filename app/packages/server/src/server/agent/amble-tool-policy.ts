import type { ProviderAmbleToolsPolicy } from "@amble/protocol/provider-config";

interface ProviderAmbleToolSettings {
  ambleTools?: ProviderAmbleToolsPolicy;
}

export function resolveAmbleToolPolicy(
  providerId: string,
  providerSettings: Readonly<Record<string, ProviderAmbleToolSettings>> | undefined,
): ProviderAmbleToolsPolicy | undefined {
  return providerSettings?.[providerId]?.ambleTools;
}

export function isAmbleToolEnabled(
  policy: ProviderAmbleToolsPolicy | undefined,
  toolName: string,
): boolean {
  if (toolName === "speak") {
    return true;
  }
  if (!isAmbleToolPolicyEnabled(policy)) {
    return false;
  }
  return !policy?.disabledTools?.includes(toolName);
}

export function isAmbleToolPolicyEnabled(policy: ProviderAmbleToolsPolicy | undefined): boolean {
  return policy?.enabled !== false;
}
