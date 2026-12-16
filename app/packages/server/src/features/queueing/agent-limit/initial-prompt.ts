import { randomUUID } from "node:crypto";
import type { UploadedImage } from "@getpaseo/protocol/agent-types";
import { promptSourceAgentId } from "../../agent-session/agent-mode-guard/index.js";
import type {
  AgentMessageDelivery,
  AgentPromptSource,
} from "../../../server/agent/agent-messages/index.js";
import type { AgentPromptInput, AgentRunOptions } from "../../../server/agent/agent-sdk-types.js";

export interface InitialPrompt {
  agentId: string;
  prompt: AgentPromptInput;
  uploadedImages?: readonly UploadedImage[];
  source?: AgentPromptSource;
  runOptions?: AgentRunOptions;
}

/** Resolves true when the agent limit took the prompt into the new chat's queue. */
export type InitialPromptHold = (input: InitialPrompt) => Promise<boolean>;

/** A queued message carries text and nothing of the run that would have started now. */
function canWaitInQueue(input: InitialPrompt): input is InitialPrompt & { prompt: string } {
  const run = input.runOptions;
  if (typeof input.prompt !== "string" || input.uploadedImages?.length) return false;
  return !(
    run?.outputSchema ||
    run?.taskMode ||
    run?.assertAdmissionCurrent ||
    run?.routingEntryBlocked
  );
}

export function createInitialPromptHold(
  messages: Pick<AgentMessageDelivery, "mustWaitForSlot" | "enqueue">,
): InitialPromptHold {
  return async (input) => {
    if (!canWaitInQueue(input)) return false;
    const sender = promptSourceAgentId(input.source);
    if (!messages.mustWaitForSlot(input.agentId, input.prompt, sender ? [sender] : [])) {
      return false;
    }
    const assertCanRun = input.runOptions?.assertCanRun;
    await messages.enqueue({
      recipientId: input.agentId,
      messageId: input.runOptions?.clientMessageId ?? randomUUID(),
      text: input.prompt,
      source: input.source,
      activeTurnBehavior: "queue",
      clearPendingPermissions: false,
      ...(assertCanRun ? { beforeDispatch: () => assertCanRun() } : {}),
    });
    return true;
  };
}
