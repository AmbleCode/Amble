import type { PromptTaskMode } from "@getpaseo/protocol/task-mode";

interface HostQueueFeatures {
  agentMessageQueue?: boolean;
}

/** Whether the host's queue keeps a message written in this task mode. */
export function hostCanKeep(
  features: HostQueueFeatures | undefined,
  taskMode: PromptTaskMode,
): boolean {
  // COMPAT(agentMessageQueue): added in v0.18.2, remove gate after 2027-06-01.
  return features?.agentMessageQueue === true && taskMode === "agent";
}
