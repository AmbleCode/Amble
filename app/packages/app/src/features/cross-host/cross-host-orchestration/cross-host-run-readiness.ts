import type { TFunction } from "i18next";
import type { OrchestrationModelRef } from "@getpaseo/protocol/messages";
import { MAX_CROSS_HOST_WORKERS } from "./dispatch";
import type { CrossHostOrchestratorResult } from "./orchestrator-plan";
import type { CrossHostDelegationAssignment } from "./plan";
import { findUnavailableCrossHostModels } from "./plan";
import type { CrossHostTarget } from "./types";
import type { CrossHostDispatchState } from "./use-cross-host-dispatch";

/**
 * The decisions a cross-host run makes before it sends anything: which action the
 * primary button offers, what blocks it, and which computer plans. They are pure
 * so the sheet, the panel and the Orchestrate shell can never disagree about when
 * a run is allowed, and so the ordering is testable without a host.
 */

export const CROSS_HOST_TASK_COPY = "settings.host.modelOrchestration.crossHostTask";

/** "Coordinator plans" delegates per computer; "Same task everywhere" broadcasts. */
export type CrossHostSplitMode = "broadcast" | "orchestrate";

let dispatchRunSequence = 0;

/** One id per reviewed run; every worker creation key derives from it. */
export function createCrossHostTaskId(): string {
  dispatchRunSequence += 1;
  return `cross-host-${Date.now().toString(36)}-${dispatchRunSequence}`;
}

export function canDispatchCrossHostRun(input: {
  targetCount: number;
  hasTask: boolean;
  isRunning: boolean;
  isPlanning: boolean;
}): boolean {
  if (input.targetCount === 0) return false;
  if (!input.hasTask) return false;
  return !input.isRunning && !input.isPlanning;
}

/**
 * The one primary action, named for what pressing it does next. A reviewed plan
 * becomes "Run plan"; a finished run becomes the retry that only resends the
 * unfinished workers; a broadcast names the computers it will start on.
 */
export function resolveCrossHostPrimaryLabel(
  input: {
    isPlanning: boolean;
    isRunning: boolean;
    isComplete: boolean;
    isRetry: boolean;
    isOrchestrate: boolean;
    hasPlan: boolean;
    targetCount: number;
  },
  t: TFunction,
): string {
  if (input.isPlanning) return t(`${CROSS_HOST_TASK_COPY}.planning`);
  if (input.isRunning) return t(`${CROSS_HOST_TASK_COPY}.running`);
  if (input.isComplete) return t(`${CROSS_HOST_TASK_COPY}.runComplete`);
  if (input.isRetry) return t(`${CROSS_HOST_TASK_COPY}.retryFailed`);
  if (input.isOrchestrate)
    return t(input.hasPlan ? `${CROSS_HOST_TASK_COPY}.runPlan` : `${CROSS_HOST_TASK_COPY}.plan`);
  return t(`${CROSS_HOST_TASK_COPY}.startOnComputers`, { count: input.targetCount });
}

/**
 * The first unmet requirement, in the order the run form is read: run state, then
 * what to run, then where, then the coordinator. A missing coordinator workspace
 * is deliberately absent — Plan stays enabled and reports that requirement inline,
 * so the person is not left with a dead button and no explanation.
 */
export function resolveCrossHostDisabledReason(
  input: CrossHostDisabledReasonInput,
  t: TFunction,
): string | null {
  if (input.isComplete) return t(`${CROSS_HOST_TASK_COPY}.runCompleteHint`);
  if (!input.hasComputers) return t("settings.host.modelOrchestration.crossHost.empty");
  if (input.targetCount === 0) return t(`${CROSS_HOST_TASK_COPY}.noTargets`);
  if (!input.hasTask) return t(`${CROSS_HOST_TASK_COPY}.taskRequired`);
  if (input.isOverWorkerLimit) return t(`${CROSS_HOST_TASK_COPY}.workerLimit`);
  if (input.hasIneligibleTarget) return t(`${CROSS_HOST_TASK_COPY}.targetsUnavailable`);
  if (input.isOrchestrate) {
    if (input.planningStatusText) return input.planningStatusText;
    if (!input.hasCoordinatorModel) return t(`${CROSS_HOST_TASK_COPY}.chooseMainModel`);
    if (input.coordinatorModelUnavailable) return t(`${CROSS_HOST_TASK_COPY}.mainModelUnavailable`);
  }
  return null;
}

