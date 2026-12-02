import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import type {
  MutableDaemonConfig,
  MutableDaemonConfigPatch,
  OrchestrationModelRef,
} from "@getpaseo/protocol/messages";
import { findModelByReference } from "@/provider-selection/model-catalog";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { getProviderModelRows } from "@/provider-selection/provider-selection";

export interface OrchestrationModelSelection {
  provider: string;
  model: string;
}

export interface OrchestrationSectionState {
  enabled: boolean;
  orchestrator: OrchestrationModelSelection | null;
  subAgents: OrchestrationModelSelection[];
}

export function getOrchestrationState(
  config: MutableDaemonConfig | null,
): OrchestrationSectionState {
  const orchestration = config?.orchestration;
  const seen = new Set<string>();
  return {
    enabled: orchestration?.enabled === true,
    orchestrator: toSelection(orchestration?.orchestrator),
    subAgents: (orchestration?.subAgents ?? []).flatMap((entry) => {
      const selection = toSelection(entry);
      if (!selection) return [];
      // Provider includes the saved-key identity. Preserve distinct keys and
      // first-selection order while collapsing repeated exact references.
      const identity = JSON.stringify([selection.provider, selection.model]);
      if (seen.has(identity)) return [];
      seen.add(identity);
      return [selection];
    }),
  };
}

function toSelection(
  ref: OrchestrationModelRef | null | undefined,
): OrchestrationModelSelection | null {
  if (!ref || !ref.provider.trim() || !ref.model.trim()) {
    return null;
  }
  return { provider: ref.provider, model: ref.model };
}

export function isModelRefAvailable(
  entries: readonly ProviderSnapshotEntry[] | undefined,
  ref: OrchestrationModelSelection,
): boolean {
  const entry = entries?.find((candidate) => candidate.provider === ref.provider);
  if (!entry || !entry.enabled || entry.status !== "ready") {
    return false;
  }
  return findModelByReference(entry.models ?? null, ref.model) !== null;
}

export function findUnavailableRefs(
  entries: readonly ProviderSnapshotEntry[] | undefined,
  refs: readonly OrchestrationModelSelection[],
): OrchestrationModelSelection[] {
  return refs.filter((ref) => !isModelRefAvailable(entries, ref));
}

export function hasSelectableProviders(
  entries: readonly ProviderSnapshotEntry[] | undefined,
): boolean {
  return (entries ?? []).some((entry) => entry.enabled);
}

export function formatModelRef(ref: OrchestrationModelSelection): string {
  return `${ref.provider}/${ref.model}`;
}

export interface OrchestrationRefDisplay {
  providerLabel: string;
  modelLabel: string;
}

export function resolveRefDisplay(
  providers: readonly ProviderSelectorProvider[],
  ref: OrchestrationModelSelection,
): OrchestrationRefDisplay {
  const provider = providers.find((entry) => entry.id === ref.provider);
  const row = provider
    ? getProviderModelRows(provider).find((candidate) => candidate.modelId === ref.model)
    : undefined;
  return {
    providerLabel: provider?.label ?? ref.provider,
    modelLabel: row?.modelLabel ?? ref.model,
  };
}

/** Longest the UI waits for a default-model save before it unblocks and reports failure. */
export const ORCHESTRATION_SAVE_TIMEOUT_MS = 15_000;

/**
 * Bounds a save so a host that never answers cannot leave the control busy for
 * the transport's full request timeout. The late result is still applied by the
 * transport; this only releases the UI and names the failure.
 */
export function withSaveTimeout<T>(
  save: Promise<T>,
  timeoutMessage: string,
  timeoutMs: number = ORCHESTRATION_SAVE_TIMEOUT_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
  });
  return Promise.race([save, timeout]).finally(() => clearTimeout(timer));
}

export function createEnabledPatch(enabled: boolean): MutableDaemonConfigPatch {
  return { orchestration: { enabled } };
}

export function createOrchestratorPatch(
  selection: OrchestrationModelSelection | null,
): MutableDaemonConfigPatch {
  return {
    orchestration: selection ? { orchestrator: { ...selection } } : { orchestrator: null },
  };
}

export function createSubAgentsPatch(
  subAgents: readonly OrchestrationModelSelection[],
): MutableDaemonConfigPatch {
  return { orchestration: { subAgents: subAgents.map((entry) => ({ ...entry })) } };
}

export function addSubAgent(
  subAgents: readonly OrchestrationModelSelection[],
  selection: OrchestrationModelSelection,
): OrchestrationModelSelection[] {
  if (
    subAgents.some(
      (entry) => entry.provider === selection.provider && entry.model === selection.model,
    )
  ) {
    return [...subAgents];
  }
  return [...subAgents, { ...selection }];
}

export function removeSubAgent(
  subAgents: readonly OrchestrationModelSelection[],
  selection: OrchestrationModelSelection,
): OrchestrationModelSelection[] {
  return subAgents.filter(
    (entry) => entry.provider !== selection.provider || entry.model !== selection.model,
  );
}
