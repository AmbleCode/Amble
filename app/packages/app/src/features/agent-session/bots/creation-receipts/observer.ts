import { observeDotChatBindings } from "../binding-observer";
import type { DotsRepository } from "../repository";
import type { createBotsCreationReceipts } from "./repository";

/** Durable receipts bridge background/restart completion to the existing binding reducer. */
export function observeSavedBotsCreationBindings(
  repository: DotsRepository,
  receipts: ReturnType<typeof createBotsCreationReceipts>,
  onError: () => void,
) {
  let disposed = false;
  const acknowledging = new Set<string>();
  const stopBinding = observeDotChatBindings(repository, receipts);
  const scan = () => {
    if (disposed) return;
    const snapshot = repository.getSnapshot();
    if (!snapshot.ready) return;
    void receipts.load(snapshot.data.chats.map((chat) => chat.draftId)).catch(() => {
      if (!disposed) onError();
    });
    if (snapshot.status !== "saved") return;
    for (const receipt of Object.values(receipts.getState().pendingByDraftId)) {
      const chat = snapshot.data.chats.find((entry) => entry.draftId === receipt.draftId);
      if (
        !chat ||
        chat.serverId !== receipt.serverId ||
        chat.workspaceId !== receipt.workspaceId ||
        chat.agentId !== receipt.agentId ||
        acknowledging.has(receipt.draftId)
      )
        continue;
      acknowledging.add(receipt.draftId);
      void receipts
        .acknowledge(receipt)
        .catch(() => {
          if (!disposed) onError();
        })
        .finally(() => acknowledging.delete(receipt.draftId));
    }
  };
  const stopRepository = repository.subscribe(scan);
  const stopReceipts = receipts.subscribe(scan);
  scan();
  return () => {
    disposed = true;
    stopBinding();
    stopRepository();
    stopReceipts();
  };
}