/** The inputs that decide whether this run can start, minus the shell's own blocks. */
export interface CrossHostDisabledReasonInput {
  isComplete: boolean;
  hasComputers: boolean;
  targetCount: number;
  hasTask: boolean;
  isOverWorkerLimit: boolean;
  hasIneligibleTarget: boolean;
  isOrchestrate: boolean;
  planningStatusText: string | null;
  hasCoordinatorModel: boolean;
  coordinatorModelUnavailable: boolean;
}

/**
 * Everything standing between this run and its dispatch, in one place.
 *
 * The shell's block outranks readiness: when the chat holds attachments this
 * panel cannot carry, dispatching would send a plan that silently lost the
 * screenshots the person attached, and that is worse than any other reason to
 * stop. Readiness is only consulted once nothing above it applies.
 */
export function resolveCrossHostRunBlocker(
  input: {
    canRun: boolean;
    attachmentsUnsupportedReason: string | null;
    readiness: CrossHostDisabledReasonInput;
  },
  t: TFunction,
): string | null {
  if (input.attachmentsUnsupportedReason) return input.attachmentsUnsupportedReason;
  if (input.canRun) return null;
  return resolveCrossHostDisabledReason(input.readiness, t);
}

export function resolveCrossHostPlannerAvailability(input: {
  plannerServerId: string;
  primaryServerId: string;
  connectedServerIds: ReadonlySet<string>;
  eligibleOnlineIds: readonly string[];
  enabled: boolean;
  selectedMainModel: OrchestrationModelRef | undefined;
  orchestratorRef: OrchestrationModelRef | null;
  providerEntries: Parameters<typeof findUnavailableCrossHostModels>[0];
  isLoadingProviders: boolean;
  t: TFunction;
}) {
  const connected = input.connectedServerIds.has(input.plannerServerId);
  const eligible =
    input.plannerServerId === input.primaryServerId ||
    input.eligibleOnlineIds.includes(input.plannerServerId);
  const canChooseOrchestrator = input.enabled && connected && eligible;
  let planningStatusText: string | null = null;
  if (!connected) planningStatusText = input.t(`${CROSS_HOST_TASK_COPY}.orchestratorUnavailable`);
  else if (!eligible)
    planningStatusText = input.t("settings.host.modelOrchestration.crossHost.approvalRequired");
  else if (!input.enabled)
    planningStatusText = input.t(`${CROSS_HOST_TASK_COPY}.planningUnavailable`);
  const mainModelUnavailable =
    input.selectedMainModel !== undefined &&
    input.orchestratorRef !== null &&
    input.providerEntries !== undefined &&
    !input.isLoadingProviders &&
    findUnavailableCrossHostModels(input.providerEntries, [input.orchestratorRef]).length > 0;
  return { canChooseOrchestrator, planningStatusText, mainModelUnavailable };
}

/**
 * A run's own choice wins; otherwise the agent in use is the orchestrator. An orchestrator model
 * saved by an earlier version is never read.
 */
export function resolveCrossHostMainModel(
  selected: OrchestrationModelRef | undefined,
  agentInUse:
    | { provider: string; model: string | null; runtimeInfo?: { model?: string | null } }
    | null
    | undefined,
): OrchestrationModelRef | null {
  if (selected) return selected;
  const model = agentInUse?.model ?? agentInUse?.runtimeInfo?.model;
  return agentInUse && model ? { provider: agentInUse.provider, model } : null;
}

