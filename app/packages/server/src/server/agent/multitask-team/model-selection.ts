import { z } from "zod";

/**
 * Per-subtask model choice, made by the delegating model and recorded with the team.
 * `tier` names the intent, not a guarantee: the host does not verify that the chosen model
 * matches it, only that the model is resolved and admitted by the existing create path.
 */
export const MODEL_CHOICE_TIERS = ["mid", "strong", "best", "user-specified"] as const;
export const ModelChoiceSchema = z
  .object({
    tier: z.enum(MODEL_CHOICE_TIERS),
    reason: z.string().trim().min(1).max(200),
  })
  .strict();
export type ModelChoice = z.infer<typeof ModelChoiceSchema>;

/** The per-subtask model choice is opt-in; only an explicit `true` enables it. */
export function modelSelectionEnabled(
  orchestration: { autoSelectModels?: unknown } | undefined | null,
): boolean {
  return orchestration?.autoSelectModels === true;
}

export type ModelCostClass = "low" | "medium" | "high" | "unknown";

export interface ModelSelectionHints {
  costClass: ModelCostClass;
  /** Why costClass has its value; `none` means no provider data, never a guess. */
  costBasis: "provider-cost-relative" | "none";
  /** Provider-supplied label/description/default marker, verbatim (e.g. "Latest release", "Most powerful model"). */
  label?: string;
  description?: string;
  isDefault?: boolean;
  contextWindowTokens?: number;
  supportsReasoning?: boolean;
  /** Capability tier is never inferred by the host; the delegating model judges it. */
  capabilityTier: "unknown";
}

interface HintableModel {
  label?: string | null;
  description?: string | null;
  isDefault?: boolean | null;
  contextWindowMaxTokens?: number | null;
  metadata?: Record<string, unknown> | null;
}

function outputCost(model: HintableModel): number | undefined {
  const cost = model.metadata?.cost;
  if (!cost || typeof cost !== "object") return undefined;
  const { output, input } = cost as { output?: unknown; input?: unknown };
  for (const value of [output, input]) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  }
  return undefined;
}

/**
 * Hints from data a provider already reports. Cost class is relative to the other models of the
 * same listing and only assigned when at least three models report a cost; otherwise unknown.
 */
export function deriveModelSelectionHints<T extends HintableModel>(
  models: readonly T[],
): Array<T & { selectionHints: ModelSelectionHints }> {
  const costs = models.map(outputCost);
  const known = costs.filter((value): value is number => value !== undefined).sort((a, b) => a - b);
  const lowCut = known[Math.floor((known.length - 1) / 3)];
  const highCut = known[Math.ceil(((known.length - 1) * 2) / 3)];
  return models.map((model, index) => {
    const cost = costs[index];
    const rankable = known.length >= 3 && cost !== undefined;
    let costClass: ModelCostClass = "unknown";
    if (rankable) {
      if (cost <= lowCut && lowCut !== highCut) costClass = "low";
      else if (cost >= highCut && lowCut !== highCut) costClass = "high";
      else costClass = "medium";
    }
    const window = model.contextWindowMaxTokens ?? model.metadata?.contextWindowMaxTokens;
    const reasoning = model.metadata?.supportsReasoning;
    return {
      ...model,
      selectionHints: {
        costClass,
        costBasis: rankable ? "provider-cost-relative" : "none",
        ...(model.label ? { label: model.label } : {}),
        ...(model.description ? { description: model.description } : {}),
        ...(typeof model.isDefault === "boolean" ? { isDefault: model.isDefault } : {}),
        ...(typeof window === "number" && window > 0 ? { contextWindowTokens: window } : {}),
        ...(typeof reasoning === "boolean" ? { supportsReasoning: reasoning } : {}),
        capabilityTier: "unknown",
      },
    };
  });
}

/**
 * Guidance for the delegating model. Precedence is part of the text: the user's own direction
 * comes first, and the heuristics only fill what the user left unsaid. There is no host-side
 * tier table; capability and cost judgment come from the model's own knowledge.
 */
export const MULTITASK_MODEL_SELECTION_GUIDANCE =
  "Choose the model for EACH worker. FIRST follow anything the user has said: their message in this request, saved project or profile instructions and notes (list_profiles notes), an explicitly named model or profile, and model preferences in orchestration or project context. These always win and are never overridden by the defaults below; record them with tier user-specified. " +
  "THEN, only where the user said nothing, decide for yourself from your own knowledge of the models, using list_models (each model's selectionHints repeat the provider's own label, description, default marker and context window verbatim; prefer a model described as the latest release over one marked previous, the most powerful for production-affecting work, one described as best for everyday tasks for routine work; cost is relative and capabilityTier is always unknown), list_profiles and the get_orchestration helpers: " +
  "search, reading and summarizing: a capable mid-tier model, never the cheapest or weakest available; " +
  "code edits, refactors and tests: a stronger model; " +
  "anything that affects production (deploys, releases, migrations, security, payments, data deletion): the best model available to the owner. " +
  "Say so when you are unsure of a model's capability; inheriting your own model is the safe fallback. " +
  "If a chosen provider or model is unavailable or limited, report it; do not silently substitute. " +
  "Set modelChoice {tier, reason} on each worker (reason: one short sentence) and tell the user which model each subtask got and why. Model choice never changes permissions or approvals.";
