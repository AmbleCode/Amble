import { useCallback, useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import Camera from "lucide-react-native/icons/camera";
import Keyboard from "lucide-react-native/icons/keyboard";
import Maximize from "lucide-react-native/icons/maximize";
import Minimize from "lucide-react-native/icons/minimize";
import RotateCwSquare from "lucide-react-native/icons/rotate-cw-square";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import Square from "lucide-react-native/icons/square";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import WandSparkles from "lucide-react-native/icons/wand-sparkles";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import FlaskConical from "lucide-react-native/icons/flask-conical";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import FoldHorizontal from "lucide-react-native/icons/fold-horizontal";
import UnfoldHorizontal from "lucide-react-native/icons/unfold-horizontal";
import House from "lucide-react-native/icons/house";
import Zap from "lucide-react-native/icons/zap";
import ListChecks from "lucide-react-native/icons/list-checks";
import Terminal from "lucide-react-native/icons/terminal";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useIsCompactFormFactor } from "@/constants/layout";
import { getIsElectron } from "@/constants/platform";
import { openProjectSettings } from "@/navigation/settings-navigation";
import type { SimulatorViewControls } from "@/features/mobile-viewer/client-preview";
import { PreviewToolbarRow, PreviewActionHint } from "./toolbar-layout";
import { useProjectTestsAction } from "./tests-button";
import { useAppDiagnosis } from "./diagnosis";
import { useScreenshotAction } from "./use-screenshot-action";
import { useStudioExpansion } from "./presentation";
import { ExpandedPreviewControls } from "./expanded-controls";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { deviceControlsFor } from "@/features/mobile-viewer/client-preview/screen-shape";
import { useSessionStore } from "@/stores/session-store";
import type { NativeObservationKind } from "./native-observation-sidebar";

/** Which observation panels exist for this run, and which one is open beside the preview. */
export interface NativeToolbarObservations {
  issues: { available: boolean; count: number };
  timeline: { available: boolean };
  console: { available: boolean };
  open: NativeObservationKind | null;
  toggle(kind: NativeObservationKind): void;
}

