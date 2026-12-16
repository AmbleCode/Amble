import { useCallback, useState } from "react";
import { View } from "react-native";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { ScrollView } from "@/components/ui/scroll-view";
import { useSessionStore } from "@/stores/session-store";
import { PreviewSourcesPanel, type PreviewSource } from "./sources";
import { createLocalPublishModel } from "@/features/store-publishing/local-publish/state/index";
import { styles } from "./styles";
import { pickerHeader } from "./header";

export function isWorkspacePreviewPickerVisible(
  active: boolean,
  requestedKey: string | null,
  workspaceKey: string,
) {
  return active && requestedKey === workspaceKey;
}

export { PreviewTargetsPanel } from "./panel";
export type { PreviewTarget, PreviewSet } from "./model";
export { usePreviewTargetName, parsePreviewViewport } from "./metadata";

interface WorkspacePreviewPickerProps {
  serverId: string;
  workspaceId: string;
  onServiceStarted?(terminalId: string): void;
  children?: React.ReactNode;
  visible: boolean;
  onVisibleChange(visible: boolean): void;
}

export function WorkspacePreviewPicker(props: WorkspacePreviewPickerProps) {
  return (
    <WorkspacePreviewPickerOwner
      key={JSON.stringify([props.serverId, props.workspaceId])}
      {...props}
    />
  );
}

function WorkspacePreviewPickerOwner({
  serverId,
  workspaceId,
  onServiceStarted,
  children,
  visible,
  onVisibleChange,
}: WorkspacePreviewPickerProps) {
  const [launching, setLaunching] = useState(false);
  const buildsAvailable = useSessionStore((state) => {
    const info = state.sessions[serverId]?.serverInfo;
    return (
      info?.features?.localPublish === true && info.permissions?.includes("publish.manage") === true
    );
  });
  const [source, setSource] = useState<PreviewSource>(() =>
    buildsAvailable ? "builds" : "development",
  );
  const [visitedBuilds, setVisitedBuilds] = useState(buildsAvailable);
  const [localModel] = useState(() => createLocalPublishModel(workspaceId));
  const chooseSource = useCallback((next: PreviewSource) => {
    setSource(next);
    if (next === "builds") setVisitedBuilds(true);
  }, []);
  const close = useCallback(() => {
    setLaunching(false);
    onVisibleChange(false);
  }, [onVisibleChange]);
  const showLoadingViews = useCallback(() => setLaunching(true), []);
  const settleLaunch = useCallback(() => setLaunching(false), []);
  return (
    <>
      <AdaptiveModalSheet
        webOverlay
        keepMounted
        visible={visible && !launching}
        onClose={close}
        header={pickerHeader}
        desktopMaxWidth={520}
        testID="workspace-preview-picker-sheet"
      >
        <ScrollView contentContainerStyle={styles.panel}>
          <View style={styles.content}>
            <PreviewSourcesPanel
              key={JSON.stringify([serverId, workspaceId])}
              serverId={serverId}
              workspaceId={workspaceId}
              active={visible}
              source={source}
              onSourceChange={chooseSource}
              visitedBuilds={visitedBuilds}
              localModel={localModel}
              onSelected={close}
              onServiceStarted={onServiceStarted}
              onOpening={showLoadingViews}
              onLaunchSettled={settleLaunch}
            />
            {children}
          </View>
        </ScrollView>
      </AdaptiveModalSheet>
    </>
  );
}
