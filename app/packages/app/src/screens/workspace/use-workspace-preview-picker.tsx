import { useCallback, useState, type ReactElement } from "react";
import {
  isWorkspacePreviewPickerVisible,
  WorkspacePreviewPicker,
} from "@/features/app-development/app-preview";

interface WorkspacePreviewPickerInput {
  serverId: string;
  workspaceId: string;
  /** The workspace route is the one on screen. */
  active: boolean;
  /** The workspace's scripts; with none there is nothing to preview. */
  scriptCount: number;
  onServiceStarted(terminalId: string, background?: boolean): void;
}

/**
 * The Previews sheet and the action that opens it from the workspace header menu. The sheet
 * stays with the workspace, so a start in progress is not cancelled by a resize.
 */
export function useWorkspacePreviewPicker({
  serverId,
  workspaceId,
  active,
  scriptCount,
  onServiceStarted,
}: WorkspacePreviewPickerInput): {
  open: (() => void) | undefined;
  sheet: ReactElement | null;
} {
  const offered = scriptCount > 0;
  const key = JSON.stringify([serverId, workspaceId]);
  // Mounted from the first press on; a workspace that never opens it pays nothing.
  const [opened, setOpened] = useState<{ key: string; visible: boolean } | null>(null);
  const open = useCallback(() => setOpened({ key, visible: true }), [key]);
  const setVisible = useCallback((visible: boolean) => setOpened({ key, visible }), [key]);
  const serviceStarted = useCallback(
    (terminalId: string) => onServiceStarted(terminalId, true),
    [onServiceStarted],
  );

  return {
    open: offered ? open : undefined,
    sheet:
      opened?.key === key ? (
        <WorkspacePreviewPicker
          serverId={serverId}
          workspaceId={workspaceId}
          visible={isWorkspacePreviewPickerVisible(active && opened.visible, opened.key, key)}
          onVisibleChange={setVisible}
          onServiceStarted={serviceStarted}
        />
      ) : null,
  };
}
