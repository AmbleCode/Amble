import { requiresNativeAccountService, type NativeAccountProvider } from "./native-cli-accounts.js";

/** API keys and native logins are deliberately different switching pools. */
export interface SwitchableProvider {
  directKeySource?: string;
  cliAccountSource?: NativeAccountProvider;
  cliAccountService?: string;
  cliAccountKey?: string;
}

export function providerSwitchingSource(
  provider: SwitchableProvider | null | undefined,
): string | undefined {
  if (!provider?.cliAccountSource) return provider?.directKeySource;
  if (!requiresNativeAccountService(provider.cliAccountSource))
    return `cli:${provider.cliAccountSource}`;
  const service = provider.cliAccountService;
  return service && /^[a-z0-9][a-z0-9._-]{0,99}$/.test(service)
    ? `cli:${provider.cliAccountSource}:${service}`
    : undefined;
}

/** Two profiles using the same login home do not provide another account. */
export function distinctSwitchingProviders<T extends SwitchableProvider>(
  providers: readonly T[],
): T[] {
  const homes = new Set<string>();
  return providers.filter((provider) => {
    if (!provider.cliAccountKey) return true;
    if (homes.has(provider.cliAccountKey)) return false;
    homes.add(provider.cliAccountKey);
    return true;
  });
}
