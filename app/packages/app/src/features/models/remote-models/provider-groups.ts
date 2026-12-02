import type {
  ProviderSelectionModelRow,
  ProviderSelectorProvider,
} from "@/provider-selection/provider-selection";
import { remoteModelRefKey, type SelectableRemoteModel } from "./selection";
import { groupLocalModelProviders } from "@/features/models/local-models/provider-groups";

/** Namespacing separator between a source computer and one of its provider ids. */
export const REMOTE_PROVIDER_ID_SEPARATOR = "::";

export type RemoteProviderRef = Pick<SelectableRemoteModel, "sourceServerId" | "provider">;

export interface RemoteProviderGroups {
  providers: ProviderSelectorProvider[];
  /** Namespaced group id to the exact source computer/provider it names. */
  refsByProviderId: Map<string, RemoteProviderRef>;
}

export function remoteProviderGroupId(sourceServerId: string, provider: string): string {
  return `${sourceServerId}${REMOTE_PROVIDER_ID_SEPARATOR}${provider}`;
}

/**
 * Group discovered remote models into model-browser providers, one per
 * computer/provider pair, so the shared selector can browse and search them.
 *
 * The group id is namespaced because two computers can run the same provider;
 * `iconProvider`/`iconServerId` keep the real provider glyph for a namespaced
 * id. `favoriteKey` is the selection ref key so the browser's checkmarks and
 * the saved selections share one identity.
 */
export function buildRemoteProviderGroups(
  models: readonly SelectableRemoteModel[],
): RemoteProviderGroups {
  const order: string[] = [];
  const groups = new Map<
    string,
    {
      label: string;
      ref: RemoteProviderRef;
      rows: ProviderSelectionModelRow[];
    }
  >();
  const refsByProviderId = new Map<string, RemoteProviderRef>();

  const grouped = groupLocalModelProviders(
    models.map((model) => ({ ...model, status: "ready" })),
    (model) => model.sourceServerId,
  );
  for (const endpoint of grouped) {
    const first = endpoint.entries[0]!;
    const id = remoteProviderGroupId(first.sourceServerId, endpoint.id);
    let group = groups.get(id);
    if (!group) {
      group = {
        label: `${first.providerLabel} · ${first.sourceServerLabel}`,
        ref: { sourceServerId: first.sourceServerId, provider: first.provider },
        rows: [],
      };
      groups.set(id, group);
      order.push(id);
    }
    for (const model of endpoint.entries) {
      const rowProviderId = remoteProviderGroupId(model.sourceServerId, model.provider);
      refsByProviderId.set(rowProviderId, {
        sourceServerId: model.sourceServerId,
        provider: model.provider,
      });
      group.rows.push({
        favoriteKey: remoteModelRefKey({
          sourceServerId: model.sourceServerId,
          provider: model.provider,
          model: model.model,
        }),
        provider: rowProviderId,
        providerLabel: group.label,
        modelId: model.model,
        modelLabel: model.modelLabel,
        iconProvider: model.provider,
        iconServerId: model.sourceServerId,
      });
    }
  }

  const providers: ProviderSelectorProvider[] = [];
  for (const id of order) {
    const group = groups.get(id);
    if (!group) continue;
    providers.push({
      id,
      label: group.label,
      modelSelection: { kind: "models", rows: group.rows },
      iconProvider: group.ref.provider,
      iconServerId: group.ref.sourceServerId,
    });
    refsByProviderId.set(id, group.ref);
  }

  return { providers, refsByProviderId };
}
