import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import {
  buildSelectableProviderSelectorProviders,
  type ProviderSelectorProvider,
} from "@/provider-selection/provider-selection";

/**
 * The host decides which configured provider/model pairs may be used. Keep the composer's own
 * selector, but only its rows the host accepts. A missing snapshot entry falls back to the
 * host's bounded label so the choice remains reachable before the snapshot loads.
 */
export function allowedModelProviders(
  models: ReadonlyArray<{ provider: string; model: string; label: string }>,
  entries: ProviderSnapshotEntry[] | undefined,
  selectedProvider: string | null,
): ProviderSelectorProvider[] {
  const allowed = new Set(models.map((row) => `${row.provider}\0${row.model}`));
  const matched = new Set<string>();
  const providers: ProviderSelectorProvider[] = [];
  for (const provider of buildSelectableProviderSelectorProviders(entries, { selectedProvider })) {
    if (provider.modelSelection.kind !== "models") continue;
    const rows = provider.modelSelection.rows.filter((row) => {
      const key = `${row.provider}\0${row.modelId}`;
      if (!allowed.has(key)) return false;
      matched.add(key);
      return true;
    });
    if (rows.length > 0) providers.push({ ...provider, modelSelection: { kind: "models", rows } });
  }
  const missing = new Map<string, ProviderSelectorProvider>();
  for (const row of models) {
    const key = `${row.provider}\0${row.model}`;
    if (matched.has(key)) continue;
    const separator = row.label.indexOf(" · ");
    const providerLabel = separator > 0 ? row.label.slice(0, separator) : row.provider;
    const modelLabel = separator > 0 ? row.label.slice(separator + 3) : row.label;
    let provider = missing.get(row.provider);
    if (!provider) {
      provider = {
        id: row.provider,
        label: providerLabel,
        modelSelection: { kind: "models", rows: [] },
      };
      missing.set(row.provider, provider);
    }
    if (provider.modelSelection.kind === "models")
      provider.modelSelection.rows.push({
        favoriteKey: `${row.provider}:${row.model}`,
        provider: row.provider,
        providerLabel,
        modelId: row.model,
        modelLabel: modelLabel || row.model,
      });
  }
  return [...providers, ...missing.values()];
}
