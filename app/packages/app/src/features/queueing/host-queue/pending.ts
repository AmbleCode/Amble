import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";

/**
 * Whether the host still holds a message for this chat, so bulk archiving can leave it open.
 * A host without a queue holds nothing. A host that cannot answer counts as holding one.
 */
export async function hostHoldsMessages(
  client: Pick<DaemonClient, "getLastServerInfoMessage" | "listAgentQueue"> | null,
  agentId: string,
): Promise<boolean> {
  if (!client) return true;
  if (client.getLastServerInfoMessage()?.features?.agentMessageQueue !== true) return false;
  try {
    return (await client.listAgentQueue(agentId)).items.length > 0;
  } catch {
    return true;
  }
}
