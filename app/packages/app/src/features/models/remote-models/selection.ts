/** UI-independent discovery and selection helpers for remote provider models. */

export const MAX_REMOTE_MODEL_SELECTIONS = 32;

export interface RemoteModelRef {
  sourceServerId: string;
  provider: string;
  model: string;
}

export interface RemoteModelSource {
  id: string;
  label: string;
  connected: boolean;
  remoteModelsSupported: boolean;
  discovery: "loading" | "ready" | "unavailable";
  providers: readonly RemoteModelProvider[];
}

export interface RemoteModelProvider {
  provider: string;
  localEndpointKey?: string;
  label: string;
  /** Host admission is authoritative; discovery alone cannot enable remote inference. */
  remoteEligible?: boolean;
  enabled: boolean;
  status: string;
  /** A remote provider is already forwarding elsewhere and cannot be forwarded again. */
  source?: string;
  models: readonly RemoteModel[];
}

export interface RemoteModel {
  id: string;
  label: string;
  isSelectable?: boolean;
}

export interface SelectableRemoteModel extends RemoteModelRef {
  localEndpointKey?: string;
  sourceServerLabel: string;
  providerLabel: string;
  modelLabel: string;
}

export interface ResolvedRemoteModelRef extends RemoteModelRef {
  available: boolean;
}

export interface ToggleRemoteModelResult {
  selection: RemoteModelRef[];
  changed: boolean;
  /** Set when an add was rejected because the bounded selection was already full. */
  reason?: "limit";
}

/** Normalize untrusted client preferences before they cross the remote-models API. */
export function normalizeRemoteModelRefs(input: readonly unknown[]): RemoteModelRef[] {
  const result: RemoteModelRef[] = [];
  const seen = new Set<string>();
  for (const value of input) {
    if (!value || typeof value !== "object") continue;
    const candidate = value as Partial<Record<keyof RemoteModelRef, unknown>>;
    if (
      typeof candidate.sourceServerId !== "string" ||
      typeof candidate.provider !== "string" ||
      typeof candidate.model !== "string"
    ) {
      continue;
    }
    const sourceServerId = candidate.sourceServerId.trim();
    const provider = candidate.provider.trim();
    const model = candidate.model.trim();
    if (!sourceServerId || !provider || !model) continue;
    const ref = { sourceServerId, provider, model };
    const key = remoteModelRefKey(ref);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(ref);
    if (result.length >= MAX_REMOTE_MODEL_SELECTIONS) break;
  }
  return result;
}

/** Stable identity for a tuple. JSON preserves field order and separates ambiguous values. */
export function remoteModelRefKey(ref: RemoteModelRef): string {
  return JSON.stringify([ref.sourceServerId, ref.provider, ref.model]);
}

function isForwardingProvider(provider: RemoteModelProvider): boolean {
  return provider.source === "remote" || provider.provider.startsWith("remote-");
}

/**
 * Collect selectable models from connected source hosts other than the execution host.
 * Discovery carries display metadata, while the nested provider object is never returned.
 */
export function collectSelectableModels(
  sources: readonly RemoteModelSource[],
  executionHostId?: string,
): SelectableRemoteModel[] {
  const result: SelectableRemoteModel[] = [];
  const seen = new Set<string>();

  for (const source of sources) {
    if (
      source.id === executionHostId ||
      !source.connected ||
      !source.remoteModelsSupported ||
      source.discovery !== "ready"
    ) {
      continue;
    }

    for (const provider of source.providers) {
      if (
        provider.remoteEligible === false ||
        !provider.enabled ||
        provider.status !== "ready" ||
        isForwardingProvider(provider)
      ) {
        continue;
      }

      for (const model of provider.models) {
        if (model.isSelectable === false) continue;
        const ref = {
          sourceServerId: source.id,
          provider: provider.provider,
          model: model.id,
        } satisfies RemoteModelRef;
        const key = remoteModelRefKey(ref);
        if (seen.has(key)) continue;
        seen.add(key);
        result.push({
          ...ref,
          ...(provider.localEndpointKey ? { localEndpointKey: provider.localEndpointKey } : {}),
          sourceServerLabel: source.label,
          providerLabel: provider.label,
          modelLabel: model.label,
        });
      }
    }
  }

  return result;
}

/** Return transport-safe refs while preserving discovery order and removing duplicates. */
export function collectSelectableModelRefs(
  sources: readonly RemoteModelSource[],
  executionHostId?: string,
): RemoteModelRef[] {
  return collectSelectableModels(sources, executionHostId).map(
    ({ sourceServerId, provider, model }) => ({ sourceServerId, provider, model }),
  );
}

/** Resolve saved refs against current discovery without dropping unavailable saved entries. */
export function resolveRemoteModelSelections(
  saved: readonly RemoteModelRef[],
  available: readonly RemoteModelRef[],
): ResolvedRemoteModelRef[] {
  const availableKeys = new Set(available.map(remoteModelRefKey));
  return normalizeRemoteModelRefs(saved).reduce<ResolvedRemoteModelRef[]>((resolved, ref) => {
    const key = remoteModelRefKey(ref);
    resolved.push({ ...ref, available: availableKeys.has(key) });
    return resolved;
  }, []);
}

/** Toggle one exact tuple. Existing refs are removed; additions never evict existing refs. */
export function toggleRemoteModelSelection(
  current: readonly RemoteModelRef[],
  ref: RemoteModelRef,
  maxSelections = MAX_REMOTE_MODEL_SELECTIONS,
): ToggleRemoteModelResult {
  const normalizedCurrent = normalizeRemoteModelRefs(current);
  const normalizedRef = normalizeRemoteModelRefs([ref])[0];
  if (!normalizedRef) return { selection: normalizedCurrent, changed: false };
  const key = remoteModelRefKey(normalizedRef);
  const existingIndex = normalizedCurrent.findIndex(
    (candidate) => remoteModelRefKey(candidate) === key,
  );
  if (existingIndex >= 0) {
    return {
      selection: [
        ...normalizedCurrent.slice(0, existingIndex),
        ...normalizedCurrent.slice(existingIndex + 1),
      ],
      changed: true,
    };
  }

  if (normalizedCurrent.length >= Math.min(maxSelections, MAX_REMOTE_MODEL_SELECTIONS)) {
    return { selection: normalizedCurrent, changed: false, reason: "limit" };
  }

  return { selection: [...normalizedCurrent, normalizedRef], changed: true };
}
