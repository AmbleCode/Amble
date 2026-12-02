import { bindDotChats, type CompletedDotCreation } from "./chat-bindings";
import type { DotsRepository } from "./repository";

/** Keep exact receipts through a local reload and transient create-flow cleanup. */
export function observeDotChatBindings(
  repository: DotsRepository,
  creations: {
    getState(): { pendingByDraftId: Record<string, CompletedDotCreation> };
    subscribe(listener: () => void): () => void;
  },
) {
  const receipts = new Map<string, CompletedDotCreation>();
  const capture = () => {
    const current = repository.getSnapshot();
    const drafts = new Set(current.data.chats.map((chat) => chat.draftId));
    for (const receipt of Object.values(creations.getState().pendingByDraftId)) {
      if (
        drafts.has(receipt.draftId) &&
        receipt.lifecycle === "sent" &&
        receipt.agentId &&
        receipt.workspaceId
      )
        receipts.set(receipt.draftId, receipt);
    }
    for (const [draftId, receipt] of receipts) {
      const chat = current.data.chats.find((item) => item.draftId === draftId);
      if (
        !chat ||
        (current.status === "saved" &&
          chat.agentId === receipt.agentId &&
          chat.serverId === receipt.serverId &&
          chat.workspaceId === receipt.workspaceId)
      )
        receipts.delete(draftId);
    }
    if (!current.ready || !receipts.size) return;
    const next = bindDotChats(current.data, [...receipts.values()]);
    if (next !== current.data) repository.change(() => next);
  };
  const stopCreations = creations.subscribe(capture);
  const stopRepository = repository.subscribe(capture);
  capture();
  return () => {
    stopCreations();
    stopRepository();
    receipts.clear();
  };
}
