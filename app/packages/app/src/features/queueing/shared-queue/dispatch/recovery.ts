import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { SharedQueueEntry } from "@getpaseo/protocol/shared-queue";
import type { ComposerAttachment } from "@/attachments/types";
import type { MessageSubmissionWriter } from "@/composer/actions";
import { createUserMessage } from "@/types/stream";
import { applySharedQueueResponse, readSynchronizedQueueItem } from "../sync";
import { isStagingFailed } from "../store";

type QueueDelivery = { kind: "local" | "waiting" } | { kind: "host"; entry: SharedQueueEntry };

/** A reconnect must reconcile retirement and share the host's offline-dispatch claim. */
export function resolveQueueDelivery(
  serverId: string,
  agentId: string,
  client: DaemonClient,
  item: { id: string; attachments: readonly ComposerAttachment[] },
): QueueDelivery {
  const features = client.getLastServerInfoMessage?.()?.features;
  if (!features?.sharedPendingQueue) return { kind: "local" };
  const { ready, entry } = readSynchronizedQueueItem(serverId, agentId, item.id);
  if (!ready || !entry || entry.heldForEditing) return { kind: "waiting" };
  const carriesImages = item.attachments.some(
    (attachment) =>
      attachment.kind === "image" ||
      (attachment.kind === "browser_element" && attachment.attachment.screenshot),
  );
  if (
    entry.attachmentCount > 0 &&
    !entry.staged &&
    // Staging gave up for this item: stop waiting and send from this device.
    !isStagingFailed(serverId, agentId, item.id) &&
    features.sharedPendingQueueAttachments &&
    (!carriesImages || features.sharedPendingQueueImages)
  )
    return { kind: "waiting" };
  return features.sharedPendingQueueSend && (entry.attachmentCount === 0 || entry.staged)
    ? { kind: "host", entry }
    : { kind: "local" };
}

export async function sendHostQueuedRequest({
  serverId,
  client,
  entry,
  submission,
}: {
  serverId: string;
  client: DaemonClient;
  entry: SharedQueueEntry;
  submission: MessageSubmissionWriter;
}): Promise<void> {
  const messageId = `shared:${entry.sourceId}:${entry.id}`;
  submission.begin(
    entry.agentId,
    createUserMessage({ clientMessageId: messageId, text: entry.text, timestamp: new Date() }),
  );
  try {
    const snapshot = await client.sendSharedQueue({
      sourceId: entry.sourceId,
      agentId: entry.agentId,
      itemId: entry.id,
      expectedText: entry.text,
      activeTurnBehavior: "steer",
    });
    submission.accept(entry.agentId, messageId);
    applySharedQueueResponse(serverId, client, snapshot);
  } catch (error) {
    if (submission.reject(entry.agentId, messageId) !== "accepted") throw error;
  }
}
