import type { OrchestrationConfigPatch } from "@getpaseo/protocol/messages";
import { requestedTier, type GuardMode } from "./guard.js";

export type WorkerPermissionLevel = NonNullable<OrchestrationConfigPatch["workerPermissionLevel"]>;

const MINIMUM_TIER: Record<WorkerPermissionLevel, number> = { ask: 3, auto: 2, full: 1 };

export function selectOrchestrationMode(input: {
  provider: string;
  level: WorkerPermissionLevel;
  modes: readonly GuardMode[];
  minimum?: number;
  allowed?: (modeId: string) => boolean;
}): string {
  const minimum = Math.max(MINIMUM_TIER[input.level], input.minimum ?? 1);
  let selected: { id: string; tier: number } | undefined;
  for (const mode of input.modes) {
    const tier = requestedTier(mode.id, input.modes);
    if (tier < minimum || (selected && tier > selected.tier) || input.allowed?.(mode.id) === false)
      continue;
    // When equally restricted, prefer automatic review over auto-edit or manual review.
    if (
      !selected ||
      tier < selected.tier ||
      mode.id === "auto-review" ||
      (mode.id === "auto" && selected.id !== "auto-review")
    )
      selected = { id: mode.id, tier };
  }
  if (!selected)
    throw new Error(
      `No compatible orchestration permission mode for '${input.provider}' at level '${input.level}'.`,
    );
  return selected.id;
}

export function assertOrchestrationMode(input: {
  provider: string;
  level: WorkerPermissionLevel;
  modeId?: string;
  modes?: readonly GuardMode[];
  unattended: boolean;
}): void {
  const tier =
    input.modeId && input.modes?.some((mode) => mode.id === input.modeId)
      ? input.unattended
        ? 1
        : requestedTier(input.modeId, input.modes)
      : 0;
  if (tier < MINIMUM_TIER[input.level])
    throw new Error(
      `Resolved permissions for '${input.provider}' exceed the orchestration setting '${input.level}'.`,
    );
}
