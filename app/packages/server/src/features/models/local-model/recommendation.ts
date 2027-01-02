import type { ProviderOverride } from "@getpaseo/protocol/provider-config";
import type {
  ApprovedLocalModel,
  LocalModelFit,
  LocalModelGpu,
  LocalModelGraphics,
  LocalModelGraphicsFit,
  LocalModelHardware,
  LocalModelRecommendationResult,
  RemoteProviderSuggestion,
} from "@getpaseo/protocol/local-model-recommendation";
import { APPROVED_LOCAL_MODELS, APPROVED_LOCAL_MODEL_CATALOG_VERSION } from "./approved-models.js";
import { computeLocalModelMemoryBudget } from "./hardware.js";

function formatGigabytes(bytes: number): string {
  return `${(bytes / 1e9).toFixed(1)} GB`;
}

/** A saved local model the host already knows about, used only for name matching. */
export interface InstalledLocalModel {
  modelId: string;
  sizeBytes?: number;
  /** Where the model runs; only "computer" is this host. */
  location?: string;
}

function normalizeModelId(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Match an approved artifact to a saved model by name, conservatively: the saved id must
 * mention Granite, the tier and the quantization. This is a name heuristic, not provider
 * equivalence, and the result carries the matched id so the user can judge it.
 */
export function matchInstalledModel(
  model: ApprovedLocalModel,
  installed: readonly InstalledLocalModel[],
): string | undefined {
  const tier = normalizeModelId(model.tier);
  const quantization = normalizeModelId(model.quantization);
  for (const candidate of installed) {
    const id = normalizeModelId(candidate.modelId);
    if (id.includes("granite") && id.includes(tier) && id.includes(quantization)) {
      return candidate.modelId;
    }
  }
  return undefined;
}

/**
 * The remote providers the user already configured that carry an explicit remote-model
 * binding. Only
 * configured-and-enabled providers are reported; availability and sign-in stay the
 * provider's own concern, and this never starts a session.
 */
export function configuredRemoteProviders(
  providers: Record<string, unknown>,
): RemoteProviderSuggestion[] {
  const remote: RemoteProviderSuggestion[] = [];
  for (const [providerId, value] of Object.entries(providers)) {
    if (!value || typeof value !== "object") continue;
    const override = value as ProviderOverride;
    if (override.enabled === false) continue;
    // COMPAT(ambleAiRemoved): a saved `amble-ai` override is no longer suggested; the hosted
    // provider was removed 2026-11-17 and the protocol keeps `kind: "managed"` parseable only.
    if (providerId === "amble-ai") continue;
    const hasBinding =
      override.extends === "remote" &&
      (override.remoteModel !== undefined || (override.remoteModels?.length ?? 0) > 0);
    if (hasBinding) {
      remote.push({
        providerId,
        label: override.label?.trim() || "Remote model",
        kind: "remote-model",
      });
    }
  }
  return [...remote.sort((a, b) => a.providerId.localeCompare(b.providerId))];
}

export interface RecommendLocalModelsInput {
  hardware: LocalModelHardware;
  remoteProviders?: readonly RemoteProviderSuggestion[];
  installedModels?: readonly InstalledLocalModel[];
  generatedAt: string;
  expiresAt: string;
}

/** Graphics memory a model may use; the rest is left for the desktop and driver. */
export const GRAPHICS_MEMORY_SHARE = 0.9;
/** A saved model's size on disk plus context and runtime overhead, as for the approved table. */
export const INSTALLED_MODEL_OVERHEAD = 1.25;

/**
 * Compare every approved artifact, and every saved model of known size, with the largest card.
 * Nothing is filtered out: this informs the user and changes no recommendation.
 */
export function fitGraphicsMemory(
  gpus: readonly LocalModelGpu[],
  installed: readonly InstalledLocalModel[] = [],
): LocalModelGraphics {
  const memoryBytes = Math.max(0, ...gpus.map((card) => card.memoryBytes ?? 0));
  if (memoryBytes <= 0) return { gpus: [...gpus], fits: [] };
  const usable = memoryBytes * GRAPHICS_MEMORY_SHARE;
  const entry = (id: string, label: string, estimatedBytes: number): LocalModelGraphicsFit => ({
    id,
    label,
    estimatedBytes,
    fits: estimatedBytes <= usable,
  });
  const approved = APPROVED_LOCAL_MODELS.map((model) =>
    entry(
      model.id,
      `${model.family} ${model.tier} ${model.quantization}`,
      model.estimatedWorkingSetBytes,
    ),
  );
  const saved = installed.flatMap((model) =>
    model.sizeBytes
      ? [
          entry(
            `installed:${model.modelId}`,
            model.modelId,
            Math.round(model.sizeBytes * INSTALLED_MODEL_OVERHEAD),
          ),
        ]
      : [],
  );
  return { gpus: [...gpus], memoryBytes, fits: [...saved, ...approved].slice(0, 100) };
}

/**
 * Recommend the highest-quality approved artifact whose estimated working set fits the
 * conservative budget. When nothing fits, report the remote provider the user already has
 * instead of suggesting a model the host cannot run.
 */
export function recommendLocalModels(
  input: RecommendLocalModelsInput,
): LocalModelRecommendationResult {
  const budget = computeLocalModelMemoryBudget(input.hardware);
  const recommendations: LocalModelFit[] = APPROVED_LOCAL_MODELS.filter(
    (model) => model.estimatedWorkingSetBytes <= budget.budgetBytes,
  )
    .sort((a, b) => b.qualityRank - a.qualityRank)
    .map((model) => {
      const fit: LocalModelFit = {
        model,
        headroomBytes: budget.budgetBytes - model.estimatedWorkingSetBytes,
        reason: `Fits your ${formatGigabytes(budget.budgetBytes)} model memory budget.`,
      };
      const installedModelId = matchInstalledModel(model, input.installedModels ?? []);
      if (installedModelId) fit.installedModelId = installedModelId;
      return fit;
    });

  const base = {
    generatedAt: input.generatedAt,
    expiresAt: input.expiresAt,
    hardware: input.hardware,
    budget,
    catalogVersion: APPROVED_LOCAL_MODEL_CATALOG_VERSION,
    // Provisional until the host runs its own representative benchmark (PRD §11).
    provisional: true,
  };

  if (recommendations.length > 0) {
    return { ...base, recommendations, fallback: "local" };
  }

  const remoteSuggestion = input.remoteProviders?.[0];
  return {
    ...base,
    recommendations: [],
    fallback: "remote",
    ...(remoteSuggestion ? { remoteSuggestion } : {}),
  };
}