/** The model that plans this run, and the one to check against the planning computer's catalog. */
export function resolveCrossHostPlannerModel(input: {
  selected: OrchestrationModelRef | undefined;
  sessions: Record<
    string,
    | { agents?: ReadonlyMap<string, Parameters<typeof resolveCrossHostMainModel>[1] & object> }
    | undefined
  >;
  primaryServerId: string;
  plannerServerId: string;
  agentId: string | null;
}): { orchestratorRef: OrchestrationModelRef | null; modelToCheck?: OrchestrationModelRef } {
  const agent = input.agentId
    ? input.sessions[input.primaryServerId]?.agents?.get(input.agentId)
    : null;
  const orchestratorRef = resolveCrossHostMainModel(input.selected, agent);
  // The agent's own model needs checking only when another computer has to run it.
  const elsewhere = input.plannerServerId !== input.primaryServerId;
  return {
    orchestratorRef,
    modelToCheck: input.selected ?? (elsewhere ? (orchestratorRef ?? undefined) : undefined),
  };
}

export function resolveCrossHostRunAssignments(
  mode: CrossHostSplitMode,
  planned: CrossHostDelegationAssignment[] | null,
  targets: readonly CrossHostTarget[],
  prompt: string,
): CrossHostDelegationAssignment[] {
  return mode === "orchestrate"
    ? (planned ?? [])
    : targets.map((target) => ({ serverId: target.serverId, prompt }));
}

/** A reviewed run keeps its id while its inputs hold, so retries reuse its keys. */
export function resolveCrossHostRunIdentity(
  current: { inputKey: string; taskId: string } | null,
  inputKey: string,
): { inputKey: string; taskId: string } {
  return current?.inputKey === inputKey ? current : { inputKey, taskId: createCrossHostTaskId() };
}

export interface CrossHostRunReadiness {
  currentRunDone: boolean;
  isComplete: boolean;
  workerCount: number;
  canRun: boolean;
  isRunning: boolean;
}

/**
 * Whether this run may dispatch now. Every target must be eligible on this client,
 * the run must stay inside the worker limit, a coordinator run needs a reachable
 * coordinator with a usable model, and a finished run waits for "Start another run".
 */
export function resolveCrossHostRunReadiness(input: {
  state: CrossHostDispatchState;
  runIdentity: { inputKey: string; taskId: string } | null;
  inputKey: string;
  targets: readonly CrossHostTarget[];
  eligibleOnlineIds: readonly string[];
  mode: CrossHostSplitMode;
  canChooseOrchestrator: boolean;
  orchestratorRef: OrchestrationModelRef | null;
  mainModelUnavailable: boolean;
  hasTask: boolean;
  isPreflighting: boolean;
  isPlanning: boolean;
}): CrossHostRunReadiness {
  const isRunning = input.isPreflighting || input.state.status === "running";
  const outcome = input.state.status === "done" ? input.state : null;
  const currentRunDone = input.runIdentity?.inputKey === input.inputKey && outcome !== null;
  const isComplete =
    currentRunDone &&
    outcome.problems.length === 0 &&
    outcome.results.length > 0 &&
    outcome.results.every((result) => result.status === "dispatched");
  const workerCount = input.targets.reduce(
    (count, target) => count + Math.max(1, target.models.length),
    0,
  );
  const canRun =
    input.targets.every((target) => input.eligibleOnlineIds.includes(target.serverId)) &&
    workerCount <= MAX_CROSS_HOST_WORKERS &&
    (input.mode !== "orchestrate" ||
      (input.canChooseOrchestrator &&
        input.orchestratorRef !== null &&
        !input.mainModelUnavailable)) &&
    canDispatchCrossHostRun({
      targetCount: input.targets.length,
      hasTask: input.hasTask,
      isRunning,
      isPlanning: input.isPlanning,
    }) &&
    !isComplete;
  return { currentRunDone, isComplete, workerCount, canRun, isRunning };
}

export function describeCrossHostPlanFailure(
  result: CrossHostOrchestratorResult,
  t: TFunction,
): string {
  if (result.status === "unavailable") {
    return t(`${CROSS_HOST_TASK_COPY}.planUnavailable`, { message: result.message });
  }
  return t(`${CROSS_HOST_TASK_COPY}.planInvalid`);
}
