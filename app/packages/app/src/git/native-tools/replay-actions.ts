import type { GitReplayState, GitToolsOperation } from "@getpaseo/protocol/git-tools";
export type GitReplayAction = GitReplayState["allowedActions"][number];
export interface GitReplayCapabilities {
  plans: boolean;
  runtime: boolean;
}
export function replayActionReason(
  state: GitReplayState,
  action: GitReplayAction,
  capabilities: GitReplayCapabilities,
) {
  if (action === "discard" || action === "abort") {
    if (!capabilities.plans) return "This computer does not support saved replay plans.";
  } else if (!capabilities.runtime)
    return "The qualified replay runtime is unavailable on this computer.";
  if (!state.allowedActions.includes(action))
    return (
      state.blockedActions.find((item) => item.action === action)?.reasonCode ??
      "Inspect the replay state before choosing this action."
    );
  if (!state.plan) return "The saved plan is unavailable. Inspect the replay state.";
  if (action === "abort" && !state.managed)
    return "Inspect the replay state before choosing this action.";
  if (
    action !== "start" &&
    action !== "discard" &&
    (!state.operationId || !state.operationRevision)
  )
    return "Inspect the replay state to obtain fresh operation guards.";
  if ((action === "skip" || action === "keep-empty") && !state.currentCommit)
    return "The stopped commit is unavailable. Inspect the replay state.";
  return null;
}
export function replayActionOperation(
  state: GitReplayState,
  action: GitReplayAction,
  capabilities: GitReplayCapabilities,
  message?: { summary: string; body: string },
): GitToolsOperation | null {
  if (replayActionReason(state, action, capabilities) || !state.plan) return null;
  const guard = { planId: state.plan.planId, revision: state.plan.revision };
  if (action === "start") return { kind: "replayStart", ...guard, confirm: true };
  if (action === "discard") return { kind: "replayDiscard", ...guard, confirm: true };
  if (!state.operationId || !state.operationRevision) return null;
  const operationGuard = {
    ...guard,
    operationId: state.operationId,
    operationRevision: state.operationRevision,
  };
  if (action === "continue") return { kind: "replayContinue", ...operationGuard };
  if (action === "abort") return { kind: "replayAbort", ...operationGuard, confirm: true };
  if (action === "edit-commit")
    return message
      ? { kind: "replayEditCommit", ...operationGuard, ...message, confirm: true }
      : null;
  if (!state.currentCommit) return null;
  return {
    kind: action === "skip" ? "replaySkip" : "replayKeepEmpty",
    ...operationGuard,
    commitId: state.currentCommit.commitId,
    confirm: true,
  };
}
export function replayPhaseLabel(state: GitReplayState) {
  const titles = {
    none: "No replay in progress",
    planned: "Plan saved, not started",
    applying: "Rewriting commits…",
    conflicts: "Resolve replay conflicts",
    edit: "Paused to edit a commit",
    empty: "An empty commit needs your choice",
    "awaiting-continue": "Ready to continue",
    completed: "Rewrite finished",
    aborted: "Rewrite aborted",
    interrupted: "This rewrite was interrupted",
    "external-change": "The repository changed outside this rewrite",
    "unknown-result": "The last action may or may not have completed",
    unmanaged: "Saved plan unavailable",
  };
  return titles[state.phase];
}
