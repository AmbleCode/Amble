import type { PromptTaskMode } from "@getpaseo/protocol/task-mode";

interface HostQueueFeatures {
  agentMessageQueue?: boolean;
  queuedMessageDetails?: boolean;
}

/** Whether the host's queue keeps a message written in this task mode. */
export function hostCanKeep(
  features: HostQueueFeatures | undefined,
  taskMode: PromptTaskMode,
): boolean {
  // COMPAT(agentMessageQueue): added in v0.18.2, remove gate after 2027-06-01.
  if (features?.agentMessageQueue !== true) return false;
  if (taskMode === "agent") return true;
  // A Manager turn is admitted against the connection that sends it, so it leaves from here.
  // COMPAT(queuedMessageDetails): added in Amble 0.2.5, remove gate after 2027-12-01.
  return taskMode !== "manager" && features.queuedMessageDetails === true;
}
