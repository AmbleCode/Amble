import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { NativePreviewScreen } from "./native-preview-screen";
import { HostIdlePreview } from "@/features/preview-lifecycle/preview-idle";
import { useCallback } from "react";
import { createWorkspaceFileTabTarget, type WorkspaceFileLocation } from "@/workspace/file-open";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { FOCUSED_PANE_PLACEMENT, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";

const NATIVE_PREVIEW_SHEET_HEADER = { title: "Native preview" } as const;
const NATIVE_PREVIEW_SHEET_BODY_STYLE = { minHeight: 360 } as const;

export function NativePreviewSheet({
  visible,
  onClose,
  serverId,
  workspaceId,
  projectId,
}: {
  visible: boolean;
  onClose(): void;
  serverId: string;
  workspaceId: string;
  projectId: string;
}) {
  const openSource = useCallback(
    (location: WorkspaceFileLocation) => {
      if (!visible) return;
      const workspaceKey = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
      if (!workspaceKey) return;
      const store = useWorkspaceLayoutStore.getState();
      const tabId = store.openTab({
        workspaceKey,
        target: createWorkspaceFileTabTarget(location),
        intent: "reveal",
        placement: FOCUSED_PANE_PLACEMENT,
      });
      if (tabId) {
        store.focusTab(workspaceKey, tabId);
        onClose();
      }
    },
    [onClose, serverId, workspaceId, visible],
  );
  return (
    <AdaptiveModalSheet
      header={NATIVE_PREVIEW_SHEET_HEADER}
      visible={visible}
      onClose={onClose}
      testID="native-preview-sheet"
      scrollable={false}
      desktopHeight="auto"
      bodyStyle={NATIVE_PREVIEW_SHEET_BODY_STYLE}
    >
      {visible ? (
        <HostIdlePreview
          serverId={serverId}
          identity={`${serverId}:${workspaceId}:${projectId}`}
          onIdle={onClose}
        >
          <NativePreviewScreen
            key={`${serverId}:${workspaceId}:${projectId}`}
            serverId={serverId}
            workspaceId={workspaceId}
            projectId={projectId}
            contentInset={false}
            onOpenSource={openSource}
          />
        </HostIdlePreview>
      ) : null}
    </AdaptiveModalSheet>
  );
}
