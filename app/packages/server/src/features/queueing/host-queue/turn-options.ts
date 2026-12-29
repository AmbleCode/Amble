import type { PromptTaskMode } from "@getpaseo/protocol/task-mode";
import type { AgentRunOptions } from "../../../server/agent/agent-sdk-types.js";

/** What is kept on disk about a sender, so the checks still run after a host restart. */
export interface QueuedSender {
  /** A paired device's principal. Absent for this computer's own owner. */
  principalId?: string;
  reasoningSummary?: "auto" | "none";
  /** The agent that sent the message. Its access is checked again before the turn. */
  sourceAgentId?: string;
  taskMode?: PromptTaskMode;
}

/** Far more than any queue holds; the oldest fall back to what is on disk. */
export const MAX_LIVE_SENDERS = 500;

/**
 * Gives a queued message's turn the options a direct send would have had. While the host stays
 * up the sending session builds them; after a restart what was kept on disk is used.
 */
export function createQueuedTurnOptions(input: {
  readSender(agentId: string, messageId: string): Promise<QueuedSender | undefined>;
  /** Throws when a paired sender may no longer run a turn on this chat. */
  assertSenderAllowed(agentId: string, principalId: string): void;
  /** Rejects when a sending agent may no longer message this chat. */
  authorizeSender(sourceAgentId: string, agentId: string): Promise<void>;
}) {
  const live = new Map<string, () => AgentRunOptions>();
  const keyOf = (agentId: string, messageId: string) => `${agentId}\n${messageId}`;

  async function optionsFor(
    agentId: string,
    messageId: string,
  ): Promise<AgentRunOptions | undefined> {
    const build = live.get(keyOf(agentId, messageId));
    if (build) return build();
    const sender = await input.readSender(agentId, messageId);
    if (!sender) return undefined;
    const { principalId, reasoningSummary, sourceAgentId, taskMode } = sender;
    return {
      goalUserRequest: !sourceAgentId,
      ...(reasoningSummary ? { reasoningSummary } : {}),
      ...(taskMode ? { taskMode } : {}),
      ...(sourceAgentId
        ? { assertAdmissionCurrent: () => input.authorizeSender(sourceAgentId, agentId) }
        : {}),
      ...(principalId
        ? {
            restartPrincipalId: principalId,
            assertCanRun: () => input.assertSenderAllowed(agentId, principalId),
          }
        : {}),
    };
  }

  return {
    remember(agentId: string, messageId: string, build: () => AgentRunOptions): void {
      live.set(keyOf(agentId, messageId), build);
      for (const oldest of live.keys()) {
        if (live.size <= MAX_LIVE_SENDERS) break;
        live.delete(oldest);
      }
    },

    /** The options for one turn carrying these messages. Every sender's check applies. */
    async forBatch(agentId: string, messageIds: readonly string[]): Promise<AgentRunOptions> {
      const found: AgentRunOptions[] = [];
      for (const messageId of messageIds) {
        const options = await optionsFor(agentId, messageId);
        if (options) found.push(options);
      }
      const [first] = found;
      if (!first) return {};
      const guards = found.flatMap((options) => options.assertCanRun ?? []);
      const paired = found.find((options) => options.restartPrincipalId);
      const merged: AgentRunOptions = { ...first };
      // A batch keeps the strictest of what its messages asked for.
      const taskMode = found.find((options) => options.taskMode)?.taskMode;
      if (taskMode) merged.taskMode = taskMode;
      if (found.some((options) => options.goalUserRequest === false))
        merged.goalUserRequest = false;
      const admissions = found.flatMap((options) => options.assertAdmissionCurrent ?? []);
      if (admissions.length > 0) {
        merged.assertAdmissionCurrent = async () => {
          for (const admission of admissions) await admission();
        };
      }
      if (paired) {
        merged.restartPrincipalId = paired.restartPrincipalId;
        delete merged.durableLocalOwner;
      }
      // One message from anyone else, or one with no known sender, and it is not the owner's turn.
      if (found.length !== messageIds.length || !found.every((o) => o.localOwnerRequest))
        delete merged.localOwnerRequest;
      if (found.length !== messageIds.length || !found.every((o) => o.ownerMessage))
        delete merged.ownerMessage;
      if (guards.length > 0) {
        merged.assertCanRun = () => {
          for (const guard of guards) guard();
        };
      }
      return merged;
    },
  };
}

export type QueuedTurnOptions = ReturnType<typeof createQueuedTurnOptions>;
