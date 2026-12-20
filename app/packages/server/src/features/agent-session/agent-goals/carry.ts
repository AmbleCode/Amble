import { readAgentGoalSnapshot, type AgentGoalSnapshot } from "@getpaseo/protocol/agent-goal";
import type { AgentRuntimeInfo } from "../../../server/agent/agent-sdk-types.js";
import { createManagedGoal, type ManagedGoal } from "./state.js";

/**
 * A chat's goal follows the chat, not the provider. A native goal lives in one provider's thread,
 * so when the chat moves to another provider (a routing switch, an account fork) it is rebuilt as
 * the host's managed goal. An existing managed goal already travels with the chat.
 */
export function carriedManagedGoal(agent: {
  managedGoal?: ManagedGoal;
  runtimeInfo?: AgentRuntimeInfo;
}): ManagedGoal | undefined {
  if (agent.managedGoal) return agent.managedGoal;
  const snapshot: AgentGoalSnapshot | undefined = agent.runtimeInfo
    ? readAgentGoalSnapshot(agent.runtimeInfo)
    : undefined;
  const native = snapshot?.goal;
  if (!snapshot || !native || native.status === "complete") return undefined;
  const mode = snapshot.workflowMode ?? (native.taskMode === "multitask" ? "multitask" : "agent");
  const base = createManagedGoal(native.objective, mode);
  // A goal stopped by a provider limit is exactly the work the switch exists to keep going.
  const status =
    base.goal.status === "paused" || native.status === "paused" || native.status === "budgetLimited"
      ? "paused"
      : native.status === "blocked"
        ? "blocked"
        : "active";
  return {
    ...base,
    goal: {
      ...base.goal,
      status,
      tokenBudget: native.tokenBudget ?? null,
      ...(native.createdAt !== undefined ? { createdAt: native.createdAt } : {}),
      ...(native.updatedAt !== undefined ? { updatedAt: native.updatedAt } : {}),
    },
    workflowNeedsUserTurn: snapshot.workflowNeedsUserTurn ?? base.workflowNeedsUserTurn,
  };
}

/** Slash commands that recreate a managed goal on a provider that keeps goals natively. */
export function nativeGoalCommands(goal: ManagedGoal): string[] {
  if (goal.goal.status === "complete") return [];
  const commands = [`/goal ${goal.goal.objective}`];
  if (goal.goal.status !== "active") commands.push("/goal pause");
  return commands;
}
