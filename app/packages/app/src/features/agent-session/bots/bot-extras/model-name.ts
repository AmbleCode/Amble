import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { resolveProviderLabel } from "@/utils/provider-definitions";

/** A provider and model as people know them, such as "Claude · Sonnet". Ids until they load. */
export function useModelName(serverId: string, provider: string, model: string): string {
  const { entries } = useProvidersSnapshot(serverId || null, {
    cwd: null,
    enabled: Boolean(serverId),
  });
  const models = entries?.find((entry) => entry.provider === provider)?.models;
  const label = models?.find((entry) => entry.id === model)?.label ?? model;
  return `${resolveProviderLabel(provider, entries)} · ${label}`;
}
