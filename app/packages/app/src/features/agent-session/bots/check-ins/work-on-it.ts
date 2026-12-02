import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { buildDraftStoreKey } from "@/stores/draft-keys";
import { flushDraftPersistStorage, useDraftStore } from "@/stores/draft-store";
import { hasBotsComposerTarget, stageBotsConversationContext } from "../conversation";
import { dotsRepository } from "../device-store";
import type { Dot, DotChat } from "../model";
import { workOnItMessage, type CheckInItem } from "./model";

/**
 * "Work on it" puts the item into the Owner's own unsent message box in this Bot's conversation.
 * It never sends: the Owner reads the text, which came from a Bot's run, and sends it as their own
 * message or deletes it. It uses the same exact-target staging as page context, so a changed chat
 * or host stages nothing, and an item already staged is not added twice.
 */
export async function stageWorkOnIt(
  input: { serverId: string; chat: DotChat; dot: Dot; item: CheckInItem },
  isCurrent: () => boolean,
): Promise<"staged" | "already-staged"> {
  const { serverId, chat, dot, item } = input;
  if (!chat.agentId || !chat.workspaceId || chat.serverId !== serverId)
    throw new Error("DOTS_CONTEXT_TARGET_CHANGED");
  const target = {
    serverId,
    workspaceId: chat.workspaceId,
    agentId: chat.agentId,
    dotId: dot.id,
    draftId: chat.draftId,
  };
  const runtime = getHostRuntimeStore();
  const message = workOnItMessage(item);
  return stageBotsConversationContext(
    { target, text: message.text, marker: message.marker },
    {
      isCurrent,
      hasTarget: (value) => hasBotsComposerTarget(dotsRepository.getSnapshot().data, value),
      getClient: (id) => runtime.getClient(id),
      isConnected: (id) => isHostRuntimeConnected(runtime.getSnapshot(id)),
      saveSong: () => dotsRepository.flush(),
      hydrate: async (value) => {
        await useDraftStore.getState().hydrateDraftInput({ draftKey: buildDraftStoreKey(value) });
      },
      readDraft: (value) => useDraftStore.getState().getDraftInput(buildDraftStoreKey(value)),
      writeText: (value, text) =>
        useDraftStore.getState().editDraftText({ draftKey: buildDraftStoreKey(value), text }),
      flushDraft: flushDraftPersistStorage,
    },
  );
}
