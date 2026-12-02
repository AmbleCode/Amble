import { useCallback, useMemo, useState } from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Wrench } from "lucide-react-native";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { ScrollView } from "@/components/ui/scroll-view";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useWorkspace } from "@/stores/session-store-hooks";
import { useSessionStore } from "@/stores/session-store";
import { PreviewSourcesPanel, type PreviewSource } from "./sources";
import { createLocalPublishModel } from "@/features/store-publishing/local-publish/state/index";
import { describeSelectedPreview, previewProjectKey } from "./model";
import { usePreviewSets } from "./store";
import { styles } from "./styles";
import { pickerHeader } from "./header";

const PREVIEW_PICKER_HINT = "Choose a built app or development preview to test and share.";

export function isWorkspacePreviewPickerVisible(
  active: boolean,
  requestedKey: string | null,
  workspaceKey: string,
) {
  return active && requestedKey === workspaceKey;
}

/** Toolbar placement can remount; the picker and its launch stay workspace-owned. */
export function WorkspacePreviewPickerTrigger({
  onPress,
  label,
  size = "sm",
  style,
}: {
  onPress(): void;
  label?: string;
  size?: "sm";
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size={size}
          style={style}
          leftIcon={Wrench}
          accessibilityLabel={label ?? "Manage app previews"}
          testID="workspace-preview-picker"
          onPress={onPress}
        >
          {label}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <Text style={styles.hint}>{PREVIEW_PICKER_HINT}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

export { PreviewTargetsPanel } from "./panel";
export type { PreviewTarget, PreviewSet } from "./model";
export { usePreviewTargetName, parsePreviewViewport } from "./metadata";

interface WorkspacePreviewPickerProps {
  serverId: string;
  workspaceId: string;
  onServiceStarted?(terminalId: string): void;
  children?: React.ReactNode;
  /** Guided's visible entry uses the same picker and launch owner. */
  label?: string;
  /** Thin-chrome toolbar callers pass `xs` so the trigger matches the icon buttons. */
  size?: "sm";
  style?: StyleProp<ViewStyle>;
  /** A retained chooser can be opened from More when its toolbar action is irrelevant. */
  showTrigger?: boolean;
  visible?: boolean;
  onVisibleChange?(visible: boolean): void;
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
  label,
  size = "sm",
  style,
  showTrigger = true,
  visible: controlledVisible,
  onVisibleChange,
}: WorkspacePreviewPickerProps) {
  const [localVisible, setVisible] = useState(false);
  const [launching, setLaunching] = useState(false);
  const visible = controlledVisible ?? localVisible;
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
  const workspace = useWorkspace(serverId, workspaceId);
  const connected = useHostRuntimeIsConnected(serverId);
  const saved = usePreviewSets(
    (state) => state.byProject[previewProjectKey(serverId, workspace?.projectId ?? "")],
  );
  const status = useMemo(
    () => describeSelectedPreview(workspace?.scripts ?? [], saved, connected),
    [connected, saved, workspace?.scripts],
  );
  const close = useCallback(() => {
    setLaunching(false);
    setVisible(false);
    onVisibleChange?.(false);
  }, [onVisibleChange]);
  const open = useCallback(() => {
    setLaunching(false);
    setVisible(true);
    onVisibleChange?.(true);
  }, [onVisibleChange]);
  const showLoadingViews = useCallback(() => setLaunching(true), []);
  const settleLaunch = useCallback(() => setLaunching(false), []);
  return (
    <>
      {showTrigger ? (
        <WorkspacePreviewPickerTrigger onPress={open} label={label} size={size} style={style} />
      ) : null}
      {showTrigger && label ? (
        <Text numberOfLines={1} style={styles.headerStatus}>
          {source === "builds" ? "Built apps" : status}
        </Text>
      ) : null}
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
