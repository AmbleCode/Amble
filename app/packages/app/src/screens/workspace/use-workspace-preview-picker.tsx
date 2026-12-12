import { useCallback, useMemo, useState, type ReactElement } from "react";
import {
  isWorkspacePreviewPickerVisible,
  WorkspacePreviewPicker,
  WorkspacePreviewPickerTrigger,
} from "@/features/app-development/app-preview";

interface WorkspacePreviewPickerInput {
  serverId: string;
  workspaceId: string;
  /** The workspace route is the one on screen. */
  active: boolean;
  /** The narrow header has no room for the button. */
  compact: boolean;
  /** The workspace's scripts; with none there is nothing to preview. */
  scriptCount: number;
  onServiceStarted(terminalId: string, background?: boolean): void;
}

/**
 * The header's preview button and the sheet it opens. The button can leave and rejoin the toolbar
 * while the sheet stays with the workspace, so a start in progress is not cancelled by a resize.
 */
export function useWorkspacePreviewPicker({
  serverId,
  workspaceId,
  active,
  compact,
  scriptCount,
  onServiceStarted,
}: WorkspacePreviewPickerInput): { trigger: ReactElement | null; sheet: ReactElement | null } {
  const offered = !compact && scriptCount > 0;
  const key = JSON.stringify([serverId, workspaceId]);
  // Mounted from the first press on; a workspace that never opens it pays nothing.
  const [opened, setOpened] = useState<{ key: string; visible: boolean } | null>(null);
  const open = useCallback(() => setOpened({ key, visible: true }), [key]);
  const setVisible = useCallback((visible: boolean) => setOpened({ key, visible }), [key]);
  const serviceStarted = useCallback(
    (terminalId: string) => onServiceStarted(terminalId, true),
    [onServiceStarted],
  );

  // Stable, because the header that holds it is memoized.
  const trigger = useMemo(
    () => (offered ? <WorkspacePreviewPickerTrigger onPress={open} /> : null),
    [offered, open],
  );

  return {
    trigger,
    sheet:
      opened?.key === key ? (
        <WorkspacePreviewPicker
          serverId={serverId}
          workspaceId={workspaceId}
          showTrigger={false}
          visible={isWorkspacePreviewPickerVisible(active && opened.visible, opened.key, key)}
          onVisibleChange={setVisible}
          onServiceStarted={serviceStarted}
        />
      ) : null,
  };
}
