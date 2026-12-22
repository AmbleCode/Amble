import { LYRE_ROUTING_PROVIDER_ID } from "@getpaseo/protocol/amble-routing";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";

/** How much of the model picker to show. "all" is everything and the default. */
export type ModelPickerMode = "auto" | "simplified" | "all";

const rowsOf = (provider: ProviderSelectorProvider) =>
  provider.modelSelection.kind === "models" ? provider.modelSelection.rows : [];

const holds = (provider: ProviderSelectorProvider, selected: string) =>
  provider.id === selected || rowsOf(provider).some((row) => row.provider === selected);

/** Amble Routing, when it can be picked here. Auto is offered only then. */
export function routingEntry(providers: readonly ProviderSelectorProvider[]) {
  return providers.find(
    (provider) => provider.id === LYRE_ROUTING_PROVIDER_ID && rowsOf(provider).length > 0,
  );
}

/** A chat on Amble Routing shows Auto, and a chat on a model never does. */
export function effectivePickerMode(input: {
  saved: ModelPickerMode;
  selectedProvider: string;
  canAuto: boolean;
}): ModelPickerMode {
  const routed = input.selectedProvider === LYRE_ROUTING_PROVIDER_ID;
  if (routed && input.canAuto) return input.saved === "all" ? "all" : "auto";
  return input.saved === "auto" ? "all" : input.saved;
}

/** Auto shows Amble Routing alone; Simplified shows one provider's models. */
export function providersForMode(
  providers: ProviderSelectorProvider[],
  mode: ModelPickerMode,
  selectedProvider: string,
): ProviderSelectorProvider[] {
  if (mode === "all") return providers;
  const routing = routingEntry(providers);
  if (mode === "auto") return routing ? [routing] : providers;
  const one =
    providers.find((provider) => holds(provider, selectedProvider)) ??
    providers.find(
      (provider) => provider.id !== LYRE_ROUTING_PROVIDER_ID && rowsOf(provider).length > 0,
    );
  return one ? [one] : providers;
}
