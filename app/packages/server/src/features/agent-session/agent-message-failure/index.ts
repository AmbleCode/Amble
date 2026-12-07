import type { Logger } from "pino";
import type { AgentMessageDelivery } from "../../../server/agent/agent-messages/index.js";

const REASON_LIMIT = 500;

interface FailedAgentMessage {
  /** The queued message's delivery outcome. */
  dispatched: Promise<unknown>;
  messages(): AgentMessageDelivery;
  senderId: string;
  recipientId: string;
  recipientTitle?: string;
  messageId: string;
  logger: Logger;
}

/**
 * An agent's message is acknowledged when it is queued, before the recipient accepts it. A later
 * failure drops it, so tell the sender. Nothing is resent: a start that timed out may still run.
 */
export function reportFailedAgentMessage(input: FailedAgentMessage): void {
  void input.dispatched.catch((error: unknown) => {
    // The delivery queue withdrew it on request; that is not a failure.
    if (
      error instanceof Error &&
      error.name === "AbortError" &&
      error.message === "Agent message withdrawn"
    )
      return;
    const reason = (error instanceof Error ? error.message : String(error)).slice(0, REASON_LIMIT);
    const warn = (failure: unknown) =>
      input.logger.warn(
        { err: failure, agentId: input.senderId, messageId: input.messageId },
        "Could not tell the sender that an agent message was not delivered",
      );
    try {
      const notice = input.messages().enqueue({
        recipientId: input.senderId,
        text: [
          `Your message ${input.messageId} to agent ${input.recipientId} was not delivered.`,
          `Reason: ${reason}`,
          "It is no longer queued and will not be retried. Check the agent with get_agent_activity, then send it again if it is still needed.",
        ].join("\n\n"),
        source: {
          kind: "agent-notification",
          agentId: input.recipientId,
          ...(input.recipientTitle ? { title: input.recipientTitle } : {}),
          event: "errored",
        },
        activeTurnBehavior: "queue",
        unarchive: false,
      });
      // Amble's queue saves before it answers; the notice's own delivery is not awaited.
      void notice.then((receipt) => receipt.dispatched.catch(warn), warn);
    } catch (failure) {
      warn(failure);
    }
  });
}
