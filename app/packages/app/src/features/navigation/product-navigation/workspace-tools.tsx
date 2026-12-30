import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import WandSparkles from "lucide-react-native/icons/wand-sparkles";
import FileDiff from "lucide-react-native/icons/file-diff";
import Plus from "lucide-react-native/icons/plus";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Camera from "lucide-react-native/icons/camera";
import Crop from "lucide-react-native/icons/crop";
import Bug from "lucide-react-native/icons/bug";
import type { LucideIcon } from "lucide-react-native";
import { withUnistyles } from "react-native-unistyles";
import { settingsStyles } from "@/styles/settings";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import type { Theme } from "@/styles/theme";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePreviewWorkspaceNavigation } from "./preview-workspace-navigation";
import { usePreviewQuickAccess } from "./preview-quick-access";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { ScrollView } from "@/components/ui/scroll-view";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useWorkspace } from "@/stores/session-store-hooks";
import { openProjectSettings } from "@/navigation/settings-navigation";
import { WorkspaceScriptsButton, useWorkspaceScriptActions } from "@/screens/workspace/scripts";
import {
  useAppDiagnosis,
  useAttachScreenshot,
  usePreviewCaptureStore,
  PreviewTargetsPanel,
  PreviewErrorCodes,
  cancelPreviewScreenshot,
  requestPreviewScreenshot,
} from "@/features/app-development/app-preview";
import { WorkspaceProjectTools } from "@/features/app-development/app-preview/project-tools/index";
import {
  canCapturePreviewViewport,
  capturePreviewViewport,
} from "@/features/mobile-viewer/client-preview";
import { useToast } from "@/contexts/toast-context";
import { useMobileToolsState } from "./tools-state";

