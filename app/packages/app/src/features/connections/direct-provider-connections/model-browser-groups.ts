import { directKeySource } from "@getpaseo/protocol/direct-key-sources";
import { nativeAccountGroupLabel } from "@getpaseo/protocol/native-cli-accounts";
import type { ModelBrowserView } from "@/components/model-browser-view";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { automaticKeySource, modelSwitchingSource as providerSwitchingSource } from "./automatic";

/** One agent can expose several account pools; OpenCode has Go and Zen. */
export const PROVIDER_FAMILIES: Readonly<
  Record<string, { id: string; label: string; sourceRank: readonly string[] }>
> = {
  opencode: {
    id: "opencode",
    label: "OpenCode",
    sourceRank: ["opencode-go", "opencode-zen", "opencode", "openai"],
  },
};

export function providerFamily(sourceId: string) {
  const [, provider = ""] = sourceId.split(":");
  if (provider && Object.hasOwn(PROVIDER_FAMILIES, provider)) return PROVIDER_FAMILIES[provider];
  return undefined;
}

export function groupedRowSourceId(provider: ProviderSelectorProvider): string | undefined {
  if (provider.id.startsWith("direct-key-source:"))
    return provider.id.slice("direct-key-source:".length);
  return providerConnectionSource(provider);
}

export function familySourceRank(
  family: { sourceRank: readonly string[] },
  sourceId: string,
): number {
  const service = sourceId.split(":")[2] ?? sourceId;
  const index = family.sourceRank.indexOf(service);
  return index < 0 ? family.sourceRank.length : index;
}

export function viewHeaderTitle(view: ModelBrowserView): string {
  if (view.kind === "keys") return view.sourceLabel;
  if (view.kind === "family") return view.familyLabel;
  if (view.kind === "provider") return view.providerLabel;
  return "";
}

export function viewHeaderProvider(
  view: ModelBrowserView,
  viewProvider?: ProviderSelectorProvider,
): string {
  if (view.kind === "keys") return view.sourceId;
  if (view.kind === "family") return view.familyId;
  if (view.kind === "provider") return viewProvider?.iconProvider ?? view.providerId;
  return "";
}

export function viewSearchKey(view: ModelBrowserView): string {
  if (view.kind === "keys") return view.sourceId;
  if (view.kind === "family") return view.familyId;
  if (view.kind === "provider") return view.providerId;
  return "";
}

export function directKeyGroupLabel(sourceId: string): string {
  if (sourceId.startsWith("cli:") || sourceId.startsWith("connections:"))
    return nativeAccountGroupLabel(sourceId).replace(/ accounts$/, "");
  if (sourceId === "codex") return "Codex";
  return directKeySource(sourceId)?.label ?? sourceId;
}

export function providerConnectionSource(provider: ProviderSelectorProvider): string | undefined {
  const automaticSource = automaticKeySource(provider.id);
  if (automaticSource) return automaticSource;
  if (providerSwitchingSource(provider)) return providerSwitchingSource(provider);
  return directKeySource(provider.id) ? provider.id : undefined;
}

/**
 * The picker's top level: one row per provider, saved-key group or provider family, with how many
 * keys or connections each group holds. Automatic switching entries are reached from their group.
 */
export function groupBrowserProviders(providers: ProviderSelectorProvider[]): {
  rows: ProviderSelectorProvider[];
  keyCounts: Map<string, number>;
  connectionCounts: Map<string, number>;
} {
  const automaticSources = new Set(
    providers.map((provider) => automaticKeySource(provider.id)).filter(Boolean),
  );
  providers = providers.filter((provider) => !automaticKeySource(provider.id));
  const counts = new Map<string, number>();
  const nativeProviders = new Map<string, ProviderSelectorProvider>();
  for (const provider of providers) {
    const sourceId = providerConnectionSource(provider);
    if (!sourceId) continue;
    counts.set(sourceId, (counts.get(sourceId) ?? 0) + 1);
    if (!providerSwitchingSource(provider)) nativeProviders.set(sourceId, provider);
  }
  const seen = new Set<string>();
  const keyCounts = new Map<string, number>();
  const connectionCounts = new Map<string, number>();
  const rows = providers.flatMap((provider) => {
    const sourceId = providerConnectionSource(provider);
    if (!sourceId) return [provider];
    if (seen.has(sourceId)) return [];
    seen.add(sourceId);
    const count = counts.get(sourceId) ?? 1;
    if (count === 1 && !automaticSources.has(sourceId)) {
      return [
        {
          ...provider,
          label: providerSwitchingSource(provider) ? directKeyGroupLabel(sourceId) : provider.label,
        },
      ];
    }
    const id = `direct-key-source:${sourceId}`;
    const nativeProvider = nativeProviders.get(sourceId);
    if (nativeProvider || sourceId.startsWith("cli:") || sourceId.startsWith("connections:"))
      connectionCounts.set(id, count);
    else keyCounts.set(id, count);
    return [
      {
        ...(nativeProvider ?? provider),
        id,
        label: nativeProvider
          ? nativeProvider.label.replace(/ CLI$/, "")
          : directKeyGroupLabel(sourceId),
      },
    ];
  });
  const familySources = new Map<string, Set<string>>();
  for (const row of rows) {
    const sourceId = groupedRowSourceId(row);
    const family = sourceId ? providerFamily(sourceId) : undefined;
    if (!family || !sourceId) continue;
    const sources = familySources.get(family.id) ?? new Set<string>();
    sources.add(sourceId);
    familySources.set(family.id, sources);
  }
  const emittedFamilies = new Set<string>();
  const familyRows = rows.flatMap((row) => {
    const sourceId = groupedRowSourceId(row);
    const family = sourceId ? providerFamily(sourceId) : undefined;
    const sources = family ? familySources.get(family.id) : undefined;
    if (!family || !sources || sources.size < 2) return [row];
    if (emittedFamilies.has(family.id)) return [];
    emittedFamilies.add(family.id);
    const id = `provider-family:${family.id}`;
    connectionCounts.set(
      id,
      [...sources].reduce((total, source) => total + (counts.get(source) ?? 1), 0),
    );
    return [
      {
        id,
        label: family.label,
        iconProvider: family.id,
        modelSelection: { kind: "models" as const, rows: [] },
      },
    ];
  });
  return { rows: familyRows, keyCounts, connectionCounts };
}
