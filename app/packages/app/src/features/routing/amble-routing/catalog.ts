import { directKeySource } from "@getpaseo/protocol/direct-key-sources";
import { NATIVE_ACCOUNT_LABELS } from "@getpaseo/protocol/native-cli-accounts";
import { LYRE_ROUTING_PROVIDER_ID } from "@getpaseo/protocol/amble-routing";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import type { RoutingConnectionOption } from "./types";

function serviceLabelFor(serviceId: string, entry: ProviderSnapshotEntry): string {
  if (entry.cliAccountSource) return NATIVE_ACCOUNT_LABELS[entry.cliAccountSource];
  return directKeySource(serviceId)?.label ?? entry.label ?? serviceId;
}

function connectionKind(entry: ProviderSnapshotEntry): RoutingConnectionOption["kind"] {
  if (entry.cliAccountSource) return "login";
  return entry.directKeySource ? "key" : "other";
}

/**
 * The saved keys and logins a routing entry can use, from the host's provider snapshot. Only
 * labels and model names are read; the snapshot never carries a credential. Providers that cannot
 * run on this host, are switched off or would route to themselves are left out.
 */
export function buildRoutingCatalog(
  entries: readonly ProviderSnapshotEntry[] | undefined,
): RoutingConnectionOption[] {
  const options: RoutingConnectionOption[] = [];
  for (const entry of entries ?? []) {
    if (entry.provider === LYRE_ROUTING_PROVIDER_ID) continue;
    if (!entry.enabled || entry.notInstalled || entry.status === "unavailable") continue;
    const models = (entry.models ?? [])
      .filter((model) => model.isSelectable !== false)
      .map((model) => ({ id: model.id, label: model.label }));
    const modes = (entry.modes ?? []).map((mode) => ({ id: mode.id, label: mode.label }));
    const serviceId = entry.cliAccountSource ?? entry.directKeySource ?? entry.provider;
    options.push({
      id: entry.provider,
      label: entry.label ?? entry.provider,
      kind: connectionKind(entry),
      serviceId,
      serviceLabel: serviceLabelFor(serviceId, entry),
      models,
      modes,
      // Only a provider that finished loading and still lists nothing offers no modes; an entry
      // that is still loading has not reported yet.
      ...(entry.status === "ready" && modes.length === 0 ? { modeless: true } : {}),
    });
  }
  return options;
}