export function MobileWorkspaceTools({
  serverId,
  workspaceId,
  active,
  onAgent,
  onChanges,
  onNewTab,
  onOpenPreview,
  onScriptTerminalStarted,
  onViewTerminal,
}: {
  serverId: string;
  workspaceId: string;
  active: boolean;
  onAgent(): void;
  onChanges(): void;
  onNewTab(): void;
  onOpenPreview(url: string): void;
  onScriptTerminalStarted(terminalId: string, background?: boolean): void;
  onViewTerminal(terminalId: string): void;
}) {
  const { t } = useTranslation();
  usePreviewWorkspaceNavigation({ active, serverId, workspaceId, onAgent });
  const target = useMobileToolsState((state) => state.target);
  const close = useMobileToolsState((state) => state.close);
  const visible = active && target?.serverId === serverId && target.workspaceId === workspaceId;
  const workspace = useWorkspace(serverId, workspaceId);
  const client = useHostRuntimeClient(serverId);
  const { askAgent, pending } = useAppDiagnosis({ serverId, workspaceId });
  usePreviewQuickAccess({ active, serverId });
  const toast = useToast();
  const [page, setPage] = useState<"tools" | "errors">("tools");
  const backToTools = useCallback(() => setPage("tools"), []);
  useEffect(() => {
    if (!visible) setPage("tools");
  }, [visible]);
  const header = useMemo(
    () =>
      page === "errors"
        ? {
            title: t("productNavigation.workspaceTools.previewErrorsTitle"),
            back: {
              onPress: backToTools,
              accessibilityLabel: t("productNavigation.workspaceTools.back"),
            },
            subtitle: (
              <Text style={styles.note}>
                {t("productNavigation.workspaceTools.previewErrorsSubtitle")}
              </Text>
            ),
          }
        : {
            title: "Previews and tools",
            subtitle: <Text style={styles.note}>Run apps and switch preview sets</Text>,
          },
    [page, backToTools, t],
  );
  const changes = useCallback(() => {
    close();
    onChanges();
  }, [close, onChanges]);
  const newTab = useCallback(() => {
    close();
    onNewTab();
  }, [close, onNewTab]);
  const diagnose = useCallback(() => {
    close();
    askAgent();
  }, [close, askAgent]);
  const capture = useCallback(
    async (mode: "attach" | "crop") => {
      const unavailable = "Open the app preview on this device to take a screenshot.";
      if (!canCapturePreviewViewport()) {
        toast.error(unavailable);
        return;
      }
      requestPreviewScreenshot(mode);
      close();
      const started = await capturePreviewViewport().catch(() => false);
      if (!started) {
        cancelPreviewScreenshot();
        toast.error(unavailable);
      }
    },
    [close, toast],
  );
  const attachScreenshot = useAttachScreenshot();
  const heldCapture = usePreviewCaptureStore((state) => state.held);
  const clearHeld = usePreviewCaptureStore((state) => state.clearHeld);
  const openCrop = usePreviewCaptureStore((state) => state.openCrop);
  // iOS captures the viewport before leaving the viewer, so the sheet uses that image.
  const heldForWorkspace =
    heldCapture && heldCapture.serverId === serverId && heldCapture.workspaceId === workspaceId
      ? heldCapture
      : null;
  const canScreenshot = canCapturePreviewViewport() || !!heldForWorkspace;
  const screenshot = useCallback(() => {
    if (heldForWorkspace) {
      clearHeld();
      close();
      void attachScreenshot(serverId, workspaceId, heldForWorkspace.dataUrl);
      return;
    }
    void capture("attach");
  }, [heldForWorkspace, clearHeld, close, attachScreenshot, serverId, workspaceId, capture]);
  const cropScreenshot = useCallback(() => {
    if (heldForWorkspace) {
      clearHeld();
      close();
      openCrop(heldForWorkspace);
      return;
    }
    void capture("crop");
  }, [heldForWorkspace, clearHeld, close, openCrop, capture]);
  const openErrors = useCallback(() => setPage("errors"), []);
  const agentFromErrors = useCallback(() => {
    close();
    onAgent();
  }, [close, onAgent]);
  const commands = useCallback(() => {
    if (workspace?.projectId) {
      close();
      openProjectSettings(serverId, workspace.projectId);
    }
  }, [workspace, close, serverId]);
  const preview = useCallback(
    (url: string) => {
      close();
      onOpenPreview(url);
    },
    [close, onOpenPreview],
  );
  const showTerminal = useCallback(
    (id: string) => {
      close();
      onViewTerminal(id);
    },
    [close, onViewTerminal],
  );
  const scriptTerminalStarted = useCallback(
    (id: string, background?: boolean) => {
      if (!background) close();
      onScriptTerminalStarted(id, background);
    },
    [close, onScriptTerminalStarted],
  );
  const previewServiceStarted = useCallback(
    (id: string) => onScriptTerminalStarted(id, true),
    [onScriptTerminalStarted],
  );
  const scriptActions = useWorkspaceScriptActions({
    client,
    serverId,
    workspaceId,
    scripts: workspace?.scripts ?? [],
    onScriptTerminalStarted: scriptTerminalStarted,
  });
  const terminalIds = useMemo(
    () =>
      workspace?.scripts.flatMap((script) =>
        script.lifecycle === "running" && script.terminalId ? [script.terminalId] : [],
      ) ?? [],
    [workspace],
  );
  return (
    <AdaptiveModalSheet
      webOverlay
      visible={visible}
      onClose={close}
      header={header}
      testID="mobile-workspace-tools"
    >
      <ScrollView contentContainerStyle={styles.content}>
        {page === "errors" ? (
          <PreviewErrorCodes
            serverId={serverId}
            workspaceId={workspaceId}
            onAgent={agentFromErrors}
          />
        ) : (
          <>
            <WorkspaceProjectTools serverId={serverId} workspaceId={workspaceId} active={visible} />
            <PreviewTargetsPanel
              serverId={serverId}
              workspaceId={workspaceId}
              active={visible}
              onSelected={close}
              onServiceStarted={previewServiceStarted}
            />
            <SettingsSection title="Preview" flush>
              <View style={settingsStyles.card}>
                {workspace ? (
                  <View style={settingsStyles.row}>
                    <ScriptsRowCopy />
                    <WorkspaceScriptsButton
                      actions={scriptActions}
                      scripts={workspace.scripts}
                      liveTerminalIds={terminalIds}
                      onViewTerminal={showTerminal}
                      onOpenUrlInBrowserTab={preview}
                      hideLabels
                    />
                  </View>
                ) : null}
                <ToolRow
                  icon={SlidersHorizontal}
                  title="Start commands"
                  hint="Configure how your app launches"
                  onPress={commands}
                  disabled={!workspace}
                  testID="mobile-tools-commands"
                />
                <ToolRow
                  icon={WandSparkles}
                  title="Diagnose and fix"
                  hint="Ask the agent to investigate app issues"
                  onPress={diagnose}
                  disabled={!client || pending}
                  testID="mobile-tools-diagnose"
                />
                {canScreenshot ? (
                  <ToolRow
                    icon={Camera}
                    title="Screenshot"
                    hint={
                      heldForWorkspace
                        ? "Attach the captured app viewport"
                        : "Attach the app preview to the agent"
                    }
                    onPress={screenshot}
                    onLongPress={cropScreenshot}
                    testID="mobile-tools-screenshot"
                  />
                ) : null}
              </View>
            </SettingsSection>
            <SettingsSection title="Development" flush>
              <View style={settingsStyles.card}>
                <ChangesToolRow onPress={changes} />
                <ToolRow
                  icon={Plus}
                  title={t("workspace.tabs.actions.newTab")}
                  hint={t("productNavigation.workspaceTools.newTabHint")}
                  onPress={newTab}
                  testID="mobile-tools-new-tab"
                />
                {canScreenshot ? (
                  <ToolRow
                    icon={Crop}
                    title="Crop screenshot"
                    hint={
                      heldForWorkspace
                        ? "Select part of the captured screenshot"
                        : "Select part of the preview and attach it"
                    }
                    onPress={cropScreenshot}
                    testID="mobile-tools-crop"
                  />
                ) : null}
                <ToolRow
                  icon={Bug}
                  title="Preview errors"
                  hint="See recent app error codes"
                  onPress={openErrors}
                  testID="mobile-tools-errors"
                />
              </View>
            </SettingsSection>
          </>
        )}
      </ScrollView>
    </AdaptiveModalSheet>
  );
}
const styles = StyleSheet.create((theme) => ({
  content: { padding: theme.spacing[4], gap: theme.spacing[3] },
  action: { gap: theme.spacing[3], minHeight: 60 },
  pressed: { backgroundColor: theme.colors.interactionHighlight },
  disabled: { opacity: 0.45 },
  heading: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    fontWeight: theme.fontWeight.semibold,
    letterSpacing: 1,
    marginTop: theme.spacing[2],
  },
  note: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
}));

const iconColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
function ChangesToolRow({ onPress }: { onPress(): void }) {
  const { t } = useTranslation();
  const row = (
    <ToolRow
      icon={FileDiff}
      title="Changes"
      hint={t("rewind.reviewHint")}
      onPress={onPress}
      first
      testID="mobile-tools-review-changes"
    />
  );
  return row;
}
const ThemedChevronRight = withUnistyles(ChevronRight);
function ToolRow({
  icon: Icon,
  title,
  hint,
  onPress,
  onLongPress,
  disabled,
  first,
  testID,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  onPress(): void;
  onLongPress?(): void;
  disabled?: boolean;
  first?: boolean;
  testID?: string;
}) {
  const ThemedIcon = useMemo(() => withUnistyles(Icon), [Icon]);
  const state = useMemo(() => ({ disabled }), [disabled]);
  const rowStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      settingsStyles.row,
      styles.action,
      !first && settingsStyles.rowBorder,
      pressed && styles.pressed,
      disabled && styles.disabled,
    ],
    [first, disabled],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={hint}
      accessibilityState={state}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={500}
      testID={testID}
      style={rowStyle}
    >
      <ThemedIcon size={18} uniProps={iconColor} />
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{title}</Text>
        <Text style={settingsStyles.rowHint}>{hint}</Text>
      </View>
      <ThemedChevronRight size={16} uniProps={iconColor} />
    </Pressable>
  );
}

/** Own component so the scripts row copy stays out of the sheet's deep JSX tree. */
function ScriptsRowCopy() {
  return (
    <View style={settingsStyles.rowContent}>
      <Text style={settingsStyles.rowTitle}>Services</Text>
      <Text style={settingsStyles.rowHint}>Start, restart or stop your app</Text>
    </View>
  );
}
