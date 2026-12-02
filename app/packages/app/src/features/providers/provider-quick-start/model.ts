import type { AgentModelDefinition, ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { filterSelectableModels } from "@/provider-selection/model-catalog";

export function hasReadyProviderModel(entries: ProviderSnapshotEntry[] | undefined): boolean {
  return (
    entries?.some(
      (entry) =>
        entry.enabled &&
        !entry.notInstalled &&
        entry.status === "ready" &&
        (filterSelectableModels(entry.models ?? null)?.length ?? 0) > 0,
    ) ?? false
  );
}

const STARTER_MODELS = ["opencode/space-bunny-free", "opencode/big-pickle"];

function zeroPrices(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value).every((price) => price === 0 || zeroPrices(price));
}

/** Use price metadata from the accessible host catalog, never a name alone. */
export function isFreeOpenCodeModel(model: AgentModelDefinition): boolean {
  const cost = model.metadata?.cost;
  if (!cost || typeof cost !== "object" || Array.isArray(cost)) return false;
  return (
    model.provider === "opencode" &&
    model.id.startsWith("opencode/") &&
    !model.id.includes("contributor") &&
    model.isSelectable !== false &&
    model.metadata?.supportsToolCall === true &&
    "input" in cost &&
    cost.input === 0 &&
    "output" in cost &&
    cost.output === 0 &&
    zeroPrices(cost)
  );
}

export function selectFreeOpenCodeModel(
  models: AgentModelDefinition[] | null | undefined,
): AgentModelDefinition | null {
  // A second model source connected inside OpenCode also restores normal choice.
  if (models?.some((model) => !model.id.startsWith("opencode/"))) return null;
  const eligible = (models ?? []).filter(isFreeOpenCodeModel);
  for (const id of STARTER_MODELS) {
    const model = eligible.find((candidate) => candidate.id === id);
    if (model) return model;
  }
  return (
    eligible.sort(
      (a, b) =>
        Number(b.metadata?.supportsReasoning === true) -
          Number(a.metadata?.supportsReasoning === true) ||
        (b.contextWindowMaxTokens ?? 0) - (a.contextWindowMaxTokens ?? 0) ||
        a.id.localeCompare(b.id),
    )[0] ?? null
  );
}

export function providerQuickStartState(entries: ProviderSnapshotEntry[] | undefined) {
  if (!entries || entries.some((entry) => entry.enabled && entry.status === "loading"))
    return "pending";
  if (entries.some((entry) => entry.enabled && !entry.notInstalled && entry.status === "ready"))
    return "ready";
  if (entries.some((entry) => entry.enabled && !entry.notInstalled && entry.status === "error"))
    return "unavailable";
  return "empty";
}

export function missingFreeStarter(
  entries: ProviderSnapshotEntry[] | undefined,
  requested: boolean,
): boolean {
  if (!requested) return false;
  const ready = entries?.filter((entry) => entry.enabled && entry.status === "ready") ?? [];
  if (ready.length !== 1 || ready[0].provider !== "opencode") return false;
  const models = ready[0].models;
  return (
    !!models &&
    models.every((model) => model.id.startsWith("opencode/")) &&
    !selectFreeOpenCodeModel(models)
  );
}

export function connectAiModelState(
  entries: ProviderSnapshotEntry[] | undefined,
  hasModels: boolean,
  loading: boolean,
  error: unknown,
): "empty" | "ready" | "loading" | "failed" {
  if (error) return "failed";
  const state = providerQuickStartState(entries);
  if (loading || state === "pending") return "loading";
  if (hasModels || hasReadyProviderModel(entries)) return "ready";
  if (entries?.some((entry) => entry.enabled && !entry.notInstalled && entry.status === "error"))
    return "failed";
  return "empty";
}
