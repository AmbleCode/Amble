// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  buildTaskModePrompt,
  type TaskModeOrchestrationHint,
} from "@getpaseo/client/internal/task-mode";
import type { PromptTaskMode as PromptTaskModeId } from "@getpaseo/protocol/task-mode";
import type { OrchestrateHelperModel } from "./types";

/**
 * This run's helper models, or `null` when they match the host's saved
 * `orchestration.subAgents`.
 *
 * A matching run sends nothing: the agent already reads the saved defaults from
 * `get_orchestration`, so spending prompt text on them would be noise. An empty
 * per-run list against a non-empty saved list is a real difference and does
 * travel, because it is the only way to say "use no helpers".
 */
export function selectRunHelperModels(input: {
  perRun: readonly OrchestrateHelperModel[];
  saved: readonly OrchestrateHelperModel[];
}): OrchestrateHelperModel[] | null {
  if (sameRefs(input.perRun, input.saved)) return null;
  return input.perRun.map((ref) => ({ ...ref }));
}

export function sameRefs(
  left: readonly OrchestrateHelperModel[],
  right: readonly OrchestrateHelperModel[],
): boolean {
  return (
    left.length === right.length &&
    left.every(
      (ref, index) => ref.provider === right[index]?.provider && ref.model === right[index]?.model,
    )
  );
}

/** Native commands keep raw arguments, so they cannot carry per-run model framing. */
export function canSendRunHelperModels(input: {
  task: string;
  perRun: readonly OrchestrateHelperModel[];
  saved: readonly OrchestrateHelperModel[];
}): boolean {
  return (
    sameRefs(input.perRun, input.saved) ||
    buildTaskModePrompt({ mode: "multitask", text: input.task }) !== input.task
  );
}

/** Formats a per-run choice for the multitask framing, or nothing to add. */
export function toOrchestrationHint(
  helperModels: readonly OrchestrateHelperModel[] | null | undefined,
): TaskModeOrchestrationHint | undefined {
  if (!helperModels || helperModels.length === 0) return undefined;
  return {
    subAgentModels: helperModels.map((ref) => `${ref.provider}/${ref.model}`),
  };
}

/** What a run asked the composer to submit, before the send path resolves it. */
export interface OrchestrateRunRequest {
  taskMode: PromptTaskModeId;
  orchestration?: TaskModeOrchestrationHint | undefined;
}

/**
 * The task mode and framing a send actually carries.
 *
 * A run from the Orchestrate sheet chose its own mode, so that wins. Anything
 * else is an ordinary composer send and uses the composer's current mode.
 *
 * Both send branches resolve it here. Images take the reviewed path rather than
 * the direct one, and without this a run with an attachment would have gone out
 * as the composer's ambient mode — no multitask framing, no helper-model refs.
 */
export function resolveRunSubmission(
  run: OrchestrateRunRequest | undefined,
  currentTaskMode: PromptTaskModeId,
): Required<Pick<OrchestrateRunRequest, "taskMode">> &
  Pick<OrchestrateRunRequest, "orchestration"> {
  return run
    ? { taskMode: run.taskMode, orchestration: run.orchestration }
    : { taskMode: currentTaskMode, orchestration: undefined };
}
