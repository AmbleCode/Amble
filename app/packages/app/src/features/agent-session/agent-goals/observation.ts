import {
  AGENT_GOAL_METADATA_KEY,
  AgentGoalSnapshotSchema,
  readAgentGoalSnapshot,
} from "@getpaseo/protocol/agent-goal";
import type { AgentSlashCommand } from "@/hooks/use-agent-commands-query";

export type GoalSnapshot = ReturnType<typeof AgentGoalSnapshotSchema.parse>;
export type GoalObservation =
  | { availability: "unsupported" | "unknown"; goal: null }
  | GoalSnapshot;

export function readAgentGoal(
  runtimeInfo: Parameters<typeof readAgentGoalSnapshot>[0],
  agentId?: string,
): GoalObservation {
  const raw = runtimeInfo?.extra?.[AGENT_GOAL_METADATA_KEY];
  if (raw === undefined) return { availability: "unsupported", goal: null };
  return readAgentGoalSnapshot(runtimeInfo, agentId) ?? { availability: "unknown", goal: null };
}

export function supportsGoalCommand(commands: readonly AgentSlashCommand[]): boolean {
  return commands.some(
    (command) =>
      command.kind === "command" && (command.name === "goal" || command.name === "/goal"),
  );
}

export function supportsAgentGoal(
  observation: GoalObservation,
  commands: readonly AgentSlashCommand[],
): boolean {
  return "threadId" in observation || supportsGoalCommand(commands);
}

export type GoalAction = "pause" | "resume" | "clear";

export function goalRecoveryReason(observation: GoalObservation): string | null {
  if (!("error" in observation)) return null;
  if (observation.error === "AGENT_GOAL_NO_PROGRESS")
    return "Goal paused because the last continuation returned no text or tool activity. Review the provider and use Resume to continue.";
  if (observation.error === "AGENT_GOAL_START_FAILED")
    return "Goal paused because the next turn could not start. Review access and provider status, then use Resume.";
  if (observation.engine === "managed" && observation.error === "AGENT_GOAL_UNAVAILABLE")
    return "Goal automation could not save its state. Review the computer's storage before resuming.";
  return null;
}

export function goalActions(observation: GoalObservation): GoalAction[] {
  if (observation.availability !== "ready" || !observation.goal) return [];
  const status = observation.goal.status;
  if (status === "active") return ["pause", "clear"];
  if (status === "complete") return ["clear"];
  if (observation.workflowMode === "plan" || observation.workflowNeedsUserTurn) return ["clear"];
  return ["resume", "clear"];
}
