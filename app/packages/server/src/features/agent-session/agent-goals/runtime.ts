import { AGENT_GOAL_METADATA_KEY } from "@getpaseo/protocol/agent-goal";
import type { AgentRuntimeInfo } from "../../../server/agent/agent-sdk-types.js";
import { managedGoalSnapshot, type ManagedGoal } from "./state.js";

export function hasNativeGoalRuntime(runtimeInfo?: AgentRuntimeInfo): boolean {
  const snapshot = runtimeInfo?.extra?.[AGENT_GOAL_METADATA_KEY];
  return Boolean(snapshot && typeof snapshot === "object" && !("engine" in snapshot));
}

/** Project host goal state without changing provider session or persistence identity. */
export function projectGoalRuntimeInfo(
  agentId: string,
  runtimeInfo: AgentRuntimeInfo | undefined,
  state: ManagedGoal | undefined,
  enabled: boolean,
  observed = Boolean(state),
): AgentRuntimeInfo | undefined {
  if (!enabled || !runtimeInfo || !observed || hasNativeGoalRuntime(runtimeInfo))
    return runtimeInfo;
  return {
    ...runtimeInfo,
    extra: { ...runtimeInfo.extra, [AGENT_GOAL_METADATA_KEY]: managedGoalSnapshot(agentId, state) },
  };
}
