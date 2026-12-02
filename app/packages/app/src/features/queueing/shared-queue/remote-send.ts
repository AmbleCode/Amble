import { useCallback, useRef, useState } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { SharedQueueEntry } from "@getpaseo/protocol/shared-queue";
import { useSessionStore } from "@/stores/session-store";
import { updateSharedQueue, useSharedQueueStore } from "./store";

/** Request delivery from the owning host; the selecting device receives no attachment bytes. */
export function useRemoteQueueSend({
  client,
  entry,
  serverId,
}: {
  client: DaemonClient;
  entry: SharedQueueEntry;
  serverId: string;
}) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const sending = useRef(false);
  const supported =
    client.getLastServerInfoMessage?.()?.features?.sharedPendingQueueSend === true &&
    Boolean(client.sendSharedQueue);
  const waitingForAttachments = entry.attachmentCount > 0 && entry.staged !== true;
  const clearError = useCallback(() => setFailed(false), []);
  const send = useCallback(() => {
    if (sending.current || !supported || waitingForAttachments) return;
    sending.current = true;
    setPending(true);
    setFailed(false);
    const owner = useSharedQueueStore.getState().hosts[serverId]?.sourceId;
    void (async () => {
      try {
        const { sourceId: _sessionId, ...snapshot } = await client.sendSharedQueue({
          sourceId: entry.sourceId,
          agentId: entry.agentId,
          itemId: entry.id,
          expectedText: entry.text,
        });
        if (
          owner &&
          useSharedQueueStore.getState().hosts[serverId]?.sourceId === owner &&
          useSessionStore.getState().sessions[serverId]?.client === client
        )
          updateSharedQueue(serverId, snapshot);
      } catch {
        setFailed(true);
      } finally {
        sending.current = false;
        setPending(false);
      }
    })();
  }, [
    client,
    entry.agentId,
    entry.id,
    entry.sourceId,
    entry.text,
    serverId,
    supported,
    waitingForAttachments,
  ]);
  return { send, pending, failed, supported, waitingForAttachments, clearError };
}
