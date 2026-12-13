import { useMemo } from "react";
import type { TFunction } from "i18next";
import { i18n } from "@/i18n/i18next";
import type { AmbleRoutingConnectionUsage } from "@getpaseo/protocol/amble-routing";
import type {
  ProviderSelectorProvider,
  ProviderSelectorUsage,
} from "@/provider-selection/provider-selection";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { formatResetTime, formatRunsOutLabel } from "./format";

/**
 * What the host already recorded about a saved connection or one of its models. Reads the same
 * routing usage snapshot the Routing screen uses; nothing here contacts a provider.
 */
export interface ConnectionUsageIndex {
  providers: ReadonlyMap<string, ProviderSelectorUsage>;
  models: ReadonlyMap<string, ProviderSelectorUsage>;
}

const EMPTY: ConnectionUsageIndex = { providers: new Map(), models: new Map() };

interface RoutingUsageDaemon {
  getAmbleRoutingUsage(): Promise<{
    error: { code: string; message: string } | null;
    connections?: AmbleRoutingConnectionUsage[];
  }>;
}

function readUsage(entry: AmbleRoutingConnectionUsage): ProviderSelectorUsage {
  return {
    usedPct: entry.usedPct ?? null,
    backAt: entry.backAt ?? null,
    ...(entry.runsOutAt ? { runsOutAt: entry.runsOutAt } : {}),
  };
}

/** Recorded usage for this host's connections, by connection id and by `provider:model`. */
export function useConnectionUsage(serverId: string | null): ConnectionUsageIndex {
  const supported = useHostFeature(serverId, "ambleRouting");
  const daemon = useHostRuntimeClient(serverId ?? "") as unknown as RoutingUsageDaemon | null;
  const enabled = Boolean(serverId && supported && daemon);
  // The key differs only by host, so a value shape never shows one host's readings as another's.
  const { data } = useFetchQuery({
    queryKey: ["routing-connection-usage", serverId],
    dataShape: "value",
    enabled,
    retry: false,
    staleTimeMs: 60_000,
    // Read again only once stale, as before; opening another picker does not re-ask the host.
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (!daemon) return [];
      const response = await daemon.getAmbleRoutingUsage();
      return response.error ? [] : (response.connections ?? []);
    },
  });
  return useMemo(() => {
    if (!data?.length) return EMPTY;
    const providers = new Map<string, ProviderSelectorUsage>();
    const models = new Map<string, ProviderSelectorUsage>();
    for (const entry of data) {
      if (entry.modelId) models.set(`${entry.providerId}:${entry.modelId}`, readUsage(entry));
      else providers.set(entry.providerId, readUsage(entry));
    }
    return { providers, models };
  }, [data]);
}

/**
 * Adds recorded usage to a provider and its model rows, keeping the same objects otherwise. A model
 * the provider reported on keeps its own reading; the others show their connection's.
 */
export function applyConnectionUsage(
  providers: ProviderSelectorProvider[],
  index: ConnectionUsageIndex,
): ProviderSelectorProvider[] {
  if (index.providers.size === 0 && index.models.size === 0) return providers;
  return providers.map((provider) => {
    const usage = index.providers.get(provider.id);
    if (provider.modelSelection.kind !== "models") return usage ? { ...provider, usage } : provider;
    let changed = false;
    const rows = provider.modelSelection.rows.map((row) => {
      const modelUsage = index.models.get(`${row.provider}:${row.modelId}`) ?? usage;
      if (!modelUsage) return row;
      changed = true;
      return { ...row, usage: modelUsage };
    });
    if (!usage && !changed) return provider;
    return {
      ...provider,
      ...(usage ? { usage } : {}),
      modelSelection: { kind: "models", rows },
    };
  });
}

/**
 * "Back at 9:40 PM" while a limit holds; otherwise "87% used", with "runs out 8:10 PM" when the
 * current pace spends the window before it resets. Null when nothing was recorded.
 */
export function connectionUsageLabel(
  usage: ProviderSelectorUsage | undefined,
  now = Date.now(),
  t: TFunction = i18n.t,
): string | null {
  if (!usage) return null;
  const back = formatResetTime(usage.backAt, now, t);
  if (back) return t("connectionUsage.backAt", { time: back });
  const parts: string[] = [];
  if (usage.usedPct !== null && Number.isFinite(usage.usedPct))
    parts.push(t("connectionUsage.used", { percentage: Math.round(usage.usedPct) }));
  const runsOut = formatRunsOutLabel(usage.runsOutAt, now, t);
  if (runsOut) parts.push(runsOut);
  return parts.length ? parts.join(" · ") : null;
}