/** Same preview rail, with only operations the native app actually supports. */
export function NativePreviewToolbar({
  serverId,
  workspaceId,
  projectId,
  targetId,
  controls,
  picker,
  onStop,
  onRestart,
  busy,
  deviceLabel,
  observations,
  trailing,
}: {
  deviceLabel?: string;
  observations?: NativeToolbarObservations;
  /** A panel toggle that sits at the far end of the rail. */
  trailing?: ReactNode;
  serverId: string;
  workspaceId: string;
  projectId: string;
  targetId: string;
  controls: SimulatorViewControls;
  picker: ReactNode;
  onStop(): void;
  onRestart(): void;
  busy: boolean;
}) {
  const compact = useIsCompactFormFactor();
  const panelActive = useRetainedPanelActive();
  const help = "Ask agent to fix app";
  const {
    expanded,
    toggle,
    available,
    controlsOpen,
    closeControls,
    registerToolbarControls,
    showAgent,
  } = useStudioExpansion();
  useEffect(
    () => (available ? registerToolbarControls() : undefined),
    [available, registerToolbarControls],
  );
  const [toolsOpen, setToolsOpen] = useState(false);
  const openTools = useCallback(() => setToolsOpen(true), []);
  const closeTools = useCallback(() => {
    setToolsOpen(false);
    closeControls();
  }, [closeControls]);
  const client = useHostRuntimeClient(serverId);
  const {
    run: runProjectTests,
    busy: testsBusy,
    ready: testsReady,
  } = useProjectTestsAction({ serverId, workspaceId });
  const { askAgent, pending } = useAppDiagnosis({ serverId, workspaceId });
  const snapshot = useCallback(() => controls.snapshot(), [controls]);
  const {
    busy: capturing,
    capture,
    selectArea,
    cropSheet,
  } = useScreenshotAction({
    serverId,
    workspaceId,
    sourceId: JSON.stringify([projectId, targetId]),
    enabled: controls.connected,
    snapshot,
    failureMessage:
      "PREVIEW_SCREENSHOT_FAILED · Unable to attach the native app screenshot. Try again.",
  });
  const settings = useCallback(() => {
    closeTools();
    openProjectSettings(serverId, projectId);
  }, [closeTools, serverId, projectId]);
  const runTests = useCallback(() => {
    closeTools();
    void runProjectTests();
  }, [closeTools, runProjectTests]);
  const askFromTools = useCallback(() => {
    closeTools();
    askAgent();
  }, [closeTools, askAgent]);
  const returnToAgent = useCallback(() => {
    closeTools();
    showAgent();
  }, [closeTools, showAgent]);
  const size = compact ? ("md" as const) : ("sm" as const);
  const device = deviceControlsFor(deviceLabel);
  return (
    <>
      <PreviewToolbarRow style={styles.row} testID="native-preview-toolbar">
        <View style={styles.picker}>
          <PreviewActionHint label="Choose native preview target">
            <View>{picker}</View>
          </PreviewActionHint>
        </View>
        <NativeScreenButtons hidden={device.watch || device.car} controls={controls} size={size} />
        <NativeDeviceButtons serverId={serverId} device={device} controls={controls} size={size} />
        {observations ? <NativeObservationButtons observations={observations} size={size} /> : null}
        <PreviewActionHint label="Rebuild and restart app">
          <Button
            variant="ghost"
            size={size}
            leftIcon={RefreshCw}
            accessibilityLabel="Restart native app"
            onPress={onRestart}
            disabled={busy}
          />
        </PreviewActionHint>
        <PreviewActionHint label="Attach app screenshot">
          <Button
            variant="ghost"
            size={size}
            leftIcon={Camera}
            accessibilityLabel="Attach app screenshot"
            onPress={capture}
            onLongPress={selectArea}
            delayLongPress={500}
            loading={capturing}
            disabled={capturing || !controls.connected}
          />
        </PreviewActionHint>
        <PreviewActionHint label="Stop native app">
          <Button
            variant="ghost"
            size={size}
            leftIcon={Square}
            accessibilityLabel="Stop native app"
            onPress={onStop}
          >
            {compact ? null : "Stop app"}
          </Button>
        </PreviewActionHint>
        <PreviewActionHint label="Native preview options">
          <Button
            variant="ghost"
            size={size}
            leftIcon={MoreHorizontal}
            accessibilityLabel="Native preview options"
            onPress={openTools}
          />
        </PreviewActionHint>
        {available ? (
          <PreviewActionHint label={expanded ? "Restore preview" : "Expand preview"}>
            <Button
              variant="ghost"
              size={size}
              leftIcon={expanded ? Minimize : Maximize}
              accessibilityLabel={expanded ? "Restore preview" : "Expand preview"}
              onPress={toggle}
            />
          </PreviewActionHint>
        ) : null}
        {trailing}
      </PreviewToolbarRow>
      {cropSheet}
      <ExpandedPreviewControls
        visible={panelActive && (toolsOpen || (expanded && controlsOpen))}
        onClose={closeTools}
      >
        <View style={styles.tools}>
          {expanded ? (
            <PreviewActionHint label="Return to agent without stopping the app">
              <Button variant="ghost" onPress={returnToAgent}>
                Return to agent
              </Button>
            </PreviewActionHint>
          ) : null}
          <PreviewActionHint label="Run the project's declared test script">
            <Button
              variant="ghost"
              leftIcon={FlaskConical}
              loading={testsBusy}
              disabled={!testsReady || testsBusy}
              onPress={runTests}
            >
              Run project tests
            </Button>
          </PreviewActionHint>
          <PreviewActionHint label="Project settings">
            <Button variant="ghost" leftIcon={SlidersHorizontal} onPress={settings}>
              Project settings
            </Button>
          </PreviewActionHint>
          <PreviewActionHint label={help}>
            <Button
              variant="ghost"
              leftIcon={WandSparkles}
              onPress={askFromTools}
              disabled={pending || !client}
            >
              {help}
            </Button>
          </PreviewActionHint>
        </View>
      </ExpandedPreviewControls>
    </>
  );
}

