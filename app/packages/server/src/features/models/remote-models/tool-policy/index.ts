import type { ProviderOverride } from "@getpaseo/protocol/provider-config";

/** Generated managed profiles predate their execution-host Amble tool adapter. */
export function migrateManagedRemoteToolPolicy(
  providerId: string,
  provider: ProviderOverride,
): ProviderOverride {
  if (
    provider.extends !== "remote" ||
    !/^remote-[a-f0-9]{24}$/.test(providerId) ||
    provider.params !== undefined ||
    provider.paseoTools?.enabled !== false ||
    provider.paseoTools.disabledTools !== undefined
  )
    return provider;
  return {
    ...provider,
    paseoTools: { enabled: true },
    params: { ambleRemoteToolsPolicyVersion: 1 },
  };
}

/** Repair the old generated native profile once; subsequent user choices survive reload. */
export function migrateNativeRemoteToolPolicy(
  providerId: string,
  provider: ProviderOverride,
): ProviderOverride {
  if (
    provider.extends !== "remote" ||
    provider.params?.ambleRemoteExecutor !== "opencode" ||
    provider.params.ambleRemoteToolsPolicyVersion !== undefined ||
    !/^remote-[a-f0-9]{24}-opencode$/.test(providerId)
  )
    return provider;
  const generatedDisable =
    provider.paseoTools?.enabled === false &&
    provider.paseoTools.disabledTools === undefined &&
    Object.keys(provider.params).length === 1;
  return {
    ...provider,
    ...(generatedDisable ? { paseoTools: { enabled: true } } : {}),
    params: { ...provider.params, ambleRemoteToolsPolicyVersion: 1 },
  };
}
