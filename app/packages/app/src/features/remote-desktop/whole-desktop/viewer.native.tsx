import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { areInAppSubscriptionsEnabled } from "@/features/account-billing/subscriptions/availability/index";
import { HOST_LOCKED_CODE, useHostLocked } from "./use-host-locked";
import { LockScreenOverlay } from "./lock-screen-overlay";
import { NativeElevatedPrompt, useNativeLockScreen } from "./use-native-lock-screen";
import { VirtualDisplaySettingsSheet } from "./virtual-display-settings";
import type { ComponentType, Ref } from "react";
import {
  AppState,
  BackHandler,
  Keyboard,
  Platform,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Maximize from "lucide-react-native/icons/maximize";
import Minus from "lucide-react-native/icons/minus";
import MonitorX from "lucide-react-native/icons/monitor-x";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import Plus from "lucide-react-native/icons/plus";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import Scan from "lucide-react-native/icons/scan";
import X from "lucide-react-native/icons/x";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  WebView as NativeWebViewComponent,
  type WebViewMessageEvent,
  type WebViewProps,
} from "react-native-webview";
import { Button } from "@/components/ui/button";
import * as Clipboard from "expo-clipboard";
import { useDesktopClipboard } from "./clipboard";
import { useDesktopDiagnosticRecorder } from "./diagnostics";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { confirmDialog } from "@/utils/confirm-dialog";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { usePreviewActivity } from "@/features/preview-lifecycle/preview-idle";
import { useStableEvent } from "@/hooks/use-stable-event";
import { ViewSwitchGesture } from "@/mobile-panels";
import { hasPresentedSheetBackHandler } from "@/components/ui/isolated-bottom-sheet-modal";
import type { StreamSignal, StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import type { StreamDesktopScreen } from "@getpaseo/protocol/whole-desktop";
import {
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
  useHostRuntimeSnapshot,
} from "@/runtime/host-runtime";
import {
  createDesktopInputRoute,
  encodeNativePeerIce,
  encodeNativePeerInput,
  encodeNativePeerSignal,
  nativePeerPage,
  parseNativePeerMessage,
} from "@/features/remote-desktop/remote-app/native";
import {
  describeAudioMetrics,
  readStreamQuality,
  remoteAudioKbps,
  useRemoteViewingStatus,
  type RemoteAudioQuality,
  type StreamQualityMetrics,
} from "@/features/remote-desktop/remote-app";
import type { StreamVideoPreference } from "@getpaseo/protocol/remote-desktop";
import {
  automaticDesktopFrameRate,
  desktopQualityRequest,
  desktopFrameRateOptions,
  useDesktopViewerQualityPreferences,
  useDesktopViewerViewingPreferences,
  type DesktopQualityCalibration,
} from "./quality-preferences";
import {
  AgentDesktopWatchBar,
  useTakeControlFromAgent,
  type DesktopWatch,
} from "@/features/agent-session/agent-desktop-preview";
import { nativeStyles } from "./native-styles";
import { FullscreenExitEdges } from "./fullscreen-exit-edges";
import { AgentVoiceOverlay, useViewerAgentContext } from "@/features/remote-desktop/agent-voice";
import type { DesktopAgentReturnTarget } from "./agent-return-target";
import { createCommittedTextAction, type TextInputAdmission } from "./committed-text";
import { registerDesktopFocusView } from "@/features/agent-session/view-focus";
import { createNativeViewFocusBridge } from "./native-view-focus";
import type { DesktopSource } from "./source-chooser";
import type { Theme } from "@/styles/theme";
import { DesktopTrackpad } from "./trackpad";
import { remoteDesktopViewerResources } from "@/i18n/resources/remote-desktop-viewer";
import { useAppSettings } from "@/hooks/use-settings";
import { DesktopAppRow, useAppRowApps, useAppRowSwitch } from "./app-row";
import { OneSurfaceKeyboard } from "./one-surface/keyboard";
import { desktopBottomInset } from "./native-layout";
import type { TrackpadContact, TrackpadPhase } from "./trackpad-gesture";
import { createDesktopInputMapper } from "./input-preferences";
import { DesktopMouseOptions } from "./input-options";
import { CompactDesktopPerformance } from "./performance-overlay";
import {
  detectFreeDesktopOffNetworkDenial,
  detectRemoteViewingDenial,
  freeDesktopOffNetworkMessage,
  remoteViewingNoticeCopy,
  useRemoteViewingNotice,
} from "@/features/remote-desktop/remote-viewing-allowance";
import { DesktopQualityEffects } from "./quality-effects";
import { DesktopBitrateOptions, useDesktopBitrateControl } from "./live-bitrate";
import {
  DesktopKeyBar,
  DesktopKeyboardTools,
  type KeyboardToolSender,
  type KeyboardToolsAdmission,
  type KeyboardToolsLauncherState,
} from "./keyboard-tools";
import { useDesktopKeyBarChoice } from "./keyboard-tools/key-bar-preference";
import {
  TrackpadSensitivityControl,
  trackpadSensitivityScale,
  type TrackpadSensitivity,
} from "./trackpad-sensitivity";
import { i18n } from "@/i18n/i18next";

const ThemedMore = withUnistyles(MoreHorizontal);
const ThemedScan = withUnistyles(Scan);
const ThemedRefresh = withUnistyles(RefreshCw);
const ThemedStop = withUnistyles(MonitorX);
const optionIconColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const stopIconColor = (theme: Theme) => ({ color: theme.colors.destructive });
const stopButtonStyles = StyleSheet.create((theme) => ({
  button: {
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    gap: theme.spacing[1],
  },
}));

interface NativeWebViewHandle {
  injectJavaScript(script: string): void;
}
const WebView = NativeWebViewComponent as unknown as ComponentType<
  WebViewProps & { ref?: Ref<NativeWebViewHandle> }
>;
const MAX_PENDING_SIGNALS = 64;
const MAX_PENDING_CANDIDATES = 32;
const NATIVE_PEER_ORIGINS = ["*"];
const nativeClipboardAdapter = {
  readText: () => Clipboard.getStringAsync(),
  writeText: async (text: string) => {
    await Clipboard.setStringAsync(text);
  },
};
const textFeedbackMessages = () => ({
  queued: i18n.t("remoteDesktopSession.phone.textQueued"),
  invalid: i18n.t("remoteDesktopSession.phone.textInvalid"),
  unavailable: i18n.t("remoteDesktopSession.phone.textUnconfirmed"),
});
const playbackFeedbackMessages = () => ({
  fresh: "",
  recovering: i18n.t("remoteDesktopSession.phone.videoRecovering"),
  exhausted: i18n.t("remoteDesktopSession.phone.videoExhausted"),
  stalled: i18n.t("remoteDesktopSession.phone.videoStalled"),
});

function DesktopScreenOption({
  screen,
  selected,
  onChoose,
}: {
  screen: StreamDesktopScreen;
  selected: boolean;
  onChoose(id: string): void;
}) {
  const choose = useCallback(() => onChoose(screen.id), [onChoose, screen.id]);
  return (
    <Button size="sm" variant={selected ? "default" : "outline"} onPress={choose}>
      {screen.label}
    </Button>
  );
}

function DesktopFrameRateOption({
  option,
  selected,
  onChoose,
  automaticFrameRate,
}: {
  automaticFrameRate: number;
  option: number | null;
  selected: boolean;
  onChoose(value: number | null): void;
}) {
  const choose = useCallback(() => onChoose(option), [onChoose, option]);
  return (
    <DropdownMenuItem selected={selected} onSelect={selected ? undefined : choose}>
      {option === null ? `Auto · up to ${automaticFrameRate} fps` : `Up to ${option} fps`}
    </DropdownMenuItem>
  );
}

function DesktopVideoPreferenceOption({
  option,
  selected,
  onChoose,
}: {
  option: StreamVideoPreference;
  selected: boolean;
  onChoose(value: StreamVideoPreference): void;
}) {
  const choose = useCallback(() => onChoose(option), [onChoose, option]);
  return (
    <DropdownMenuItem selected={selected} onSelect={selected ? undefined : choose}>
      {option === "detail" ? "Text clarity" : "Smoother motion"}
    </DropdownMenuItem>
  );
}

function DesktopScrollButton({
  label,
  icon,
  steps,
  onScroll,
}: {
  label: string;
  icon: typeof ArrowUp;
  steps: number;
  onScroll(steps: number): void;
}) {
  const press = useCallback(() => onScroll(steps), [onScroll, steps]);
  return (
    <Button
      size="sm"
      variant="outline"
      onPress={press}
      leftIcon={icon}
      accessibilityLabel={label}
    />
  );
}

function NativePointerMenu({
  pointerMode,
  pointerAllowed,
  chooseDirect,
  chooseTrackpad,
}: {
  pointerMode: "direct" | "trackpad";
  pointerAllowed: boolean;
  chooseDirect(): void;
  chooseTrackpad(): void;
}) {
  return (
    <>
      <DropdownMenuLabel>Pointer mode</DropdownMenuLabel>
      <DropdownMenuItem
        disabled={!pointerAllowed}
        selected={pointerMode === "direct"}
        onSelect={pointerMode === "direct" ? undefined : chooseDirect}
      >
        Direct touch
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled={!pointerAllowed}
        selected={pointerMode === "trackpad"}
        onSelect={pointerMode === "trackpad" ? undefined : chooseTrackpad}
      >
        Use touchscreen as a virtual trackpad
      </DropdownMenuItem>
      {pointerMode === "trackpad" && (
        <DropdownMenuLabel>
          Use the trackpad below the desktop to move, click or scroll. Pinch the desktop to zoom.
        </DropdownMenuLabel>
      )}
    </>
  );
}
function nativeReportStatus(
  error: string,
  reconnecting: boolean,
  live: boolean,
  connected: boolean,
  currentOwner: boolean,
): "ended" | "reconnecting" | "live" | "connecting" {
  if (!connected) return "ended";
  if (!currentOwner) return "connecting";
  if (error) return "ended";
  if (reconnecting) return "reconnecting";
  return live ? "live" : "connecting";
}

/** iPhone and Android use the paired host's desktop RPCs and native WebRTC page. */
/* oxlint-disable complexity -- Each conditional corresponds to a visible session or permission state. */
const AUDIO_QUALITY_CHOICES: readonly RemoteAudioQuality[] = [
  "default",
  "stereo",
  "high",
  "highest",
];

export function DesktopViewer({
  serverId,
  title,
  onBack,
  backLabel = "Back",
  switchScopeKey,
  onStop,
  onSessionOpen,
  onSessionEnded,
  source,
  active = true,
  embedded = false,
  hostPlatform,
  watch,
  returnTarget,
}: {
  serverId: string;
  title: string;
  onBack?: () => void;
  backLabel?: string;
  switchScopeKey?: string;
  onStop(): void;
  onSessionOpen?: (sessionId: string) => void;
  onSessionEnded?: (code: string) => void;
  source?: DesktopSource | null;
  active?: boolean;
  embedded?: boolean;
  /** The computer's operating system, when known: a Mac pastes with Command. */
  hostPlatform?: string | null;
  watch?: DesktopWatch;
  /** The chat tab this viewer was opened from, when there is one. */
  returnTarget?: DesktopAgentReturnTarget | null;
}) {
  const voiceContextAgent = useViewerAgentContext(serverId, watch?.agentId, returnTarget);
  const client = useHostRuntimeClient(serverId);
  const previewActivity = useStableEvent(usePreviewActivity());
  const connected = useHostRuntimeIsConnected(serverId);
  const relayConnection = useHostRuntimeSnapshot(serverId)?.activeConnection?.type === "relay";
  const {
    preference: viewingPreference,
    setFit,
    setZoom,
    setPointerMode,
    setTrackpadSensitivity,
    setShowStats,
    setShowCompactStats,
    setShowKeyboardTools,
    setAudioMuted,
    setAudioQuality,
    setSwapMouseButtons,
    setReverseScrolling,
  } = useDesktopViewerViewingPreferences(serverId);
  const {
    fit,
    zoom,
    pointerMode,
    showStats,
    showCompactStats,
    showKeyboardTools,
    audioMuted,
    audioQuality,
  } = viewingPreference;
  const { t } = useTranslation();
  const inputPreferenceRef = useRef(viewingPreference);
  inputPreferenceRef.current = viewingPreference;
  const { settings: deviceSettings } = useAppSettings();
  // On by default on this touch device; "Show keyboard tools" turns the bar off and on.
  const keyBar = useDesktopKeyBarChoice({
    hostId: serverId,
    compact: false,
    optIn: showKeyboardTools,
  });
  const [consented, setConsented] = useState(false);
  const [fullscreenHost, setFullscreenHost] = useState<string | null>(null);
  // New viewers take control; a host that only allows viewing drops this to View only.
  // Opened from a chat to watch an agent, it starts view only.
  const [control, setControl] = useState(!watch);
  const { takeControl, failed: takeControlFailed } = useTakeControlFromAgent(
    serverId,
    watch?.agentId,
  );
  const [controlAllowed, setControlAllowed] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const insets = useSafeAreaInsets();
  const safeTop = useMemo(
    () => (embedded ? undefined : { paddingTop: insets.top }),
    [embedded, insets.top],
  );
  const fitIcon = useMemo(() => <ThemedScan size={18} uniProps={optionIconColor} />, []);
  const reconnectIcon = useMemo(() => <ThemedRefresh size={18} uniProps={optionIconColor} />, []);
  const stopIcon = useMemo(() => <ThemedStop size={18} uniProps={stopIconColor} />, []);
  const [error, setError] = useState("");
  const [live, setLive] = useState(false);
  const [inputProtected, setInputProtected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [textInput, setTextInput] = useState(false);
  const [nativeClipboard, setNativeClipboard] = useState(false);
  const [liveBitrateSupported, setLiveBitrateSupported] = useState(false);
  // The one-surface keyboard points through the trackpad's own contacts, so while it is on the page
  // is in trackpad mode. The saved choice is not touched; with the switch off nothing changes.
  const oneSurface = deviceSettings.remoteDesktopOneSurfaceKeyboard && control;
  const pageMode = oneSurface ? "trackpad" : pointerMode;
  const pointerModeRef = useRef(pageMode);
  pointerModeRef.current = pageMode;
  const pointerRevision = useRef(0);
  const [draggingOwner, setDraggingOwner] = useState<object | null>(null);
  const [reportFeedback, setReportFeedback] = useState<{ owner: object; message: string } | null>(
    null,
  );
  const [reportPending, setReportPending] = useState<object | null>(null);
  const reportOperation = useRef<{ owner: object } | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [textPending, setTextPending] = useState(false);
  const [textFeedback, setTextFeedback] = useState("");
  const [editorRevision, setEditorRevision] = useState(0);
  const editor = useRef<{ revision: number; awaitingFinal: boolean; finalText: string | null }>({
    revision: 0,
    awaitingFinal: false,
    finalText: "",
  });
  const textAction = useRef(createCommittedTextAction());
  const textAdmission = useRef<TextInputAdmission>({
    hostId: serverId,
    sessionId: null,
    ready: false,
    control: false,
    textInput: false,
  });
  const [screens, setScreens] = useState<StreamDesktopScreen[]>([]);
  const [displaySettingsOpen, setDisplaySettingsOpen] = useState(false);
  const openDisplaySettings = useCallback(() => setDisplaySettingsOpen(true), []);
  const closeDisplaySettings = useCallback(() => setDisplaySettingsOpen(false), []);
  const [supportsFrameRate, setSupportsFrameRate] = useState(false);
  const [maxBitrateKbps, setMaxBitrateKbps] = useState<number | null>(null);
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const fullscreenActive =
    fullscreenHost === serverId && active && foreground && connected && consented && !error;
  const bottomInset = desktopBottomInset({
    embedded,
    fullscreen: fullscreenActive,
    inset: insets.bottom,
  });
  const safeBottom = useMemo(() => ({ paddingBottom: bottomInset }), [bottomInset]);
  const fullscreenAvailable = useRef(fullscreenActive);
  fullscreenAvailable.current = fullscreenActive;
  const exitFullscreen = useCallback(() => {
    previewActivity();
    setFullscreenHost(null);
  }, [previewActivity]);
  const enterFullscreen = useCallback(() => {
    if (active && foreground && connected && consented && !error) {
      previewActivity();
      draftInputRef.current?.blur();
      setFullscreenHost(serverId);
    }
  }, [active, foreground, connected, consented, error, previewActivity, serverId]);
  useEffect(() => {
    if (Platform.OS !== "android" || !fullscreenActive) return;
    let disposed = false;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (
        disposed ||
        !fullscreenAvailable.current ||
        AppState.currentState !== "active" ||
        hasPresentedSheetBackHandler()
      )
        return false;
      exitFullscreen();
      return true;
    });
    return () => {
      disposed = true;
      subscription.remove();
    };
  }, [fullscreenActive, exitFullscreen]);
  const reportVisibility = useRef({ active, foreground, connected });
  reportVisibility.current = { active, foreground, connected };
  const {
    preference: qualityPreference,
    requestPreference: requestedQuality,
    ready: qualityReady,
    update: updateQuality,
    saveLiveBitrate,
    getCapturePreference,
    beginCalibration,
  } = useDesktopViewerQualityPreferences(serverId);
  const { frameRate, videoPreference } = qualityPreference;
  const [supportsMotion, setSupportsMotion] = useState(false);
  const setFrameRate = useCallback(
    (value: number | null) => {
      if (active && foreground && qualityReady) updateQuality({ frameRate: value });
    },
    [updateQuality, active, foreground, qualityReady],
  );
  const setVideoPreference = useCallback(
    (value: StreamVideoPreference) => {
      if (active && foreground && qualityReady) updateQuality({ videoPreference: value });
    },
    [updateQuality, active, foreground, qualityReady],
  );
  const [screenId, setScreenId] = useState<string | undefined>();
  const selectedScreenId = screenId ?? source?.id;
  const selectedDisplay =
    screens.find((screen) => screen.id === selectedScreenId) ??
    (selectedScreenId === undefined ? screens[0] : undefined);
  const openReplacement = useCallback((next: DesktopSource) => setScreenId(next.id), []);
  const pageOwner = useMemo(
    () => ({
      attempt,
      requestedQuality,
      qualityReady,
      client,
      connected,
      consented,
      control,
      selectedScreenId,
      serverId,
      onSessionOpen,
      onSessionEnded,
      relayConnection,
    }),
    [
      attempt,
      requestedQuality,
      qualityReady,
      client,
      connected,
      consented,
      control,
      selectedScreenId,
      serverId,
      onSessionOpen,
      onSessionEnded,
      relayConnection,
    ],
  );
  const pageGeneration = useRef({ owner: pageOwner, number: 0 });
  const diagnostics = useDesktopDiagnosticRecorder(pageOwner);
  if (pageGeneration.current.owner !== pageOwner)
    pageGeneration.current = { owner: pageOwner, number: pageGeneration.current.number + 1 };
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const [draft, setDraft] = useState("");
  const draftInputRef = useRef<EditingTextInputHandle>(null);
  // The key bar's keyboard key raises and lowers the system keyboard through the draft field.
  const [systemKeyboardVisible, setSystemKeyboardVisible] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => setSystemKeyboardVisible(true));
    const hidden = Keyboard.addListener("keyboardDidHide", () => setSystemKeyboardVisible(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  const toggleSystemKeyboard = useCallback(() => {
    const input = draftInputRef.current;
    if (!input) return;
    if (systemKeyboardVisible || input.isFocused()) input.blur();
    else input.focus();
  }, [systemKeyboardVisible]);
  const cancelText = useCallback(() => {
    textAction.current.cancel();
    setTextPending(false);
    if (editor.current.awaitingFinal) {
      const revision = editor.current.revision + 1;
      editor.current = { revision, awaitingFinal: false, finalText: null };
      setEditorRevision(revision);
    }
  }, []);
  const webViewRef = useRef<NativeWebViewHandle>(null);
  const pageLoaded = useRef(false);
  const flushPage = useRef<() => void>(() => {});
  const pageMessage = useRef<((event: WebViewMessageEvent) => void) | null>(null);
  const failPage = useRef<() => void>(() => {});
  const sessionId = useRef<string | null>(null);
  const sessionOwner = useRef<object | null>(null);
  const pageSource = useMemo(
    () => ({ html: nativePeerPage({ control, fit: "contain", zoom: true, audio: true }) }),
    [control],
  );
  const mediaStyle = useMemo(() => [nativeStyles.media, stage], [stage]);
  const [hasRemoteAudio, setHasRemoteAudio] = useState(false);
  const [metrics, setMetrics] = useState<StreamQualityMetrics | null>(null);
  const [playbackStatus, setPlaybackStatus] = useState<
    "fresh" | "stalled" | "recovering" | "exhausted"
  >("fresh");
  const currentMediaActive = active && foreground && connected;
  const mediaActiveRef = useRef(currentMediaActive);
  mediaActiveRef.current = currentMediaActive;
  textAdmission.current = {
    hostId: serverId,
    sessionId: sessionId.current,
    ready: live && !reconnecting && active && foreground && connected && !error,
    control,
    textInput,
  };
  // The page holds the direct channel; this view admits each event before handing it over.
  const directSession = useRef<{ id: string; open: boolean } | null>(null);
  // Read per input event by elevated input: one display is the whole virtual screen.
  const screensRef = useRef(screens);
  screensRef.current = screens;
  const lock = useNativeLockScreen({
    client,
    serverId,
    enabled: control && hostPlatform === "windows" && active && foreground && connected,
    live,
    screensRef,
    inject: (id, script) => {
      const direct = directSession.current;
      if (direct?.id !== id || !direct.open || !webViewRef.current) return false;
      webViewRef.current.injectJavaScript(script);
      return true;
    },
  });
  const { lockMode, lockModeRef, open: openLock, close: closeLock, receive: receiveLock } = lock;
  // The clipboard must not carry a password while the computer is locked.
  const clipboardAllowed =
    !lockMode &&
    sessionOwner.current === pageOwner &&
    nativeClipboard &&
    live &&
    !reconnecting &&
    active &&
    foreground &&
    connected;
  const focusBridge = useRef<ReturnType<typeof createNativeViewFocusBridge> | null>(null);
  const focusAdmission = useRef(false);
  focusAdmission.current =
    live &&
    !reconnecting &&
    active &&
    foreground &&
    connected &&
    !error &&
    sessionOwner.current === pageOwner;
  useEffect(() => {
    const bridge = createNativeViewFocusBridge((script) =>
      webViewRef.current?.injectJavaScript(script),
    );
    focusBridge.current = bridge;
    const unregister = registerDesktopFocusView({
      serverId,
      title,
      available: () =>
        focusAdmission.current &&
        Boolean(client?.isConnected && sessionId.current) &&
        pageGeneration.current.owner === pageOwner,
      focus: (args) => bridge.focus(args.region ?? { x: 0, y: 0, width: 1, height: 1 }),
    });
    return () => {
      unregister();
      bridge.dispose();
      if (focusBridge.current === bridge) focusBridge.current = null;
    };
  }, [serverId, title, client, pageOwner]);
  const clipboard = useDesktopClipboard(
    client && sessionId.current
      ? {
          client,
          sessionId: sessionId.current,
          scope: pageOwner,
          allowed: clipboardAllowed,
          control,
        }
      : null,
    nativeClipboardAdapter,
  );
  const pointerAllowed =
    sessionOwner.current === pageOwner && textAdmission.current.ready && control;
  const reconnectBitrate = useCallback(
    (value: number | null) => updateQuality({ bitrateKbps: value }),
    [updateQuality],
  );
  const bitrateControl = useDesktopBitrateControl({
    scope: pageOwner,
    client,
    sessionId: sessionOwner.current === pageOwner ? sessionId.current : null,
    supported: sessionOwner.current === pageOwner && liveBitrateSupported,
    allowed: active && foreground && connected && consented && !error,
    ready: sessionOwner.current === pageOwner && textAdmission.current.ready,
    onReconnect: reconnectBitrate,
    onApplied: saveLiveBitrate,
  });
  const keyboardSessionId = sessionOwner.current === pageOwner ? sessionId.current : null;
  const keyboardGeneration = keyboardSessionId
    ? `${serverId}:${pageGeneration.current.number}:${keyboardSessionId}`
    : null;
  const keyboardAdmission = useMemo<KeyboardToolsAdmission>(
    () => ({
      generation: keyboardGeneration,
      connected,
      controlAllowed: control && controlAllowed,
      ready: (keyBar.enabled || oneSurface) && pointerAllowed && !fullscreenActive && !lockMode,
    }),
    [
      keyboardGeneration,
      connected,
      control,
      controlAllowed,
      keyBar.enabled,
      oneSurface,
      pointerAllowed,
      fullscreenActive,
      lockMode,
    ],
  );
  const keyboardAdmissionRef = useRef(keyboardAdmission);
  keyboardAdmissionRef.current = keyboardAdmission;
  const getKeyboardAdmission = useCallback((): KeyboardToolsAdmission => {
    const current = keyboardAdmissionRef.current;
    const text = textAdmission.current;
    const currentGeneration =
      sessionId.current && sessionOwner.current === pageGeneration.current.owner
        ? `${text.hostId}:${pageGeneration.current.number}:${sessionId.current}`
        : null;
    return {
      ...current,
      generation: currentGeneration,
      connected: reportVisibility.current.connected,
      controlAllowed: current.controlAllowed && text.control,
      ready: current.ready && text.ready && currentGeneration === current.generation,
    };
  }, []);
  const inputRoute = useRef<{ id: string; send: (event: StreamInputEvent) => void } | null>(null);
  const sendInput = useCallback(
    (id: string, event: StreamInputEvent) => {
      if (!client) throw new Error("STREAM_UNAVAILABLE");
      // Locked: anything typed may be a password, so only releases still pass.
      if (lockModeRef.current && !("down" in event && event.down === false)) return;
      if (inputRoute.current?.id !== id)
        inputRoute.current = {
          id,
          send: createDesktopInputRoute({
            direct: (next) => {
              const direct = directSession.current;
              const page = webViewRef.current;
              if (direct?.id !== id || !direct.open || !page) return false;
              page.injectJavaScript(encodeNativePeerInput(next));
              return true;
            },
            relay: (next) => client.sendDesktopNativeInput(id, next),
          }),
        };
      inputRoute.current.send(event);
    },
    [client, lockModeRef],
  );
  const sendKeyboardKey = useMemo<KeyboardToolSender>(
    () => (event, generation) => {
      if (!client || !keyboardSessionId || generation !== keyboardGeneration) return false;
      sendInput(keyboardSessionId, event);
    },
    [client, keyboardSessionId, keyboardGeneration, sendInput],
  );
  const renderKeyBar = useCallback(
    ({ open, expanded }: KeyboardToolsLauncherState) => (
      <DesktopKeyBar
        admission={keyboardAdmission}
        getAdmission={getKeyboardAdmission}
        sendKey={sendKeyboardKey}
        expanded={expanded}
        onOpenTools={open}
        onToggleKeyboard={toggleSystemKeyboard}
        keyboardVisible={systemKeyboardVisible}
        hostPlatform={hostPlatform}
      />
    ),
    [
      hostPlatform,
      keyboardAdmission,
      getKeyboardAdmission,
      sendKeyboardKey,
      toggleSystemKeyboard,
      systemKeyboardVisible,
    ],
  );
  const appRow = useAppRowApps(serverId, connected && control && live);
  const appRowSwitch = useAppRowSwitch(serverId);
  const dragging = draggingOwner === pageOwner && pointerAllowed;
  const injectPointer = useCallback(
    (script: string) => {
      if (
        pageGeneration.current.owner !== pageOwner ||
        sessionOwner.current !== pageOwner ||
        !pageLoaded.current ||
        !sessionId.current ||
        !textAdmission.current.ready ||
        !textAdmission.current.control
      )
        return false;
      webViewRef.current?.injectJavaScript(`${script}; true;`);
      return Boolean(webViewRef.current);
    },
    [pageOwner],
  );
  const selectPointerMode = useCallback(
    (mode: "direct" | "trackpad") => {
      if (
        !injectPointer(
          `window.ambleSetDesktopPointerMode(${JSON.stringify(mode)}, ${++pointerRevision.current})`,
        )
      )
        return;
      setDraggingOwner(null);
      setPointerMode(mode);
    },
    [injectPointer, setPointerMode],
  );
  const chooseDirect = useCallback(() => selectPointerMode("direct"), [selectPointerMode]);
  const chooseTrackpad = useCallback(() => selectPointerMode("trackpad"), [selectPointerMode]);
  const chooseTrackpadSensitivity = useCallback(
    (value: TrackpadSensitivity) => {
      if (
        !injectPointer(
          `window.ambleSetDesktopTrackpadSensitivity(${trackpadSensitivityScale(value)})`,
        )
      )
        return;
      inputPreferenceRef.current = { ...inputPreferenceRef.current, trackpadSensitivity: value };
      setTrackpadSensitivity(value);
    },
    [injectPointer, setTrackpadSensitivity],
  );
  const trackpadContact = useCallback(
    (phase: TrackpadPhase, contact: TrackpadContact, width: number, height: number) => {
      injectPointer(
        `window.ambleDesktopTrackpadContact(${JSON.stringify(phase)}, ${JSON.stringify(contact)}, ${JSON.stringify(width)}, ${JSON.stringify(height)})`,
      );
      if (phase === "end" || phase === "cancel") setDraggingOwner(null);
    },
    [injectPointer],
  );
  const accelerate = deviceSettings.remoteDesktopPointerAcceleration;
  const renderOneSurface = useCallback(
    (launcher: KeyboardToolsLauncherState) => (
      <OneSurfaceKeyboard
        key={keyboardAdmission.generation ?? "none"}
        admission={keyboardAdmission}
        getAdmission={getKeyboardAdmission}
        sendKey={sendKeyboardKey}
        enabled={pointerAllowed}
        accelerate={accelerate}
        launcher={launcher}
        onContact={trackpadContact}
      />
    ),
    [
      keyboardAdmission,
      getKeyboardAdmission,
      sendKeyboardKey,
      pointerAllowed,
      accelerate,
      trackpadContact,
    ],
  );
  const trackpadClick = useCallback(() => {
    injectPointer("window.ambleDesktopTrackpadClick()");
    setDraggingOwner(null);
  }, [injectPointer]);
  const trackpadScroll = useCallback(
    (dx: number, dy: number) => {
      injectPointer(
        `window.ambleDesktopTrackpadScroll(${JSON.stringify(dx)}, ${JSON.stringify(dy)})`,
      );
    },
    [injectPointer],
  );
  const rightClick = useCallback(() => {
    if (pointerModeRef.current === "trackpad")
      injectPointer("window.ambleDesktopTrackpadRightClick()");
    setDraggingOwner(null);
  }, [injectPointer]);
  const toggleDragging = useCallback(() => {
    if (pointerModeRef.current !== "trackpad") return;
    if (injectPointer(`window.ambleSetDesktopTrackpadDragging(${!dragging})`))
      setDraggingOwner(dragging ? null : pageOwner);
  }, [injectPointer, dragging, pageOwner]);
  useEffect(() => {
    if (!pointerAllowed) {
      setDraggingOwner(null);
      return;
    }
    injectPointer(
      `window.ambleSetDesktopPointerMode(${JSON.stringify(pointerModeRef.current)}, ${++pointerRevision.current})`,
    );
    injectPointer(
      `window.ambleSetDesktopTrackpadSensitivity(${trackpadSensitivityScale(inputPreferenceRef.current.trackpadSensitivity)})`,
    );
  }, [pointerAllowed, injectPointer, oneSurface]);
  const copyReport = useCallback(async () => {
    if (
      !mounted.current ||
      !reportVisibility.current.active ||
      !reportVisibility.current.foreground ||
      pageGeneration.current.owner !== pageOwner ||
      reportOperation.current?.owner === pageOwner
    )
      return;
    const operation = { owner: pageOwner };
    reportOperation.current = operation;
    setReportPending(pageOwner);
    const report = diagnostics.report({
      quality:
        sessionOwner.current === pageOwner && metrics
          ? { availability: "measured", metrics }
          : null,
      status: nativeReportStatus(
        error,
        reconnecting,
        live,
        reportVisibility.current.connected,
        sessionOwner.current === pageOwner,
      ),
      protocol: "native",
    });
    try {
      await Clipboard.setStringAsync(report);
      if (
        mounted.current &&
        reportVisibility.current.active &&
        reportVisibility.current.foreground &&
        pageGeneration.current.owner === pageOwner
      )
        setReportFeedback({
          owner: pageOwner,
          message: i18n.t("remoteDesktopSession.phone.reportCopied"),
        });
    } catch {
      if (
        mounted.current &&
        reportVisibility.current.active &&
        reportVisibility.current.foreground &&
        pageGeneration.current.owner === pageOwner
      )
        setReportFeedback({
          owner: pageOwner,
          message: i18n.t("remoteDesktopSession.phone.reportDenied"),
        });
    } finally {
      if (reportOperation.current === operation) {
        reportOperation.current = null;
        if (mounted.current && pageGeneration.current.owner === pageOwner) setReportPending(null);
      }
    }
  }, [pageOwner, diagnostics, metrics, error, reconnecting, live]);
  useEffect(() => {
    if (pageLoaded.current)
      webViewRef.current?.injectJavaScript(
        `if (window.ambleSetDesktopInputActive) window.ambleSetDesktopInputActive(${JSON.stringify(live && !reconnecting && active && foreground)}); true;`,
      );
    if (!active || !foreground || reconnecting) {
      cancelText();
    }
  }, [active, foreground, live, reconnecting, cancelText]);
  const audioActive = active && foreground && !audioMuted;
  const audioActiveRef = useRef(audioActive);
  audioActiveRef.current = audioActive;
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) =>
      setForeground(state === "active"),
    );
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (pageLoaded.current)
      webViewRef.current?.injectJavaScript(
        `window.ambleSetDesktopAudioActive(${JSON.stringify(audioActive)}); true;`,
      );
  }, [audioActive]);
  useEffect(() => {
    if (pageLoaded.current)
      webViewRef.current?.injectJavaScript(
        `window.ambleSetDesktopMediaActive(${JSON.stringify(currentMediaActive)}); true;`,
      );
    if (!currentMediaActive) setMetrics(null);
  }, [currentMediaActive]);
  useEffect(() => {
    if (pageLoaded.current)
      webViewRef.current?.injectJavaScript(
        `document.getElementById('amble-video').style.objectFit = '${fit}'; true;`,
      );
  }, [fit]);

  useEffect(() => {
    if (!live) return;
    const key = `whole-desktop:${serverId}`;
    useRemoteViewingStatus
      .getState()
      .start({ serverId: key, label: `${title} desktop`, role: "viewer" });
    return () => useRemoteViewingStatus.getState().stop(key);
  }, [live, serverId, title]);

  useEffect(() => {
    pageLoaded.current = false;
    flushPage.current = () => {};
    pageMessage.current = null;
    sessionId.current = null;
    setLive(false);
    setReconnecting(false);
    setTextInput(false);
    setNativeClipboard(false);
    setLiveBitrateSupported(false);
    cancelText();
    setHasRemoteAudio(false);
    if (!consented || !qualityReady || !client || !connected) return;
    let disposed = false;
    let currentId: string | null = null;
    let stopped = false;
    let offerSeen = false;
    let answered = false;
    let ready = false;
    let peerConnected = true;
    let calibration: DesktopQualityCalibration | null = null;
    let previousStats: Parameters<typeof readStreamQuality>[2] = null;
    setMetrics(null);
    setPlaybackStatus("fresh");
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    const clearReconnect = () => {
      if (reconnectTimer !== undefined) clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
    };
    let iceServers: Parameters<typeof encodeNativePeerIce>[0] = [];
    let offSignal = () => {};
    let offEnd = () => {};
    const queuedSignals: StreamSignal[] = [];
    const hostCandidates: StreamSignal[] = [];
    const viewerCandidates: StreamSignal[] = [];
    const heldPageKeys = new Set<string>();
    const heldPageButtons = new Set<string>();
    const mapInput = createDesktopInputMapper(() => inputPreferenceRef.current);
    const stopSession = () => {
      calibration?.dispose();
      clearReconnect();
      cancelText();
      textAdmission.current.ready = false;
      if (!currentId || stopped) return;
      stopped = true;
      void client.stopDesktopSession(currentId).catch(() => undefined);
    };
    const fail = (message: string) => {
      if (disposed || stopped) return;
      diagnostics.record("viewer-failed");
      stopSession();
      sessionId.current = null;
      sessionOwner.current = null;
      setLive(false);
      setReconnecting(false);
      setTextPending(false);
      setError(message);
    };
    failPage.current = () => fail(i18n.t("remoteDesktopSession.phone.videoLoadFailed"));
    const inject = (signal: StreamSignal) => {
      if (pageLoaded.current && webViewRef.current)
        webViewRef.current.injectJavaScript(encodeNativePeerSignal(signal));
      else if (queuedSignals.length < MAX_PENDING_SIGNALS) queuedSignals.push(signal);
      else fail(i18n.t("remoteDesktopSession.phone.tooManySignals"));
    };
    flushPage.current = () => {
      webViewRef.current?.injectJavaScript(encodeNativePeerIce(iceServers));
      for (const signal of queuedSignals.splice(0)) inject(signal);
    };
    const handleAnswer = (signal: StreamSignal) => {
      if (!currentId || !offerSeen || answered) return;
      client.sendDesktopSignal(currentId, signal);
      answered = true;
      for (const candidate of viewerCandidates.splice(0))
        client.sendDesktopSignal(currentId, candidate);
      for (const candidate of hostCandidates.splice(0)) inject(candidate);
    };
    const handleCandidate = (signal: StreamSignal) => {
      if (!currentId) return;
      if (answered) client.sendDesktopSignal(currentId, signal);
      else if (viewerCandidates.length < MAX_PENDING_CANDIDATES) viewerCandidates.push(signal);
      else fail(i18n.t("remoteDesktopSession.phone.tooManyCandidates"));
    };
    const handleInput = (inputEvent: StreamInputEvent) => {
      if (!currentId || !control || !ready || inputEvent.kind === "text") return;
      if (inputEvent.kind === "pointer" && inputEvent.space !== "normalized") return;
      const key = inputEvent.kind === "key" ? (inputEvent.code ?? inputEvent.key) : null;
      const button = inputEvent.kind === "pointer" ? (inputEvent.button ?? "left") : null;
      const release =
        (inputEvent.kind === "key" &&
          inputEvent.down === false &&
          key !== null &&
          heldPageKeys.has(key)) ||
        (inputEvent.kind === "pointer" &&
          inputEvent.down === false &&
          button !== null &&
          heldPageButtons.has(button));
      if (!release && (!peerConnected || !textAdmission.current.ready)) return;
      previewActivity();
      sendInput(currentId, mapInput(inputEvent));
      if (inputEvent.kind === "key" && key !== null) {
        if (inputEvent.down === false) heldPageKeys.delete(key);
        else heldPageKeys.add(key);
      }
      if (inputEvent.kind === "pointer" && button !== null && inputEvent.down !== undefined) {
        if (inputEvent.down) heldPageButtons.add(button);
        else heldPageButtons.delete(button);
      }
    };
    pageMessage.current = (event) => {
      const message = parseNativePeerMessage(event.nativeEvent.data);
      if (!message || disposed || stopped || !currentId) return;
      try {
        switch (message.type) {
          case "answer":
            if (message.signal.kind === "answer") handleAnswer(message.signal);
            break;
          case "candidate":
            if (message.signal.kind === "candidate") handleCandidate(message.signal);
            break;
          case "input":
            handleInput(message.event);
            break;
          case "input-channel":
            if (directSession.current?.id === currentId) directSession.current.open = message.open;
            break;
          case "input-protected":
            if (directSession.current?.id === currentId) setInputProtected(message.protected);
            break;
          case "elevated":
            if (directSession.current?.id === currentId) receiveLock(message.data);
            break;
          case "input-unsent":
            // The channel closed under an admitted event: relay it, and stop using the channel.
            if (directSession.current?.id !== currentId) break;
            directSession.current.open = false;
            client.sendDesktopNativeInput(currentId, message.event);
            break;
          case "ready":
            diagnostics.record("decoded-frame");
            ready = true;
            setLive(true);
            calibration?.start();
            break;
          case "audio":
            setHasRemoteAudio(message.available);
            break;
          case "zoom":
            previewActivity();
            setZoom(message.scale);
            break;
          case "view-focus":
            focusBridge.current?.receive(message.requestId, message.scale);
            break;
          case "stats": {
            if (!mediaActiveRef.current || !peerConnected) break;
            const sample = readStreamQuality(message.report, Date.now(), previousStats);
            previousStats = sample?.counters ?? null;
            setMetrics(sample?.metrics ?? null);
            calibration?.start();
            calibration?.observe(sample?.metrics ?? null);
            break;
          }
          case "playback":
            if (message.status === "recovering") diagnostics.record("playback-recovering");
            else if (message.status === "fresh") diagnostics.record("playback-recovered");
            else if (message.status === "exhausted") diagnostics.record("playback-exhausted");
            if (mediaActiveRef.current) setPlaybackStatus(message.status);
            break;
          case "state":
            if (message.state === "failed") diagnostics.record("peer-failed");
            else if (message.state === "disconnected") diagnostics.record("peer-disconnected");
            else diagnostics.record("peer-connected");
            if (message.state === "failed")
              fail(i18n.t("remoteDesktopSession.phone.connectionEnded"));
            else if (message.state === "disconnected") {
              peerConnected = false;
              previousStats = null;
              setMetrics(null);
              textAdmission.current.ready = false;
              cancelText();
              setReconnecting(true);
              if (reconnectTimer === undefined)
                reconnectTimer = setTimeout(
                  () => fail(i18n.t("remoteDesktopSession.phone.connectionEnded")),
                  8000,
                );
            } else {
              peerConnected = true;
              clearReconnect();
              setReconnecting(false);
            }
            break;
          case "error":
            fail(i18n.t("remoteDesktopSession.phone.videoUnavailable"));
            break;
        }
      } catch {
        fail(i18n.t("remoteDesktopSession.phone.connectionEnded"));
      }
    };
    const start = async () => {
      const status = await client.getDesktopStatus();
      if (disposed) return;
      const availability = status.availability;
      const canControl = availability.grant !== "desktop-view";
      setControlAllowed(canControl);
      if (control && !canControl) {
        setControl(false);
        return;
      }
      if (!availability.available && availability.reason === "access-denied") {
        fail(i18n.t("remoteDesktopSession.phone.noAccess"));
        return;
      }
      if (!availability.available) {
        if (availability.nativeHostState === "disconnected")
          fail(
            i18n.t("remoteDesktopViewer.messages.screenSharingOff", {
              defaultValue: remoteDesktopViewerResources.en.messages.screenSharingOff,
            }),
          );
        else if (availability.nativeHostState === "no-screens")
          fail(i18n.t("remoteDesktopSession.phone.noScreens"));
        else if (availability.reason === "platform-unsupported")
          fail(i18n.t("remoteDesktopSession.phone.osUnsupported"));
        else
          fail(
            i18n.t("remoteDesktopViewer.messages.screenUnreachable", {
              defaultValue: remoteDesktopViewerResources.en.messages.screenUnreachable,
            }),
          );
        return;
      }
      if (availability.protocol !== "native") {
        fail(i18n.t("remoteDesktopSession.phone.needsBuiltInCapture"));
        return;
      }
      setScreens(availability.screens ?? []);
      setSupportsFrameRate(availability.quality?.maxFrameRate === 120);
      setMaxBitrateKbps(availability.quality?.maxBitrateKbps ?? null);
      setSupportsMotion(availability.quality?.videoPreferences?.includes("motion") === true);
      const chosen = selectedScreenId
        ? availability.screens?.find((screen) => screen.id === selectedScreenId)
        : availability.screens?.[0];
      if (!chosen) {
        fail(i18n.t("remoteDesktopSession.phone.screenGone"));
        return;
      }
      calibration = beginCalibration(
        chosen,
        availability.quality,
        () => !disposed && !stopped && ready && peerConnected && mediaActiveRef.current,
      );
      const opened = await client.openDesktopSession({
        mode: "native",
        ...(availability.systemAudio === true ? { systemAudio: true } : {}),
        ...(control && availability.directInput === true ? { directInput: true as const } : {}),
        screenId: chosen.id,
        grant: control ? "desktop-control" : "desktop-view",
        ...desktopQualityRequest(
          calibration?.preference ?? getCapturePreference(),
          availability.quality,
        ),
      });
      if (opened.result.status !== "opened") {
        let reason = i18n.t("remoteDesktopSession.phone.accessUnavailable");
        if (opened.result.code === "STREAM_DESKTOP_BUSY")
          reason = i18n.t("remoteDesktopSession.phone.busyLater");
        else if (opened.result.code === "STREAM_ACCESS_DENIED" && relayConnection) {
          reason = areInAppSubscriptionsEnabled()
            ? i18n.t("remoteDesktopSession.phone.relayNeedsPremium")
            : i18n.t("remoteDesktopSession.phone.relayUnavailable");
          if (detectFreeDesktopOffNetworkDenial({ code: opened.result.code, serverId })) {
            fail(freeDesktopOffNetworkMessage());
            return;
          }
          // The host refuses with this same code when the Free remote viewing time is used
          // up. Say so only when the allowance is shown to be why; role denials keep theirs.
          const allowance = await detectRemoteViewingDenial({
            surface: "desktop",
            code: opened.result.code,
            serverId,
          });
          if (disposed) return;
          if (allowance) {
            const copy = remoteViewingNoticeCopy(allowance);
            useRemoteViewingNotice.getState().show(allowance);
            reason = `${copy.title}. ${copy.body}`;
          }
        }
        fail(reason);
        return;
      }
      const descriptor = opened.result.session;
      if (disposed) {
        void client.stopDesktopSession(descriptor.sessionId).catch(() => undefined);
        return;
      }
      if (descriptor.protocol !== "native" || !descriptor.transport) {
        void client.stopDesktopSession(descriptor.sessionId).catch(() => undefined);
        fail(i18n.t("remoteDesktopSession.phone.sessionUnsupported"));
        return;
      }
      currentId = descriptor.sessionId;
      sessionOwner.current = pageOwner;
      diagnostics.record("session-opened");
      setTextInput(descriptor.textInput === true);
      setNativeClipboard(descriptor.nativeClipboard === true);
      setLiveBitrateSupported(descriptor.liveBitrateUpdate === true);
      sessionId.current = currentId;
      directSession.current = descriptor.directInput ? { id: currentId, open: false } : null;
      if (control && hostPlatform === "windows")
        openLock(currentId, descriptor.directInput === true);
      setInputProtected(false);
      onSessionOpen?.(currentId);
      iceServers = descriptor.iceServers ?? [];
      if (pageLoaded.current) flushPage.current();
      offSignal = client.on("stream.desktop.signal", (message) => {
        if (disposed || stopped || message.payload.sessionId !== currentId) return;
        diagnostics.record("signal-received");
        const signal = message.payload.signal;
        if (signal.kind === "candidate" && !answered) {
          if (hostCandidates.length < MAX_PENDING_CANDIDATES) hostCandidates.push(signal);
          else fail(i18n.t("remoteDesktopSession.phone.tooManyCandidates"));
          return;
        }
        if (signal.kind === "offer") offerSeen = true;
        inject(signal);
      });
      offEnd = client.on("stream.desktop.ended", (message) => {
        // A local failure stops capture too. Its stop acknowledgement must not
        // replace that recovery with a host-revocation alert.
        if (disposed || stopped || message.payload.sessionId !== currentId) return;
        diagnostics.record("host-ended");
        fail(
          message.payload.code === "STREAM_REVOKED"
            ? i18n.t("remoteDesktopSession.errors.accessEnded")
            : i18n.t("remoteDesktopSession.phone.sessionEnded"),
        );
        onSessionEnded?.(message.payload.code);
      });
      client.connectDesktopSession(currentId, descriptor.transport);
    };
    setError("");
    void start().catch(() => fail(i18n.t("remoteDesktopSession.phone.couldNotStart")));
    return () => {
      disposed = true;
      clearReconnect();
      cancelText();
      textAdmission.current.ready = false;
      offSignal();
      offEnd();
      closeLock();
      stopSession();
      sessionId.current = null;
      sessionOwner.current = null;
      pageMessage.current = null;
      failPage.current = () => {};
      flushPage.current = () => {};
      queuedSignals.length = 0;
      hostCandidates.length = 0;
      viewerCandidates.length = 0;
    };
  }, [
    attempt,
    requestedQuality,
    getCapturePreference,
    beginCalibration,
    qualityReady,
    client,
    connected,
    consented,
    control,
    selectedScreenId,
    serverId,
    onSessionOpen,
    onSessionEnded,
    relayConnection,
    cancelText,
    previewActivity,
    diagnostics,
    pageOwner,
    setZoom,
    sendInput,
    hostPlatform,
    openLock,
    closeLock,
    receiveLock,
  ]);
  // Text composed for the ordinary path is dropped when the computer locks.
  useEffect(() => {
    if (lockMode) cancelText();
  }, [lockMode, cancelText]);

  const onPageMessage = useCallback(
    (event: WebViewMessageEvent) => {
      if (pageGeneration.current.owner === pageOwner) pageMessage.current?.(event);
    },
    [pageOwner],
  );
  const onPageLoad = useCallback(() => {
    if (pageGeneration.current.owner !== pageOwner) return;
    pageLoaded.current = true;
    webViewRef.current?.injectJavaScript(
      `window.ambleSetDesktopAudioKbps(${remoteAudioKbps(audioQualityRef.current)}); true;`,
    );
    webViewRef.current?.injectJavaScript(
      `window.ambleSetDesktopAudioActive(${JSON.stringify(audioActiveRef.current)}); true;`,
    );
    webViewRef.current?.injectJavaScript(
      `window.ambleSetDesktopMediaActive(${JSON.stringify(mediaActiveRef.current)}); if (window.ambleSetDesktopInputActive) window.ambleSetDesktopInputActive(${JSON.stringify(textAdmission.current.ready)}); true;`,
    );
    if (zoom !== 1)
      webViewRef.current?.injectJavaScript(`window.ambleSetDesktopZoom(${zoom}); true;`);
    if (fit !== "contain")
      webViewRef.current?.injectJavaScript(
        `document.getElementById('amble-video').style.objectFit = '${fit}'; true;`,
      );
    flushPage.current();
    injectPointer(
      `window.ambleSetDesktopPointerMode(${JSON.stringify(pointerModeRef.current)}, ${++pointerRevision.current})`,
    );
    injectPointer(
      `window.ambleSetDesktopTrackpadSensitivity(${trackpadSensitivityScale(inputPreferenceRef.current.trackpadSensitivity)})`,
    );
  }, [fit, zoom, pageOwner, injectPointer]);
  const onPageError = useCallback(() => {
    if (pageGeneration.current.owner === pageOwner) failPage.current();
  }, [pageOwner]);
  const measure = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setStage({ width, height });
  }, []);
  const reconnect = useCallback(() => {
    setError("");
    setAttempt((value) => value + 1);
  }, []);
  const hostLocked = useHostLocked({
    client,
    failed: Boolean(error) && active && foreground && connected,
    recover: reconnect,
  });
  const startViewing = useCallback(() => {
    if (qualityReady && active && foreground) setConsented(true);
  }, [qualityReady, active, foreground]);
  const watching = Boolean(watch);
  const toggleControl = useCallback(() => {
    if (!watching || control) {
      setControl((value) => !value);
      return;
    }
    void takeControl().then((stopped) => stopped && setControl(true));
  }, [control, takeControl, watching]);
  const toggleAudioMuted = useCallback(() => setAudioMuted((value) => !value), [setAudioMuted]);
  // The page reads this when it answers the host's offer, so a change applies to the next connection.
  const audioQualityRef = useRef<RemoteAudioQuality>(audioQuality);
  audioQualityRef.current = audioQuality;
  useEffect(() => {
    if (!pageLoaded.current) return;
    webViewRef.current?.injectJavaScript(
      `window.ambleSetDesktopAudioKbps(${remoteAudioKbps(audioQuality)}); true;`,
    );
  }, [audioQuality]);
  const toggleFit = useCallback(() => {
    setFit((value) => (value === "cover" ? "contain" : "cover"));
  }, [setFit]);
  const confirmStop = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: i18n.t("remoteDesktopSession.phone.stopTitle"),
      message: i18n.t("remoteDesktopSession.phone.stopMessage"),
      confirmLabel: i18n.t("remoteDesktopSession.phone.stopConfirm"),
      cancelLabel: i18n.t("remoteDesktopSession.phone.stopCancel"),
      destructive: true,
    });
    if (confirmed) onStop();
  }, [onStop]);
  const changeZoom = useCallback(
    (delta: number) => {
      setZoom((current) => {
        const next = Math.max(1, Math.min(4, current + delta));
        if (pageLoaded.current)
          webViewRef.current?.injectJavaScript(`window.ambleSetDesktopZoom(${next}); true;`);
        return next;
      });
    },
    [setZoom],
  );
  const zoomIn = useCallback(() => changeZoom(0.25), [changeZoom]);
  const zoomOut = useCallback(() => changeZoom(-0.25), [changeZoom]);
  const chooseScreen = useCallback((id: string) => setScreenId(id), []);
  const finishText = useCallback(
    (text: string, revision: number) => {
      if (editor.current.revision !== revision) return;
      if (!textAction.current.pending) return;
      const outcome = textAction.current.finish(
        text,
        textAdmission.current,
        (committed) => {
          const id = textAdmission.current.sessionId;
          if (!client || !id) throw new Error("STREAM_UNAVAILABLE");
          sendInput(id, { kind: "text", text: committed });
        },
        revision,
      );
      setTextPending(false);
      setTextFeedback(textFeedbackMessages()[outcome]);
    },
    [client, sendInput],
  );
  const endEditing = useCallback(
    (event: { nativeEvent: { text: string } }) => {
      if (pageGeneration.current.owner !== pageOwner || editor.current.revision !== editorRevision)
        return;
      editor.current.awaitingFinal = false;
      editor.current.finalText = event.nativeEvent.text;
      setDraft(event.nativeEvent.text);
      finishText(event.nativeEvent.text, editorRevision);
    },
    [editorRevision, finishText, pageOwner],
  );
  const changeDraft = useCallback(
    (text: string) => {
      if (pageGeneration.current.owner !== pageOwner || editor.current.revision !== editorRevision)
        return;
      editor.current.awaitingFinal = true;
      editor.current.finalText = null;
      setDraft(text);
    },
    [editorRevision, pageOwner],
  );
  const focusDraft = useCallback(() => {
    if (pageGeneration.current.owner !== pageOwner || editor.current.revision !== editorRevision)
      return;
    editor.current.awaitingFinal = true;
    editor.current.finalText = null;
  }, [editorRevision, pageOwner]);
  const typeDraft = useCallback(() => {
    if (!editor.current.awaitingFinal && editor.current.finalText === null) {
      setTextFeedback(i18n.t("remoteDesktopSession.phone.textFinishEditing"));
      return;
    }
    if (!textAction.current.begin(textAdmission.current, editor.current.revision)) return;
    setTextPending(true);
    setTextFeedback("");
    if (editor.current.awaitingFinal) draftInputRef.current?.blur();
    else finishText(editor.current.finalText!, editor.current.revision);
  }, [finishText]);
  useEffect(() => {
    if (!textPending) return;
    const timer = setTimeout(() => {
      cancelText();
      setTextFeedback(i18n.t("remoteDesktopSession.phone.textEditTimeout"));
    }, 3000);
    return () => clearTimeout(timer);
  }, [textPending, cancelText]);
  const clearDraft = useCallback(() => {
    cancelText();
    editor.current.finalText = "";
    draftInputRef.current?.replaceText("");
    setDraft("");
    setTextFeedback("");
  }, [cancelText]);
  const toggleStats = useCallback(() => setShowStats((value) => !value), [setShowStats]);
  const toggleCompactStats = useCallback(
    () => setShowCompactStats((value) => !value),
    [setShowCompactStats],
  );
  const { byDefault: keyBarByDefault, toggleDefault: toggleKeyBarDefault } = keyBar;
  const toggleKeyboardTools = useCallback(() => {
    if (keyBarByDefault) toggleKeyBarDefault();
    else setShowKeyboardTools((value) => !value);
  }, [keyBarByDefault, toggleKeyBarDefault, setShowKeyboardTools]);
  const scroll = useCallback(
    (steps: number) => {
      const id = sessionId.current;
      if (!client || !id || !control || !live || !textAdmission.current.ready) return;
      try {
        const direction = inputPreferenceRef.current.reverseScrolling ? -1 : 1;
        sendInput(id, { kind: "scroll", dx: 0, dy: steps * direction });
      } catch {
        setError("Scroll input could not be sent. Reconnect to try again.");
      }
    },
    [client, control, live, sendInput],
  );

  const desktopOptions = (
    <DropdownMenu compactMode="sheet">
      <DropdownMenuTrigger
        style={nativeStyles.optionsTrigger}
        accessibilityRole="button"
        accessibilityLabel="Desktop options"
      >
        <ThemedMore size={20} uniProps={optionIconColor} />
      </DropdownMenuTrigger>
      <DropdownMenuContent sheetTitle="Desktop options" testID="desktop-options-sheet">
        {consented ? (
          <>
            {selectedDisplay?.kind === "virtual" && (
              <DropdownMenuItem onSelect={openDisplaySettings}>Display settings</DropdownMenuItem>
            )}
            <DropdownMenuItem leading={fitIcon} onSelect={toggleFit}>
              {fit === "cover" ? "Fit whole image" : "Fill pane (crop edges)"}
            </DropdownMenuItem>
            {control && (
              <NativePointerMenu
                pointerMode={pointerMode}
                pointerAllowed={pointerAllowed}
                chooseDirect={chooseDirect}
                chooseTrackpad={chooseTrackpad}
              />
            )}
            <DesktopMouseOptions
              swapMouseButtons={viewingPreference.swapMouseButtons}
              reverseScrolling={viewingPreference.reverseScrolling}
              setSwapMouseButtons={setSwapMouseButtons}
              setReverseScrolling={setReverseScrolling}
            />
            <DropdownMenuItem selected={keyBar.enabled} onSelect={toggleKeyboardTools}>
              Show keyboard tools
            </DropdownMenuItem>
            {live &&
            control &&
            !lockMode &&
            hostPlatform === "windows" &&
            !lock.status?.capabilities?.includes("lock-screen") ? (
              <DropdownMenuItem onSelect={lock.requestAccess}>
                {t("elevatedInput.requestAccess")}
              </DropdownMenuItem>
            ) : null}
            {control && pointerMode === "trackpad" && (
              <TrackpadSensitivityControl
                value={viewingPreference.trackpadSensitivity}
                onChange={chooseTrackpadSensitivity}
                disabled={!pointerAllowed}
              />
            )}
            {nativeClipboard && (
              <>
                <DropdownMenuLabel>Clipboard · Explicit text transfer</DropdownMenuLabel>
                <DropdownMenuItem
                  disabled={!clipboardAllowed || clipboard.pending || !control}
                  status={clipboard.pending ? "pending" : undefined}
                  onSelect={clipboard.send}
                >
                  Send device clipboard
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!clipboardAllowed || clipboard.pending}
                  status={clipboard.pending ? "pending" : undefined}
                  onSelect={clipboard.copy}
                >
                  Copy computer clipboard
                </DropdownMenuItem>
              </>
            )}
            {supportsMotion && (
              <>
                <DropdownMenuLabel>Video preference · Reconnects this view</DropdownMenuLabel>
                {(["detail", "motion"] as const).map((option) => (
                  <DesktopVideoPreferenceOption
                    key={option}
                    option={option}
                    selected={videoPreference === option}
                    onChoose={setVideoPreference}
                  />
                ))}
                {selectedDisplay?.refreshHz !== undefined && (
                  <DropdownMenuLabel>
                    {`Source screen: ${Math.round(selectedDisplay.refreshHz)} Hz${videoPreference === "motion" && selectedDisplay.refreshHz < 60 ? ". Choose 60 Hz or higher in the computer’s display settings for smoother motion." : ""}`}
                  </DropdownMenuLabel>
                )}
              </>
            )}
            <DesktopQualityEffects
              preference={qualityPreference}
              motionSupported={supportsMotion}
              resolutionSupported={maxBitrateKbps !== null}
              frameRateSupported={supportsFrameRate}
            />
            {maxBitrateKbps !== null && (
              <DesktopBitrateOptions
                value={qualityPreference.bitrateKbps}
                maximum={maxBitrateKbps}
                liveUpdate={liveBitrateSupported && sessionOwner.current === pageOwner}
                disabled={bitrateControl.pending || !textAdmission.current.ready}
                onSelect={bitrateControl.select}
              />
            )}
            {supportsFrameRate &&
              desktopFrameRateOptions(frameRate).map((option) => (
                <DesktopFrameRateOption
                  key={option ?? "auto"}
                  option={option}
                  selected={frameRate === option}
                  onChoose={setFrameRate}
                  automaticFrameRate={automaticDesktopFrameRate(qualityPreference, supportsMotion)}
                />
              ))}
            <DropdownMenuItem leading={reconnectIcon} onSelect={reconnect}>
              Reconnect
            </DropdownMenuItem>
            <DropdownMenuItem selected={showStats} onSelect={toggleStats}>
              Performance details
            </DropdownMenuItem>
            <DropdownMenuItem selected={showCompactStats} onSelect={toggleCompactStats}>
              Compact performance overlay
            </DropdownMenuItem>
            {hasRemoteAudio ? (
              <DropdownMenuItem selected={audioMuted} onSelect={toggleAudioMuted}>
                Mute stream audio
              </DropdownMenuItem>
            ) : (
              <DropdownMenuLabel>Host audio is unavailable in this stream.</DropdownMenuLabel>
            )}
            {hasRemoteAudio ? (
              <>
                <DropdownMenuLabel>{t("remoteAudioQuality.title")}</DropdownMenuLabel>
                {AUDIO_QUALITY_CHOICES.map((choice) => (
                  <DropdownMenuItem
                    key={choice}
                    selected={audioQuality === choice}
                    onSelect={audioQuality === choice ? undefined : () => setAudioQuality(choice)}
                  >
                    {t(`remoteAudioQuality.${choice}`)}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuLabel>{t("remoteAudioQuality.hint")}</DropdownMenuLabel>
              </>
            ) : null}
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuItem
          disabled={reportPending === pageOwner}
          status={reportPending === pageOwner ? "pending" : undefined}
          onSelect={copyReport}
        >
          Copy connection report
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <View
      style={[
        nativeStyles.root,
        fullscreenActive && nativeStyles.rootFullscreen,
        safeTop,
        safeBottom,
      ]}
      testID="whole-desktop-native-viewer"
    >
      {watch && !fullscreenActive && (
        <AgentDesktopWatchBar
          serverId={serverId}
          watch={watch}
          takeControlFailed={takeControlFailed}
        />
      )}
      <ViewSwitchGesture
        style={[nativeStyles.header, fullscreenActive && nativeStyles.hidden]}
        visible={active && !fullscreenActive}
        enabled={
          active &&
          foreground &&
          !fullscreenActive &&
          Boolean(onBack) &&
          backLabel === "Return to Agent"
        }
        scopeKey={JSON.stringify([serverId, pageGeneration.current.number, active, switchScopeKey])}
        onSwipeLeft={onBack}
      >
        <View style={nativeStyles.headerRow} testID="whole-desktop-native-header-row">
          <View
            style={nativeStyles.headerIdentity}
            accessibilityLabel={i18n.t("remoteDesktopSession.phone.headerLabel", {
              computer: title,
            })}
          >
            <Text style={nativeStyles.headerTitle} numberOfLines={1} ellipsizeMode="tail">
              {selectedDisplay?.kind === "virtual"
                ? i18n.t("remoteDesktopSession.viewer.titleVirtual")
                : i18n.t("remoteDesktopSession.phone.headerRemoteDesktop")}
            </Text>
            <Text style={nativeStyles.headerSubtitle} numberOfLines={1} ellipsizeMode="tail">
              {title}
            </Text>
          </View>
          <View style={nativeStyles.headerActions} testID="whole-desktop-native-header-actions">
            {onBack ? (
              <Button size="md" variant="ghost" onPress={onBack} accessibilityLabel={backLabel}>
                {backLabel === "Return to Agent" ? "Agent" : backLabel}
              </Button>
            ) : null}
            <Button
              size="md"
              variant="outline"
              style={stopButtonStyles.button}
              leftIcon={stopIcon}
              onPress={confirmStop}
              accessibilityLabel={i18n.t("remoteDesktopSession.phone.stopDesktop")}
              testID="whole-desktop-native-stop"
            >
              {i18n.t("remoteDesktopSession.phone.stop")}
            </Button>
            {desktopOptions}
          </View>
        </View>
        {consented && (
          <View style={nativeStyles.viewingControls} testID="whole-desktop-native-viewing-controls">
            <Button size="sm" variant="outline" onPress={toggleControl} disabled={!controlAllowed}>
              {i18n.t(
                control
                  ? "remoteDesktopSession.viewer.modeViewOnly"
                  : "remoteDesktopSession.viewer.takeControl",
              )}
            </Button>
            {!controlAllowed ? (
              <Text style={nativeStyles.muted}>
                {i18n.t("remoteDesktopSession.viewer.viewOnlyByOwner")}
              </Text>
            ) : null}
            <View style={nativeStyles.zoomControls}>
              <Button
                size="md"
                variant="ghost"
                onPress={zoomOut}
                disabled={zoom <= 1}
                accessibilityLabel={i18n.t("remoteDesktopSession.viewer.zoomOut")}
                leftIcon={Minus}
              />
              <View style={nativeStyles.zoomReadout}>
                <Text style={nativeStyles.zoomReadoutText} accessibilityLiveRegion="polite">
                  {Math.round(zoom * 100)}%
                </Text>
              </View>
              <Button
                size="md"
                variant="ghost"
                onPress={zoomIn}
                disabled={zoom >= 4}
                accessibilityLabel={i18n.t("remoteDesktopSession.viewer.zoomIn")}
                leftIcon={Plus}
              />
            </View>
            <Button
              size="md"
              variant="ghost"
              onPress={enterFullscreen}
              leftIcon={Maximize}
              disabled={!connected || !client || Boolean(error)}
              accessibilityLabel={i18n.t("remoteDesktopSession.phone.fullScreen")}
            />
          </View>
        )}
      </ViewSwitchGesture>
      {!fullscreenActive && !!clipboard.message && (
        <Text style={nativeStyles.text} accessibilityLiveRegion="polite">
          {clipboard.message}
        </Text>
      )}
      {!fullscreenActive && !!bitrateControl.feedback && (
        <Text style={nativeStyles.muted} accessibilityLiveRegion="polite">
          {bitrateControl.feedback}
        </Text>
      )}
      {!fullscreenActive && reportFeedback?.owner === pageOwner && (
        <Text style={nativeStyles.text} accessibilityLiveRegion="polite">
          {reportFeedback.message}
        </Text>
      )}
      {displaySettingsOpen && connected && client && selectedDisplay?.kind === "virtual" && (
        <VirtualDisplaySettingsSheet
          key={`${serverId}:${selectedDisplay.id}`}
          serverId={serverId}
          client={client}
          connected={connected}
          visible={active && foreground}
          screen={selectedDisplay}
          hostName={title}
          onClose={closeDisplaySettings}
          onOpen={openReplacement}
          onBack={onStop}
        />
      )}
      {!consented && (
        <View style={nativeStyles.notice}>
          <Text style={nativeStyles.text}>
            {i18n.t("remoteDesktopSession.phone.viewQuestion", { computer: title })}
          </Text>
          <Text style={nativeStyles.muted}>{i18n.t("remoteDesktopSession.phone.viewExplain")}</Text>
          <Button size="md" variant="default" onPress={startViewing} disabled={!qualityReady}>
            {i18n.t("remoteDesktopSession.consent.action")}
          </Button>
          {!qualityReady && (
            <Text style={nativeStyles.muted}>
              {i18n.t("remoteDesktopSession.phone.loadingSaved")}
            </Text>
          )}
        </View>
      )}
      {consented && (!connected || !client) && (
        <Text style={nativeStyles.text} accessibilityRole="alert">
          {i18n.t("remoteDesktopSession.phone.connectFirst")}
        </Text>
      )}
      {consented && connected && client && (
        <>
          {screens.length > 1 && (
            <View style={[nativeStyles.screenRow, fullscreenActive && nativeStyles.hidden]}>
              {screens.map((screen) => (
                <DesktopScreenOption
                  key={screen.id}
                  screen={screen}
                  selected={screen.id === (selectedScreenId ?? screens[0]?.id)}
                  onChoose={chooseScreen}
                />
              ))}
            </View>
          )}
          <View style={error ? nativeStyles.errorStage : nativeStyles.stage} onLayout={measure}>
            {!error && (
              <WebView
                key={pageGeneration.current.number}
                ref={webViewRef}
                source={pageSource}
                originWhitelist={NATIVE_PEER_ORIGINS}
                javaScriptEnabled
                domStorageEnabled={false}
                allowsInlineMediaPlayback
                mediaPlaybackRequiresUserAction={false}
                onMessage={onPageMessage}
                onLoadEnd={onPageLoad}
                onError={onPageError}
                style={mediaStyle}
                testID="whole-desktop-native-surface"
              />
            )}
            {error && (
              <Text style={nativeStyles.text} accessibilityRole="alert">
                {hostLocked
                  ? `${i18n.t("remoteDesktopSession.errors.hostLocked")} (${HOST_LOCKED_CODE})`
                  : error}
              </Text>
            )}
            {!error && !live && (
              <Text style={nativeStyles.stageText}>
                {i18n.t("remoteDesktopSession.phone.connectingDesktop")}
              </Text>
            )}
            {live && lockMode && (
              <LockScreenOverlay
                picture={lock.picture}
                label={i18n.t("remoteDesktopSession.viewer.lockScreen")}
                send={lock.send}
                returnLabel={i18n.t("remoteDesktopSession.viewer.lockScreenReturn")}
                onReturn={lock.canReturn ? lock.returnToScreen : undefined}
                keyboardLabel={t("elevatedInput.lockKeyboard")}
              />
            )}
            {live && lockMode && !lock.picture && (
              <Text style={nativeStyles.stageText} accessibilityLiveRegion="polite">
                {i18n.t("remoteDesktopSession.errors.hostLocked")}
              </Text>
            )}
            {live && inputProtected && !lockMode && (
              <Text style={nativeStyles.stageText} accessibilityLiveRegion="polite">
                Windows is protecting this window. Remote input can’t reach it; answer it at the
                computer.
              </Text>
            )}
            {live && active && foreground && !error && !reconnecting && showCompactStats && (
              <View style={nativeStyles.performanceOverlay} pointerEvents="none">
                <CompactDesktopPerformance metrics={metrics} />
              </View>
            )}
            <AgentVoiceOverlay
              viewedServerId={serverId}
              contextAgent={voiceContextAgent}
              active={active}
              pickerAvailable
            />
          </View>
          {live && (
            <NativeElevatedPrompt
              status={lock.status}
              onConfirm={lock.confirm}
              onCancel={lock.cancel}
              textStyle={nativeStyles.text}
            />
          )}
          {live && !fullscreenActive && (
            <Text
              style={nativeStyles.liveStatus}
              accessibilityLabel={i18n.t("remoteDesktopSession.consent.sharingActive")}
            >
              {reconnecting && i18n.t("remoteDesktopSession.phone.reconnectingLive")}
              {!reconnecting &&
                i18n.t("remoteDesktopSession.viewer.statusLive", {
                  mode: i18n.t(
                    control
                      ? "remoteDesktopSession.viewer.modeControl"
                      : "remoteDesktopSession.viewer.modeViewOnly",
                  ),
                })}
            </Text>
          )}
          {live && showStats && !fullscreenActive && (
            <Text style={nativeStyles.muted}>
              {metrics
                ? [
                    metrics.width && metrics.height ? `${metrics.width} × ${metrics.height}` : null,
                    metrics.decodedFps !== undefined ? `${metrics.decodedFps} decoded fps` : null,
                    metrics.bitrateKbps !== undefined ? `${metrics.bitrateKbps} kbps` : null,
                    metrics.roundTripTimeMs !== undefined
                      ? `${metrics.roundTripTimeMs} ms round trip`
                      : null,
                    metrics.meanDecodeMs !== undefined ? `${metrics.meanDecodeMs} ms decode` : null,
                    metrics.jitterBufferDelayMs !== undefined
                      ? `${metrics.jitterBufferDelayMs} ms buffer`
                      : null,
                    metrics.route,
                    metrics.codec?.toUpperCase(),
                    metrics.decoder ? `${metrics.decoder} decoding` : null,
                    describeAudioMetrics(metrics.audio),
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : i18n.t("remoteDesktopSession.stats.unavailable")}
            </Text>
          )}
          {live && !reconnecting && playbackStatus !== "fresh" && (
            <Text style={nativeStyles.text} accessibilityLiveRegion="polite">
              {playbackFeedbackMessages()[playbackStatus]}
            </Text>
          )}
          {control && live && !fullscreenActive && appRow.visible && (
            <DesktopAppRow
              apps={appRow.apps}
              pendingId={appRowSwitch.pendingId}
              failedId={appRowSwitch.failedId}
              onSwitch={appRowSwitch.switchTo}
            />
          )}
          {control && !oneSurface && pointerMode === "trackpad" && (
            <DesktopTrackpad
              key={pageGeneration.current.number}
              accelerate={accelerate}
              enabled={pointerAllowed}
              dragging={dragging}
              onContact={trackpadContact}
              onScroll={trackpadScroll}
              onClick={trackpadClick}
              onRightClick={rightClick}
              onDrag={toggleDragging}
            />
          )}
          {control && live && (
            <View style={[nativeStyles.textRow, fullscreenActive && nativeStyles.hidden]}>
              <FormTextInput
                key={`${pageGeneration.current.number}:${editorRevision}`}
                ref={draftInputRef}
                initialValue={draft}
                onChangeText={changeDraft}
                onFocus={focusDraft}
                onEndEditing={endEditing}
                multiline
                maxLength={256}
                autoCorrect={false}
                autoCapitalize="none"
                placeholder={i18n.t("remoteDesktopSession.phone.textPlaceholder")}
                accessibilityLabel={i18n.t("remoteDesktopSession.phone.textPlaceholder")}
                style={nativeStyles.input}
              />
              <Button
                size="sm"
                onPress={typeDraft}
                disabled={!textInput || textPending || reconnecting || !draft}
              >
                {i18n.t("remoteDesktopSession.phone.type")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onPress={clearDraft}
                disabled={textPending || !draft}
                leftIcon={X}
                accessibilityLabel={i18n.t("remoteDesktopSession.phone.clearDraft")}
              />
              <DesktopScrollButton
                label={i18n.t("remoteDesktopSession.phone.scrollUp")}
                icon={ArrowUp}
                steps={3}
                onScroll={scroll}
              />
              <DesktopScrollButton
                label={i18n.t("remoteDesktopSession.phone.scrollDown")}
                icon={ArrowDown}
                steps={-3}
                onScroll={scroll}
              />
              {!textInput && (
                <Text style={nativeStyles.text}>
                  {i18n.t("remoteDesktopSession.phone.textUnsupported")}
                </Text>
              )}
              {!!textFeedback && (
                <Text style={nativeStyles.text} accessibilityLiveRegion="polite">
                  {textFeedback}
                </Text>
              )}
            </View>
          )}
          <DesktopKeyboardTools
            visible={
              (keyBar.enabled || oneSurface) &&
              control &&
              live &&
              active &&
              foreground &&
              !fullscreenActive &&
              !lockMode
            }
            admission={keyboardAdmission}
            getAdmission={getKeyboardAdmission}
            sendKey={sendKeyboardKey}
            shortcutModifier={hostPlatform === "macos" ? "Meta" : undefined}
            launcher={oneSurface ? renderOneSurface : renderKeyBar}
          />
        </>
      )}
      <FullscreenExitEdges
        active={fullscreenActive}
        scopeKey={JSON.stringify([serverId, pageGeneration.current.number, fullscreenActive])}
        onExit={exitFullscreen}
        showHint
      />
    </View>
  );
}
/* oxlint-enable complexity */