function NativeObservationButtons({
  observations,
  size,
}: {
  observations: NativeToolbarObservations;
  size: "md" | "sm";
}) {
  const issues = useCallback(() => observations.toggle("issues"), [observations]);
  const timeline = useCallback(() => observations.toggle("timeline"), [observations]);
  const consoleOpen = useCallback(() => observations.toggle("console"), [observations]);
  const count = observations.issues.count;
  const { t } = useTranslation();
  const issuesLabel = count > 0 ? `${t("Build issues")} (${count})` : t("Build issues");
  const items = [
    {
      show: observations.issues.available,
      kind: "issues" as const,
      label: issuesLabel,
      icon: TriangleAlert,
      onPress: issues,
      text: count > 0 ? String(count) : null,
    },
    {
      show: observations.timeline.available,
      kind: "timeline" as const,
      label: t("Build timeline"),
      icon: ListChecks,
      onPress: timeline,
      text: null,
    },
    {
      show: observations.console.available,
      kind: "console" as const,
      label: t("App console"),
      icon: Terminal,
      onPress: consoleOpen,
      text: null,
    },
  ];
  return items
    .filter((item) => item.show)
    .map((item) => (
      <PreviewActionHint key={item.kind} label={item.label}>
        <Button
          variant={observations.open === item.kind ? "outline" : "ghost"}
          size={size}
          leftIcon={item.icon}
          accessibilityLabel={item.label}
          accessibilityState={{ expanded: observations.open === item.kind }}
          onPress={item.onPress}
        >
          {item.text}
        </Button>
      </PreviewActionHint>
    ));
}

function NativeScreenButtons({
  hidden,
  controls,
  size,
}: {
  hidden: boolean;
  controls: SimulatorViewControls;
  size: "md" | "sm";
}) {
  if (hidden) return null;
  const keyboardLabel = controls.keyboardOpen ? "Hide keyboard" : "Show keyboard";
  return (
    <>
      {/* The desktop types straight into the preview, so it needs no separate field. */}
      {getIsElectron() ? null : (
        <PreviewActionHint label={keyboardLabel}>
          <Button
            variant="ghost"
            size={size}
            leftIcon={Keyboard}
            accessibilityLabel={keyboardLabel}
            onPress={controls.toggleKeyboard}
            disabled={!controls.canControl}
          />
        </PreviewActionHint>
      )}
      <PreviewActionHint label="Rotate device between portrait and landscape">
        <Button
          variant="ghost"
          size={size}
          leftIcon={RotateCwSquare}
          accessibilityLabel="Change orientation"
          onPress={controls.rotate}
          disabled={!controls.canControl}
        />
      </PreviewActionHint>
    </>
  );
}

function NativeDeviceButtons({
  serverId,
  device,
  controls,
  size,
}: {
  serverId: string;
  device: ReturnType<typeof deviceControlsFor>;
  controls: SimulatorViewControls;
  size: "md" | "sm";
}) {
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.nativePreviewDeviceInput === true,
  );
  const foldSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.nativePreviewFold === true,
  );
  const { t } = useTranslation();
  const fold = useCallback(() => controls.press({ kind: "fold", value: "folded" }), [controls]);
  const unfold = useCallback(() => controls.press({ kind: "fold", value: "open" }), [controls]);
  const home = useCallback(() => controls.press({ kind: "button", value: "home" }), [controls]);
  const action = useCallback(() => controls.press({ kind: "button", value: "action" }), [controls]);
  const crownUp = useCallback(() => controls.press({ kind: "crown", delta: -0.25 }), [controls]);
  const crownDown = useCallback(() => controls.press({ kind: "crown", delta: 0.25 }), [controls]);
  if (!supported) return null;
  const canFold = device.fold && foldSupported;
  const buttons = [
    { show: canFold, label: t("Fold screen"), icon: FoldHorizontal, onPress: fold },
    { show: canFold, label: t("Unfold screen"), icon: UnfoldHorizontal, onPress: unfold },
    { show: device.home, label: "Press Home", icon: House, onPress: home },
    { show: device.action, label: "Press the Action button", icon: Zap, onPress: action },
    { show: device.watch, label: "Turn the Digital Crown up", icon: ChevronUp, onPress: crownUp },
    {
      show: device.watch,
      label: "Turn the Digital Crown down",
      icon: ChevronDown,
      onPress: crownDown,
    },
  ];
  return buttons
    .filter((button) => button.show)
    .map((button) => (
      <PreviewActionHint key={button.label} label={button.label}>
        <Button
          variant="ghost"
          size={size}
          leftIcon={button.icon}
          accessibilityLabel={button.label}
          onPress={button.onPress}
          disabled={!controls.canControl}
        />
      </PreviewActionHint>
    ));
}

const styles = StyleSheet.create((theme) => ({
  row: { flexWrap: "wrap", borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  picker: { flexGrow: 1, flexShrink: 1, flexBasis: 200, minWidth: 0, maxWidth: "100%" },
  tools: { gap: theme.spacing[2] },
}));
