import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet, SheetHeaderSubtitle } from "@/components/adaptive-modal-sheet";
import { classifyChatMediaPath } from "@/assistant-file-links";
import { useChatMediaViewerStore } from "@/features/file-previews/chat-media-viewer";
import { filePanelRegistration } from "@/panels/file-panel";
import {
  PaneFocusProvider,
  PaneProvider,
  createPaneFocusContextValue,
  type PaneContextValue,
} from "@/panels/pane-context";
import { useWorkspaceDirectory } from "@/stores/session-store-hooks";
import { buildAbsoluteExplorerPath } from "@/utils/explorer-paths";
import type { WorkspaceFileLocation, WorkspaceFileOpenRequest } from "@/workspace/file-open";

const FilePanel = filePanelRegistration.component;
const FOCUSED = createPaneFocusContextValue({ isWorkspaceFocused: true, isPaneFocused: true });

/**
 * A file a Bot's chat links to opens in a modal over the Bots tab, never in the workspace. Images,
 * video and audio use the shared chat media viewer; every other file (csv, pdf, documents, code)
 * uses the same file viewer as the workspace file tab. The host still authorizes every read.
 */
export function useBotsFileModal(input: {
  serverId: string;
  workspaceId: string;
  basePane: PaneContextValue;
}) {
  const { serverId, workspaceId, basePane } = input;
  const workspaceRoot = useWorkspaceDirectory(serverId, workspaceId) ?? "";
  const [location, setLocation] = useState<WorkspaceFileLocation | null>(null);
  const openMedia = useChatMediaViewerStore((state) => state.open);
  const open = useCallback(
    (request: WorkspaceFileOpenRequest) => {
      const loc = request.location;
      const media = loc.artifact ? null : classifyChatMediaPath(loc.path);
      if (media && workspaceRoot) {
        openMedia({
          serverId,
          workspaceRoot,
          path: buildAbsoluteExplorerPath({ workspaceRoot, entryPath: loc.path }),
          kind: media,
          label: loc.path.split(/[/]/).findLast(Boolean) ?? loc.path,
        });
        return;
      }
      setLocation(loc);
    },
    [openMedia, serverId, workspaceRoot],
  );
  const close = useCallback(() => setLocation(null), []);
  const modalPane = useMemo<PaneContextValue | null>(
    () =>
      location
        ? {
            ...basePane,
            tabId: `${basePane.tabId}:file`,
            target: { kind: "file", ...location },
            state: undefined,
            openTab: close,
            openPreferredTarget: close,
            openTargetToSide: close,
            closeCurrentTab: close,
            retargetCurrentTab: close,
            setCurrentTabState: noop,
            openFileInWorkspace: open,
          }
        : null,
    [basePane, close, location, open],
  );
  const fileName = location?.path.split(/[/]/).findLast(Boolean) ?? "";
  const modal = modalPane ? (
    <AdaptiveModalSheet
      visible
      onClose={close}
      header={{
        title: fileName,
        subtitle: location ? <SheetHeaderSubtitle text={location.path} /> : undefined,
      }}
      desktopMaxWidth={960}
      desktopHeight="85%"
      scrollable={false}
      bodyStyle={styles.body}
      testID="bots-file-modal"
    >
      <View style={styles.viewer}>
        <PaneProvider value={modalPane}>
          <PaneFocusProvider value={FOCUSED}>
            <FilePanel />
          </PaneFocusProvider>
        </PaneProvider>
      </View>
    </AdaptiveModalSheet>
  ) : null;
  return { open, modal };
}

function noop() {}

const styles = StyleSheet.create({
  body: { flex: 1, minHeight: 360 },
  viewer: { flex: 1, minHeight: 360 },
});
