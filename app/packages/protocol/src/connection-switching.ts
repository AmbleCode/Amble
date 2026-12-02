import { DIRECT_KEY_SOURCES, directKeySource } from "./direct-key-sources.js";
import { requiresNativeAccountService } from "./native-cli-accounts.js";
import { providerSwitchingSource, type SwitchableProvider } from "./provider-switching.js";
import { selectAutomaticKeys, type AutomaticKeySelection } from "./automatic-key-selection.js";

/** Combine authentication methods only within the same native adapter and model service. */
export function connectionSwitchingSource(provider: SwitchableProvider | null | undefined) {
  const legacy = providerSwitchingSource(provider);
  if (!legacy) return undefined;
  if (provider?.cliAccountSource) return `connections:${legacy.slice(4)}`;
  const key = provider?.directKeySource && directKeySource(provider.directKeySource);
  if (!key) return legacy;
  return `connections:${key.agent}${requiresNativeAccountService(key.agent) ? `:${key.modelProvider}` : ""}`;
}

/** Existing conversations keep their original pools until a combined list is explicitly saved. */
export function activeConnectionSwitchingSource(
  provider: SwitchableProvider | null | undefined,
  selection: AutomaticKeySelection | null | undefined,
) {
  const combined = connectionSwitchingSource(provider);
  return combined && selection && Object.hasOwn(selection, combined)
    ? combined
    : providerSwitchingSource(provider);
}

export function selectConnectionSwitchingProviders<T extends SwitchableProvider & { id: string }>(
  providers: readonly T[],
  source: string,
  selection: AutomaticKeySelection | null | undefined,
  preferredLegacySource?: string,
): T[] {
  if (selection === null) return [];
  const candidates = providers.filter((entry) => connectionSwitchingSource(entry) === source);
  if (selection && Object.hasOwn(selection, source))
    return selectAutomaticKeys(candidates, source, selection);
  const legacySource =
    preferredLegacySource ??
    providerSwitchingSource(candidates.find((entry) => entry.cliAccountSource) ?? candidates[0]);
  return legacySource
    ? selectAutomaticKeys(
        candidates.filter((entry) => providerSwitchingSource(entry) === legacySource),
        legacySource,
        selection,
      )
    : [];
}

/** Mirror membership for older hosts, whose own eligibility filters still separate methods. */
export function withConnectionSwitchingSelection(
  selection: AutomaticKeySelection | null | undefined,
  source: string,
  ids: string[],
): AutomaticKeySelection {
  const next = { ...selection, [source]: ids };
  if (!source.startsWith("connections:")) return next;
  next[`cli:${source.slice("connections:".length)}`] = ids;
  for (const key of DIRECT_KEY_SOURCES) {
    if (connectionSwitchingSource({ directKeySource: key.id }) === source) next[key.id] = ids;
  }
  return next;
}

/** An older client's edit of its original pool must still affect a saved combined list. */
export function reconcileConnectionSwitchingSelection<
  T extends SwitchableProvider & { id: string },
>(
  previous: AutomaticKeySelection | null | undefined,
  next: AutomaticKeySelection,
  providers: readonly T[],
): AutomaticKeySelection {
  let result = next;
  for (const source of Object.keys(next).filter((entry) => entry.startsWith("connections:"))) {
    if (JSON.stringify(previous?.[source]) !== JSON.stringify(next[source])) {
      result = withConnectionSwitchingSelection(result, source, next[source]);
      continue;
    }
    const candidates = providers.filter((entry) => connectionSwitchingSource(entry) === source);
    const changed = candidates.some((entry) => {
      const legacy = providerSwitchingSource(entry)!;
      return JSON.stringify(previous?.[legacy]) !== JSON.stringify(next[legacy]);
    });
    if (!changed) continue;
    const included = candidates.filter((entry) => {
      const legacy = providerSwitchingSource(entry)!;
      return Object.hasOwn(next, legacy)
        ? next[legacy].includes(entry.id)
        : next[source].includes(entry.id);
    });
    result = withConnectionSwitchingSelection(
      result,
      source,
      included.map((entry) => entry.id),
    );
  }
  return result;
}
