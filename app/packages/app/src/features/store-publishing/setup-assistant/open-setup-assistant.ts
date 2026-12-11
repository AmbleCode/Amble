import { buildDraftStoreKey, generateDraftId } from "@/stores/draft-keys";
import { useDraftStore } from "@/stores/draft-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";

/**
 * Opens a new chat in this workspace with the request written out. Nothing is sent: the person
 * picks the agent and presses send, so the first turn is theirs.
 */
export function openSetupAssistant(input: {
  serverId: string;
  workspaceId: string;
  prompt: string;
}): void {
  const workspaceKey = buildWorkspaceTabPersistenceKey(input);
  if (!workspaceKey) return;
  const draftId = generateDraftId();
  useDraftStore.getState().saveDraftInput({
    draftKey: buildDraftStoreKey({ serverId: input.serverId, agentId: "", draftId }),
    draft: { text: input.prompt, attachments: [] },
  });
  useWorkspaceLayoutStore.getState().openTab({
    workspaceKey,
    target: { kind: "draft", draftId },
    intent: "new",
  });
}
