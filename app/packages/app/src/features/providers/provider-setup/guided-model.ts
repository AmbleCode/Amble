import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { filterSelectableModels, findModelByReference } from "@/provider-selection/model-catalog";
import {
  getProviderModelRows,
  type ProviderSelectorProvider,
} from "@/provider-selection/provider-selection";

/** Includes the model owner's grouped remote, local and automatic-key identities. */
export function guidedModelSelectionReady(
  providers: ProviderSelectorProvider[],
  providerId: string,
  modelId: string,
): boolean {
  if (!providerId) return false;
  const provider = providers.find(
    (entry) =>
      entry.id === providerId ||
      getProviderModelRows(entry).some((row) => row.provider === providerId),
  );
  if (!provider || provider.modelSelection.kind !== "models") return false;
  const rows = getProviderModelRows(provider).filter((row) => row.provider === providerId);
  return modelId
    ? rows.some((row) => row.modelId === modelId)
    : rows.length > 0;
}

export function guidedAiSelectionReady(
  entry: ProviderSnapshotEntry | undefined,
  modelId: string,
): boolean {
  if (!entry || !entry.enabled || entry.status !== "ready" || entry.notInstalled) return false;
  const models = filterSelectableModels(entry.models ?? null);
  return modelId ? findModelByReference(models, modelId) !== null : !!models?.length;
}

/** Native sign-in stays with the setup owner; disabled and paid profiles retain their own owners. */
export function guidedAiSetupChoices(entries: ProviderSnapshotEntry[], canManage: boolean) {
  return entries.filter(
    (entry) =>
      entry.enabled &&
      !entry.managed &&
      (entry.provider === "codex" || entry.provider === "claude" || !!entry.cliAccountSource) &&
      (canManage || guidedAiSelectionReady(entry, "")),
  );
}

export function guidedAiDefaultModel(entry: ProviderSnapshotEntry | undefined): string | null {
  if (!guidedAiSelectionReady(entry, "") || !entry) return null;
  const models = filterSelectableModels(entry.models ?? null) ?? [];
  return (models.find((model) => model.isDefault) ?? models[0])?.id ?? null;
}
