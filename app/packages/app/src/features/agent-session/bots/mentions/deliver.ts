/**
 * Sends a tagged message through the host's ordinary person-to-agent message request, so the
 * host's own permission checks decide what the person can reach. A busy chat queues it.
 */
import type { TagTarget } from "./tags";

export interface TagClient {
  fetchAgent(input: {
    agentId: string;
    timeout: number;
  }): Promise<{ agent: { archivedAt?: unknown; status?: string } } | null>;
  sendAgentMessage(
    agentId: string,
    text: string,
    options: { messageId: string; activeTurnBehavior: "queue" },
  ): Promise<{ deliveryStatus?: "queued" }>;
}

export interface TagDelivery {
  target: TagTarget & { serverId: string; agentId: string };
  messageId: string;
  /** The chat was working, so the message waits for its current turn. */
  busy: boolean;
}

export interface TagFailure {
  target: TagTarget;
  reason: string;
}

/** A short line telling the recipient who this is from and where it was written. */
export function taggedMessage(body: string, chatTitle: string | null): string {
  const title = chatTitle?.replace(/\s+/g, " ").trim().slice(0, 80);
  const from = title ? `my chat "${title}"` : "another chat";
  return `(I tagged you from ${from}.)\n\n${body}`;
}

export async function deliverTags(input: {
  targets: readonly (TagTarget & { serverId: string; agentId: string })[];
  text: string;
  getClient(serverId: string): TagClient | null | undefined;
  /** The same id for a retry of the same message, so the host never delivers it twice. */
  messageId(target: TagTarget): string;
}): Promise<{ sent: TagDelivery[]; failed: TagFailure[] }> {
  const sent: TagDelivery[] = [];
  const failed: TagFailure[] = [];
  for (const target of input.targets) {
    try {
      const client = input.getClient(target.serverId);
      if (!client) throw new Error("its computer is not connected");
      const current = await client.fetchAgent({ agentId: target.agentId, timeout: 10000 });
      if (!current || current.agent.archivedAt) throw new Error("its chat is archived or gone");
      const messageId = input.messageId(target);
      const receipt = await client.sendAgentMessage(target.agentId, input.text, {
        messageId,
        activeTurnBehavior: "queue",
      });
      sent.push({
        target,
        busy: current.agent.status === "running" && receipt.deliveryStatus === "queued",
        messageId,
      });
    } catch (error) {
      failed.push({ target, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  return { sent, failed };
}
