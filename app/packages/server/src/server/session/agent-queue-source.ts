// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { QueuedAgentMessagePayload, QueuedMessageSender } from "@getpaseo/protocol/messages";
import { AgentQueueCollection } from "@getpaseo/protocol/sync/resources";
import type {
  AgentMessageDelivery,
  PersistedQueuedMessage,
} from "../agent/agent-messages/index.js";
import { createMemoryCollectionBackend, type MemoryCollectionBackend } from "../sync/index.js";

export type AgentQueueBackend = MemoryCollectionBackend<
  { agentId: string },
  QueuedAgentMessagePayload,
  { held: boolean; waiting?: boolean }
>;

function toQueuedMessageSender(source: PersistedQueuedMessage["source"]): QueuedMessageSender {
  if (!source) return { kind: "user" };
  switch (source.kind) {
    case "agent-message":
      return {
        kind: "agent_message",
        agentId: source.agentId,
        ...(source.serverId ? { serverId: source.serverId } : {}),
        ...(source.title ? { title: source.title } : {}),
      };
    case "agent-notification":
      return {
        kind: "agent_notification",
        agentId: source.agentId,
        ...(source.serverId ? { serverId: source.serverId } : {}),
        ...(source.title ? { title: source.title } : {}),
        event: source.event,
      };
    case "change-request-update":
      return {
        kind: "change_request_update",
        url: source.url,
      };
  }
}

/** How long an agent's steer may wait for the running turn before clients see a row for it. */
export const STEER_ROW_DELAY_MS = 3000;

type QueuedRowDetails = Pick<QueuedAgentMessagePayload, "deviceName" | "editedBy" | "editedAt">;

export function toQueuedAgentMessagePayload(
  record: PersistedQueuedMessage,
  details?: QueuedRowDetails,
): QueuedAgentMessagePayload {
  return {
    ...details,
    id: record.id,
    seq: record.seq,
    enqueuedAt: record.enqueuedAt,
    text: record.text,
    ...(record.attachments.length > 0 ? { attachments: record.attachments } : {}),
    ...(record.providerSwitch ? { providerSwitch: record.providerSwitch } : {}),
    ...(record.retry
      ? {
          retry: {
            attempt: record.retry.attempt,
            ...(record.retry.nextAt ? { nextAt: record.retry.nextAt } : {}),
            ...(record.retry.needsReview ? { needsReview: record.retry.needsReview } : {}),
          },
        }
      : {}),
    sender: toQueuedMessageSender(record.source),
    held: record.held,
    state: record.state,
    ...(isPendingSteer(record) ? { steering: true } : {}),
  };
}

/** An agent's message or notice that is still waiting to join the running turn. */
function isPendingSteer(record: PersistedQueuedMessage): boolean {
  const kind = record.source?.kind;
  return (
    record.urgency === "steer" &&
    !record.held &&
    (kind === "agent-message" || kind === "agent-notification")
  );
}

/**
 * The agent queue as a synced collection. Queue changes re-read only partitions someone
 * subscribes to; the rest are marked stale and re-read when a client returns.
 */
export function createAgentQueueBackend(options: {
  agentMessages: Pick<AgentMessageDelivery, "list" | "onChange">;
  /** What was kept beside a queued message, such as the device it came from. */
  describe?: (agentId: string, messageId: string) => Promise<QueuedRowDetails | undefined>;
  onError?: (error: unknown, args: { agentId: string }) => void;
}): AgentQueueBackend {
  const { agentMessages } = options;
  /** Per agent, the re-read that shows a steer still waiting after the delay. */
  const reveals = new Map<string, ReturnType<typeof setTimeout>>();

  /**
   * Most steers join the turn at once, or on a retry a moment later. Leaving their rows out of
   * the collection, rather than only unmarking them, also keeps older apps from showing them.
   */
  function withoutFreshSteers(
    agentId: string,
    records: readonly PersistedQueuedMessage[],
  ): PersistedQueuedMessage[] {
    clearTimeout(reveals.get(agentId));
    reveals.delete(agentId);
    const now = Date.now();
    let next = Infinity;
    const shown = records.filter((record) => {
      if (!isPendingSteer(record)) return true;
      const wait = Date.parse(record.enqueuedAt) + STEER_ROW_DELAY_MS - now;
      if (!(wait > 0)) return true;
      next = Math.min(next, wait, STEER_ROW_DELAY_MS);
      return false;
    });
    if (next !== Infinity) {
      const timer = setTimeout(() => {
        reveals.delete(agentId);
        void backend.notifyChanged({ agentId });
      }, next);
      timer.unref?.();
      reveals.set(agentId, timer);
    }
    return shown;
  }

  const backend: AgentQueueBackend = createMemoryCollectionBackend({
    resource: AgentQueueCollection,
    read: async ({ agentId }) => {
      const { held, waiting, items } = await agentMessages.list(agentId);
      const described = await Promise.all(
        withoutFreshSteers(agentId, items).map(async (item) =>
          toQueuedAgentMessagePayload(item, await options.describe?.(agentId, item.id)),
        ),
      );
      return { items: described, meta: { held, ...(waiting ? { waiting } : {}) } };
    },
    onChange: (notify) => agentMessages.onChange((agentId) => notify({ agentId })),
    onError: options.onError,
  });
  return {
    ...backend,
    close() {
      for (const timer of reveals.values()) clearTimeout(timer);
      reveals.clear();
      backend.close();
    },
  };
}
