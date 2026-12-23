// The workspace's Files panel inside a Bot's own chat, under Bots chrome. It is a companion view
// beside the conversation: hidden until the person opens Files, and a file opens in the Bots file
// viewer over the chat instead of taking them to the Workspaces section.
import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import X from "lucide-react-native/icons/x";
import { Button } from "@/components/ui/button";
import {
  createPaneFocusContextValue,
  PaneFocusProvider,
  PaneProvider,
  type PaneContextValue,
} from "@/panels/pane-context";
import { filesPanelRegistration } from "@/panels/files-panel";
import type { WorkspaceTabTarget } from "@/workspace-tabs/model";
import type { WorkspaceFileOpenRequest } from "@/workspace/file-open";
import { Text } from "../kit/components";
import { useBotsStrings } from "../kit/strings";
import { botsColor } from "../kit/tokens";

const FilesPanel = filesPanelRegistration.component;
const noop = () => {};

function openFileRequest(target: WorkspaceTabTarget): WorkspaceFileOpenRequest | null {
  if (target.kind !== "file") return null;
  const { kind: _kind, ...location } = target;
  return { location, disposition: "main" };
}

export function BotsFilesPane({
  basePane,
  openFile,
  focused,
  onClose,
}: {
  basePane: PaneContextValue;
  openFile(request: WorkspaceFileOpenRequest): void;
  focused: boolean;
  onClose?(): void;
}) {
  const { t } = useBotsStrings();
  const openTarget = useCallback(
    (target: WorkspaceTabTarget) => {
      const request = openFileRequest(target);
      if (request) openFile(request);
    },
    [openFile],
  );
  const filesPane = useMemo<PaneContextValue>(
    () => ({
      ...basePane,
      tabId: `${basePane.tabId}:files`,
      target: { kind: "files" },
      state: undefined,
      openTab: openTarget,
      openPreferredTarget: openTarget,
      openTargetToSide: openTarget,
      closeCurrentTab: onClose ?? noop,
      retargetCurrentTab: noop,
      setCurrentTabState: noop,
      openFileInWorkspace: openFile,
      revealWorkspaceSupportingView: undefined,
    }),
    [basePane, onClose, openFile, openTarget],
  );
  const focus = useMemo(
    () =>
      createPaneFocusContextValue({
        isWorkspaceFocused: focused,
        isPaneFocused: focused,
      }),
    [focused],
  );
  return (
    <View style={styles.root} testID="bots-files-pane">
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.heading} numberOfLines={1}>
          {t("Files")}
        </Text>
        {onClose ? (
          <Button
            size="sm"
            variant="ghost"
            leftIcon={X}
            accessibilityLabel={t("Close")}
            onPress={onClose}
            testID="bots-files-close"
          />
        ) : null}
      </View>
      <View style={styles.body}>
        <PaneProvider value={filesPane}>
          <PaneFocusProvider value={focus}>
            <FilesPanel />
          </PaneFocusProvider>
        </PaneProvider>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    backgroundColor: botsColor(theme, "background"),
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: botsColor(theme, "border"),
  },
  heading: {
    flex: 1,
    minWidth: 0,
    color: botsColor(theme, "foreground"),
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  body: { flex: 1, minHeight: 0, minWidth: 0 },
}));
