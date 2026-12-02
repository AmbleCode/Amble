import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import type { ProviderUsage } from "./types";

function usageSource(id: string): string {
  if (id === "xai") return "grok";
  if (id === "kimi-coding") return "kimi";
  return id;
}

/** Saved profiles expose their source separately from their opaque provider ID. */
export function selectedProviderUsage(
  providers: ProviderUsage[],
  entries: readonly ProviderSnapshotEntry[],
): ProviderUsage[] {
  const enabledSources = new Set(
    entries
      .filter((entry) => entry.enabled)
      .map((entry) =>
        usageSource(entry.directKeySource ?? entry.cliAccountSource ?? entry.provider),
      ),
  );
  return providers.filter((provider) => enabledSources.has(usageSource(provider.providerId)));
}
