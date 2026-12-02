import { deleteAttachments, persistAttachmentFromDataUrl } from "@/attachments/service";
import { useDraftStore } from "@/stores/draft-store";
import { buildDraftStoreKey, generateDraftId } from "@/stores/draft-keys";
import {
  collectAllPanes,
  collectAllTabs,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import type { WorkspaceFileComposerAttachment } from "@/attachments/types";
import { appendWorkspaceFileAttachment } from "@/attachments/workspace-file";

function selectScreenshotTarget(workspaceKey: string) {
  const store = useWorkspaceLayoutStore.getState();
  const layout = store.layoutByWorkspace[workspaceKey];
  const candidates = layout
    ? collectAllTabs(layout.root).filter(
        (tab) => tab.target.kind === "agent" || tab.target.kind === "draft",
      )
    : [];
  const panes = layout ? collectAllPanes(layout.root) : [];
  const currentPane = panes.find((pane) => pane.id === layout?.focusedPaneId);
  const sidePane = panes.find((pane) => pane.id === store.sidePaneIdByWorkspace[workspaceKey]);
  // Prefer the selected composer, including the Agent pane beside Studio.
  const existing =
    candidates.find((tab) => !!currentPane && tab.tabId === currentPane.focusedTabId) ??
    candidates.find((tab) => !!sidePane && tab.tabId === sidePane.focusedTabId) ??
    (candidates.length === 1 ? candidates[0] : undefined);
  const target = existing?.target ?? { kind: "draft" as const, draftId: generateDraftId() };
  return { store, target };
}

/** User-initiated viewport capture. This path never creates an agent or sends a message. */
export async function attachViewportScreenshot(input: {
  serverId: string;
  workspaceId: string;
  compact: boolean;
  capture(): Promise<string | null>;
  isActive(): boolean;
}) {
  const workspaceKey = buildWorkspaceTabPersistenceKey(input);
  if (!workspaceKey || !input.isActive()) return;
  const { store, target } = selectScreenshotTarget(workspaceKey);
  if (target.kind !== "agent" && target.kind !== "draft") return;
  const draftKey = buildDraftStoreKey({
    serverId: input.serverId,
    agentId: target.kind === "agent" ? target.agentId : "",
    draftId: target.kind === "draft" ? target.draftId : undefined,
  });
  const dataUrl = await input.capture();
  if (!input.isActive()) return;
  if (
    !dataUrl ||
    dataUrl.length > 12_000_000 ||
    !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)
  )
    throw new Error("PREVIEW_SCREENSHOT_FAILED");
  await useDraftStore.getState().hydrateDraftInput({ draftKey });
  if (!input.isActive()) return;
  const metadata = await persistAttachmentFromDataUrl({
    dataUrl,
    mimeType: dataUrl.startsWith("data:image/png") ? "image/png" : "image/jpeg",
    fileName: dataUrl.startsWith("data:image/png") ? "app-screenshot.png" : "app-screenshot.jpg",
  });
  if (!input.isActive()) {
    await deleteAttachments([metadata]);
    return;
  }
  const drafts = useDraftStore.getState();
  const previous = drafts.getDraftInput(draftKey) ?? { text: "", attachments: [] };
  drafts.saveDraftInput({
    draftKey,
    draft: { ...previous, attachments: [...previous.attachments, { kind: "image", metadata }] },
  });
  // Focus the composer where it already lives without changing the user's layout.
  store.openTab({
    workspaceKey,
    target,
    intent: "reveal",
  });
  return target;
}

/**
 * Append a text note (for example a preview error list) to the same agent draft the
 * screenshot flow targets. Existing text and attachments are preserved.
 */
export async function attachAgentNote(input: {
  serverId: string;
  workspaceId: string;
  compact: boolean;
  text: string;
  files?: readonly WorkspaceFileComposerAttachment[];
  isTargetAllowed?(
    target: { kind: "agent"; agentId: string } | { kind: "draft"; draftId: string },
  ): boolean;
  isActive(): boolean;
}) {
  const workspaceKey = buildWorkspaceTabPersistenceKey(input);
  const note = input.text.trim();
  if (!workspaceKey || !input.isActive() || (note.length === 0 && !input.files?.length)) return;
  const { store, target } = selectScreenshotTarget(workspaceKey);
  if (target.kind !== "agent" && target.kind !== "draft") return;
  if (input.isTargetAllowed && !input.isTargetAllowed(target))
    throw new Error("DRAFT_TARGET_SCOPE_MISMATCH");
  const draftKey = buildDraftStoreKey({
    serverId: input.serverId,
    agentId: target.kind === "agent" ? target.agentId : "",
    draftId: target.kind === "draft" ? target.draftId : undefined,
  });
  await useDraftStore.getState().hydrateDraftInput({ draftKey });
  if (!input.isActive()) return;
  const drafts = useDraftStore.getState();
  const previous = drafts.getDraftInput(draftKey) ?? { text: "", attachments: [] };
  let text = previous.text;
  if (note) text = previous.text ? `${previous.text}\n\n${note}` : note;
  drafts.saveDraftInput({
    draftKey,
    draft: {
      ...previous,
      text,
      attachments: (input.files ?? []).reduce(
        (attachments, file) => appendWorkspaceFileAttachment(attachments, file),
        previous.attachments,
      ),
    },
  });
  const paneId = input.compact ? null : store.ensureSidePane(workspaceKey);
  store.openTab({
    workspaceKey,
    target,
    intent: "reveal",
    ...(paneId ? { placement: { mode: "pane", paneId } as const } : {}),
  });
  return target;
}
