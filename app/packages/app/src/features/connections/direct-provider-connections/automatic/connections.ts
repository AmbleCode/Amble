import type { AutomaticKeySelection } from "@getpaseo/protocol/automatic-key-selection";
import {
  connectionSwitchingSource,
  selectConnectionSwitchingProviders,
} from "@getpaseo/protocol/connection-switching";
import {
  providerSwitchingSource,
  distinctSwitchingProviders,
} from "@getpaseo/protocol/provider-switching";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";

export function modelSwitchingSource(provider: ProviderSelectorProvider | null | undefined) {
  return provider?.automaticSwitchingSource ?? providerSwitchingSource(provider);
}

export function prepareAutomaticConnections(
  providers: ProviderSelectorProvider[],
  selection: AutomaticKeySelection | null | undefined,
  selectedProvider: string,
) {
  const selected = providers.find((entry) => entry.id === selectedProvider);
  const resolvedSelection = selection === null ? null : { ...selection };
  const sources = new Set(providers.flatMap((entry) => connectionSwitchingSource(entry) ?? []));
  if (resolvedSelection) {
    for (const source of sources) {
      if (Object.hasOwn(resolvedSelection, source)) continue;
      const preferred =
        connectionSwitchingSource(selected) === source
          ? providerSwitchingSource(selected)
          : undefined;
      const candidates = distinctSwitchingProviders(
        providers.filter((entry) => connectionSwitchingSource(entry) === source),
      );
      const legacy =
        preferred ??
        providerSwitchingSource(
          candidates.find((entry) => entry.cliAccountSource) ?? candidates[0],
        );
      if (candidates.length < 2 && (!legacy || !Object.hasOwn(selection ?? {}, legacy))) continue;
      resolvedSelection[source] = selectConnectionSwitchingProviders(
        providers,
        source,
        selection,
        preferred,
      ).map((entry) => entry.id);
    }
  }
  return {
    providers: providers.map((entry) => ({
      ...entry,
      automaticSwitchingSource: connectionSwitchingSource(entry),
    })),
    selection: resolvedSelection,
  };
}
