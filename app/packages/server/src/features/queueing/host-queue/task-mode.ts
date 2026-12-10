import { parseTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import type { PromptTaskMode } from "@getpaseo/protocol/task-mode";
import type { AgentPromptInput } from "../../../server/agent/agent-sdk-types.js";

/** The task mode a person's queued prompt was framed with, when the host can run it. */
export function queuedTaskMode(prompt: AgentPromptInput): PromptTaskMode | undefined {
  const text =
    typeof prompt === "string" ? prompt : prompt.find((block) => block.type === "text")?.text;
  if (!text) return undefined;
  const { mode } = parseTaskModePrompt(text);
  // Manager mode needs an admitted sender, so framing alone never turns it on.
  return mode === "agent" || mode === "manager" ? undefined : mode;
}

/** What a direct send of this prompt would have told the provider. */
export function queuedRunOptions(
  prompt: AgentPromptInput,
): { taskMode: PromptTaskMode; goalUserRequest: true } | Record<string, never> {
  const taskMode = queuedTaskMode(prompt);
  return taskMode ? { taskMode, goalUserRequest: true } : {};
}
