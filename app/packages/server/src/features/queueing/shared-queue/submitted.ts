import type { SharedQueueEntry } from "@getpaseo/protocol/shared-queue";
import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import { findSubmitted } from "../../../server/agent/agent-messages/index.js";

/** The message id a shared queue entry carries into the conversation. Retries reuse it. */
export function sharedQueueMessageId(entry: Pick<SharedQueueEntry, "sourceId" | "id">): string {
  return `shared:${entry.sourceId}:${entry.id}`;
}

/**
 * Tells whether the conversation's saved history already holds a queue entry's message. A dispatch
 * that throws after the prompt was handed over must not be sent again by the retry. Only the id
 * counts: the history's last-prompt text match is for a person's unmarked prompt, and here it
 * would drop an entry whose text merely repeats an earlier one.
 */
export function createSubmittedCheck(
  readHistory: (agentId: string) => Promise<readonly AgentTimelineItem[]>,
): (entry: Pick<SharedQueueEntry, "sourceId" | "id" | "agentId" | "text">) => Promise<boolean> {
  return async (entry) => {
    const id = sharedQueueMessageId(entry);
    const history = await readHistory(entry.agentId);
    return findSubmitted(history, [
      { id, text: entry.text, source: { kind: "agent-message", agentId: "shared-queue" } },
    ]).has(id);
  };
}
