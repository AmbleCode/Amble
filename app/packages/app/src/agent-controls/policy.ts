// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentMode } from "@getpaseo/protocol/agent-types";

export const PLAN_MODE_FEATURE_ID = "plan_mode";
export const FAST_MODE_FEATURE_ID = "fast_mode";
export const SPEED_FEATURE_ID = "service_tier";

export function isPlanningAgentMode(mode: Pick<AgentMode, "id" | "colorTier">): boolean {
  return mode.colorTier === "planning" || mode.id === "plan" || mode.id.endsWith("#plan");
}

/**
 * The provider's read-only mode, which is what makes a read-only request actually
 * read-only. Codex and OMP declare none, so callers must handle null
 * rather than assume a planning mode exists.
 */
export function resolveReadOnlyModeId(modes: readonly AgentMode[]): string | null {
  return modes.find(isPlanningAgentMode)?.id ?? null;
}

export function resolveNonPlanningModeId(
  modes: readonly AgentMode[],
  defaultModeId: string | null,
): string | null {
  const defaultMode = modes.find((mode) => mode.id === defaultModeId);
  if (defaultMode && !isPlanningAgentMode(defaultMode)) {
    return defaultMode.id;
  }
  return modes.find((mode) => !isPlanningAgentMode(mode))?.id ?? null;
}
