/* oxlint-disable unicorn/prefer-add-event-listener */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { Button } from "@/components/ui/button";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { ViewSwitchGesture } from "@/mobile-panels";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import {
  detectFreeDesktopOffNetworkDenial,
  detectRemoteViewingDenial,
  freeDesktopOffNetworkMessage,
  remoteViewingNoticeCopy,
  useRemoteViewingNotice,
} from "@/features/remote-desktop/remote-viewing-allowance";
import {
  useRemoteViewingStatus,
  RemotePreviewToolbar,
  RemotePreviewNotice,
  previewStyles,
  attachDesktopPointerInput,
  attachKeyboardInput,
  createDesktopInputRoute,
  createWebRtcPeer,
  applyRemoteSignal,
  toStreamCandidate,
  startStreamQualityMonitor,
  describeAudioMetrics,
  startPlaybackFreshnessMonitor,
  applyLocalStreamPlayback,
  type StreamQualityUpdate,
  type RemotePeer,
  type RemoteAudioQuality,
  type DesktopPointerMode,
} from "@/features/remote-desktop/remote-app";
import type { StreamDesktopScreen } from "@getpaseo/protocol/whole-desktop";
import { StreamDenialCodeSchema, type StreamPointerMode } from "@getpaseo/protocol/remote-desktop";
import type { StreamVideoPreference } from "@getpaseo/protocol/remote-desktop";
import {
  AgentDesktopWatchBar,
  useTakeControlFromAgent,
  type DesktopWatch,
} from "@/features/agent-session/agent-desktop-preview";
import { HOST_LOCKED_CODE, useHostLocked } from "./use-host-locked";
import { LockScreenOverlay } from "./lock-screen-overlay";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { useLockScreen } from "./use-lock-screen";
import type { ElevatedScreenPicture } from "@getpaseo/protocol/desktop-elevated-screen";
import { styles } from "./styles";
import { FullscreenExitEdges } from "./fullscreen-exit-edges";
import { AgentVoiceOverlay, useViewerAgentContext } from "@/features/remote-desktop/agent-voice";
import {
  DesktopKeyBar,
  DesktopKeyboardTools,
  type KeyboardToolSender,
  type KeyboardToolsAdmission,
  type KeyboardToolsLauncherState,
} from "./keyboard-tools";
import { createViewerKeyboardInput, type ViewerKeyboardInput } from "./keyboard-tools/viewer-input";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useDesktopKeyBarChoice } from "./keyboard-tools/key-bar-preference";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { DesktopSource } from "./source-chooser";
import { useDesktopAgentReturnAction, useDesktopAgentReturnScope } from "./agent-return-web";
import { attachDesktopZoom } from "./zoom";
import { registerDesktopFocusView } from "@/features/agent-session/view-focus";
import { VirtualDisplaySettingsSheet } from "./virtual-display-settings";
import { createDesktopDiagnosticRecorder, type DesktopDiagnosticRecorder } from "./diagnostics";
import { NATIVE_CLIPBOARD_IMAGE_MAX_BYTES } from "@getpaseo/protocol/native-clipboard-image";
import { clipboardSyncMessage, useClipboardAutoSync, useDesktopClipboard } from "./clipboard";
import {
  desktopQualityRequest,
  desktopFrameRateOptions,
  useDesktopViewerQualityPreferences,
  useDesktopViewerViewingPreferences,
  type DesktopQualityPreference,
  type DesktopQualityCalibration,
} from "./quality-preferences";
import {
  CompactDesktopPerformance,
  decodeCapabilityText,
  measureDecodeCapability,
  type DecodeCapability,
} from "./performance-overlay";
import { DesktopQualityEffects } from "./quality-effects";
import { useDesktopBitrateControl } from "./live-bitrate";
import {
  TrackpadSensitivityControl,
  trackpadSensitivityScale,
  type TrackpadSensitivity,
} from "./trackpad-sensitivity";
import { DesktopTrackpad } from "./trackpad";
import { useAppSettings } from "@/hooks/use-settings";
import { DesktopAppRow, useAppRowApps, useAppRowSwitch } from "./app-row";
import { OneSurfaceKeyboard } from "./one-surface/keyboard";
import type { TrackpadContact, TrackpadPhase } from "./trackpad-gesture";
import { createDesktopInputMapper } from "./input-preferences";
import { createDesktopElevatedKeyStore } from "../remote-app/desktop-elevated-key-store";
import { createDesktopViewerElevated } from "./elevated-viewer";
import { createDesktopViewerGamepad } from "./gamepad-viewer";
import type { GamepadController } from "../remote-app/gamepad-controller";
import type { ElevatedInputStatus } from "../remote-app/elevated-input-controller";
import { getDesktopHost } from "@/desktop/host";
import { DesktopCodecOption } from "./codec-option";
import { DesktopMouseOptions } from "./input-options";
import {
  attachCapturedMouse,
  remoteScale,
  type CapturedMouseState,
  type LockableElement,
} from "./captured-mouse";
import { attachPenTouchInput } from "./pen-touch-input";
import { pointerForwarding, sessionPointerModes } from "./host-pointer-modes";
import { CapturedMouseHint, DesktopPointerModeOptions } from "./pointer-options";
import { attachDesktopKeyboardCapture, desktopKeyboardLock } from "./keyboard-capture";
import { attachDesktopShortcuts } from "./keyboard-shortcuts";
import { useKeybindings, usesDesktopBindings } from "@/keyboard";
import { useKeyboardShortcutsStore } from "@/stores/keyboard-shortcuts-store";
import { getShortcutOs } from "@/utils/shortcut-platform";
import { i18n } from "@/i18n/i18next";

const webClipboard = {
  readText: () => navigator.clipboard.readText(),
  writeText: (text: string) => navigator.clipboard.writeText(text),
  /**
   * Images use the async Clipboard API's image/png. Browsers do not expose the platform's "hidden item"
   * marks, so this adapter has no isConcealed and automatic sync only receives on this device.
   */
  async readPng(): Promise<Uint8Array | null> {
    for (const item of await navigator.clipboard.read()) {
      if (!item.types.includes("image/png")) continue;
      const blob = await item.getType("image/png");
      return blob.size > NATIVE_CLIPBOARD_IMAGE_MAX_BYTES
        ? null
        : new Uint8Array(await blob.arrayBuffer());
    }
    return null;
  },
  async writePng(png: Uint8Array): Promise<void> {
    const blob = new Blob([png as BlobPart], { type: "image/png" });
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  },
};

/** The automatic clipboard sync switch and its option, kept apart so the menu stays shallow. */
function ClipboardSyncMenuItems({
  sync,
  t,
}: {
  sync: ReturnType<typeof useClipboardAutoSync>;
  t: (key: string) => string;
}) {
  return (
    <>
      <DropdownMenuItem selected={sync.enabled} onSelect={sync.toggle}>
        {t("desktopClipboardSync.toggle")}
      </DropdownMenuItem>
      {sync.enabled && (
        <DropdownMenuItem
          selected={sync.includeImages}
          onSelect={() => sync.setIncludeImages(!sync.includeImages)}
        >
          {t("desktopClipboardSync.images")}
        </DropdownMenuItem>
      )}
      <DropdownMenuLabel>{t("desktopClipboardSync.hint")}</DropdownMenuLabel>
    </>
  );
}

/** The switch wraps existing chrome; the viewed surface keeps every one of its inputs. */
const switchChromeStyle = { width: "100%" } as const;

type DesktopMediaPhase =
  | "session-opened"
  | "signal-received"
  | "signal-applied"
  | "signal-failed"
  | "peer-connected"
  | "peer-disconnected"
  | "peer-failed"
  | "peer-grace-expired"
  | "playback-recovering"
  | "playback-recovered"
  | "playback-exhausted"
  | "track-received"
  | "track-empty"
  | "play-resolved"
  | "play-rejected"
  | "video-error"
  | "decoded-frame"
  | "playback-timeout"
  | "host-ended"
  | "viewer-failed";
let nextDesktopMediaAttempt = 0;

function recordDesktopMediaPhase(
  attempt: number,
  phase: DesktopMediaPhase,
  details?: { code?: string; reason?: string; width?: number; height?: number },
): void {
  // Fixed fields only: never log SDP, ICE candidates, screen titles, or raw errors.
  // Electron persists console arguments as text; object arguments lose every
  // diagnostic field as "[object Object]" in the installed application's log.
  console.info("[lyre.desktop.media]", JSON.stringify({ attempt, phase, ...details }));
}

function playbackRejectionReason(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  return name === "NotAllowedError" || name === "NotSupportedError" || name === "AbortError"
    ? name
    : "Other";
}

/** Replace the generic text only when the Free remote viewing allowance is shown to be why. */
async function showAllowanceDenial(
  serverId: string,
  code: string,
  isCurrent: () => boolean,
  setMessage: (message: string) => void,
): Promise<void> {
  // Free remote desktop is limited to the local network; say so before the allowance check.
  if (detectFreeDesktopOffNetworkDenial({ code, serverId })) {
    if (isCurrent()) setMessage(freeDesktopOffNetworkMessage());
    return;
  }
  const allowance = await detectRemoteViewingDenial({ surface: "desktop", code, serverId });
  if (!allowance || !isCurrent()) return;
  const copy = remoteViewingNoticeCopy(allowance);
  useRemoteViewingNotice.getState().show(allowance);
  setMessage(`${copy.title}. ${copy.body}`);
}

function desktopErrorMessage(code: string, protocol: "native" | "rdp" | "vnc" | null): string {
  if (code === "STREAM_DESKTOP_BUSY") return i18n.t("remoteDesktopSession.errors.busy");
  if (code === "STREAM_REVOKED" || code === "STREAM_ACCESS_DENIED")
    return i18n.t("remoteDesktopSession.errors.accessEnded");
  if (code === "STREAM_UNAVAILABLE" && protocol === "native")
    return i18n.t("remoteDesktopSession.errors.streamEnded");
  return i18n.t("remoteDesktopSession.errors.connectionEnded");
}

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
  const accessibilityState = useMemo(() => ({ checked: selected }), [selected]);
  return (
    <Button
      size="sm"
      variant={selected ? "secondary" : "outline"}
      accessibilityRole="radio"
      accessibilityState={accessibilityState}
      accessibilityLabel={i18n.t("remoteDesktopSession.viewer.viewScreen", {
        screen: screen.label,
      })}
      onPress={choose}
    >
      {screen.label}
    </Button>
  );
}

function DesktopFitOption({
  protocol,
  fit,
  onToggle,
}: {
  protocol: "native" | "rdp" | "vnc" | null;
  fit: "cover" | "contain";
  onToggle(): void;
}) {
  if (protocol !== "native") return null;
  return (
    <>
      <DropdownMenuLabel>Display</DropdownMenuLabel>
      <DropdownMenuItem
        selected={fit === "cover"}
        onSelect={fit === "cover" ? undefined : onToggle}
      >
        Fill pane (crop edges)
      </DropdownMenuItem>
      <DropdownMenuItem
        selected={fit === "contain"}
        onSelect={fit === "contain" ? undefined : onToggle}
      >
        Fit whole image
      </DropdownMenuItem>
    </>
  );
}

type ResolutionPreset = "native" | "1080p" | "1440p" | "2160p" | "custom";
const resolutionLimits: Record<Exclude<ResolutionPreset, "native" | "custom">, [number, number]> = {
  "1080p": [1920, 1080],
  "1440p": [2560, 1440],
  "2160p": [3840, 2160],
};
function savedResolutionPreset(size: { width: number; height: number } | null): ResolutionPreset {
  if (!size) return "native";
  return (
    (["1080p", "1440p", "2160p"] as const).find(
      (option) =>
        resolutionLimits[option][0] === size.width && resolutionLimits[option][1] === size.height,
    ) ?? "custom"
  );
}
function DesktopQualityOptions({
  preference,
  protocol,
  fit,
  resolution,
  frameRate,
  supportsFrameRate,
  supportsResolution,
  videoPreference,
  supportsMotion,
  refreshHz,
  onVideoPreference,
  onToggleFit,
  onResolution,
  onFrameRate,
}: {
  preference: DesktopQualityPreference;
  protocol: "native" | "rdp" | "vnc" | null;
  fit: "cover" | "contain";
  resolution: ResolutionPreset;
  frameRate: number | null;
  supportsFrameRate: boolean;
  supportsResolution: boolean;
  videoPreference: StreamVideoPreference;
  supportsMotion: boolean;
  refreshHz?: number;
  onVideoPreference(value: StreamVideoPreference): void;
  onToggleFit(): void;
  onResolution(value: ResolutionPreset): void;
  onFrameRate(value: number | null): void;
}) {
  if (protocol !== "native") return null;
  return (
    <>
      <DesktopFitOption protocol={protocol} fit={fit} onToggle={onToggleFit} />
      <DesktopQualityEffects
        preference={preference}
        motionSupported={supportsMotion}
        resolutionSupported={supportsResolution}
        frameRateSupported={supportsFrameRate}
      />
      {supportsMotion && (
        <>
          <DropdownMenuLabel>Video preference · Reconnects this view</DropdownMenuLabel>
          {(["detail", "motion"] as const).map((option) => (
            <DesktopVideoPreferenceOption
              key={option}
              option={option}
              selected={videoPreference === option}
              onChoose={onVideoPreference}
            />
          ))}
          {refreshHz !== undefined && (
            <DropdownMenuLabel>
              {`Source screen: ${Math.round(refreshHz)} Hz${
                videoPreference === "motion" && Math.round(refreshHz) < 60
                  ? ". Choose 60 Hz or higher in the computer’s display settings for smoother motion."
                  : ""
              }`}
            </DropdownMenuLabel>
          )}
        </>
      )}
      {supportsResolution && (
        <>
          <DropdownMenuLabel>Source resolution · Reconnects this view</DropdownMenuLabel>
          {resolution === "custom" && (
            <DropdownMenuLabel>Custom source resolution</DropdownMenuLabel>
          )}
          {(["native", "1080p", "1440p", "2160p"] as const).map((option) => (
            <DesktopResolutionOption
              key={option}
              option={option}
              selected={resolution === option}
              onResolution={onResolution}
            />
          ))}
        </>
      )}
      {supportsFrameRate && (
        <>
          <DropdownMenuLabel>Frame rate ceiling · Reconnects this view</DropdownMenuLabel>
          {desktopFrameRateOptions(frameRate).map((option) => (
            <DesktopFrameRateOption
              key={option ?? "auto"}
              option={option}
              selected={frameRate === option}
              onFrameRate={onFrameRate}
              automaticFrameRate={supportsMotion && videoPreference === "motion" ? 60 : 30}
            />
          ))}
          <DropdownMenuLabel>
            Actual frame rate depends on the computer and connection.
          </DropdownMenuLabel>
        </>
      )}
    </>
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

function DesktopFrameRateOption({
  option,
  selected,
  onFrameRate,
  automaticFrameRate,
}: {
  option: number | null;
  selected: boolean;
  onFrameRate(value: number | null): void;
  automaticFrameRate: number;
}) {
  const choose = useCallback(() => onFrameRate(option), [onFrameRate, option]);
  return (
    <DropdownMenuItem selected={selected} onSelect={selected ? undefined : choose}>
      {option === null ? `Automatic · up to ${automaticFrameRate} fps` : `Up to ${option} fps`}
    </DropdownMenuItem>
  );
}

function DesktopResolutionOption({
  option,
  selected,
  onResolution,
}: {
  option: ResolutionPreset;
  selected: boolean;
  onResolution(value: ResolutionPreset): void;
}) {
  const choose = useCallback(() => onResolution(option), [onResolution, option]);
  return (
    <DropdownMenuItem selected={selected} onSelect={selected ? undefined : choose}>
      {option === "native" ? "Native screen resolution" : `Up to ${option}`}
    </DropdownMenuItem>
  );
}

function DesktopBitrateChoice({
  value,
  selected,
  onBitrate,
  disabled,
}: {
  value: number | null;
  selected: boolean;
  onBitrate(value: number | null): void;
  disabled: boolean;
}) {
  const choose = useCallback(() => onBitrate(value), [onBitrate, value]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value === null ? "Automatic bitrate" : `Up to ${value / 1000} Mbps`}
      accessibilityState={accessibilityState}
      onPress={selected ? undefined : choose}
      disabled={disabled}
      style={[styles.bitrateChoice, selected && styles.bitrateChoiceSelected]}
    >
      <Text style={styles.bitrateChoiceText}>
        {value === null ? "Automatic" : `Up to ${value / 1000} Mbps`}
      </Text>
    </Pressable>
  );
}

function DesktopBitrateWheel({
  bitrate,
  maxBitrateKbps,
  onBitrate,
  disabled,
  liveUpdate,
}: {
  bitrate: number | null;
  maxBitrateKbps: number;
  onBitrate(value: number | null): void;
  disabled: boolean;
  liveUpdate: boolean;
}) {
  const wheel = useRef<ScrollView>(null);
  const maxMbps = Math.floor(maxBitrateKbps / 1000);
  const choices = [null, ...Array.from({ length: maxMbps }, (_, index) => (index + 1) * 1000)];
  useEffect(() => {
    if (bitrate !== null)
      wheel.current?.scrollTo({ y: Math.max(0, bitrate / 1000 - 2) * 40, animated: false });
  }, [bitrate]);
  return (
    <>
      <DropdownMenuLabel>
        {liveUpdate
          ? "Bitrate ceiling · Applies while viewing"
          : "Bitrate ceiling · Reconnects this view"}
      </DropdownMenuLabel>
      <DropdownMenuLabel>
        Selected: {bitrate === null ? "Automatic" : `Up to ${bitrate / 1000} Mbps`}
      </DropdownMenuLabel>
      <ScrollView
        ref={wheel}
        style={styles.bitrateWheel}
        nestedScrollEnabled
        snapToInterval={40}
        showsVerticalScrollIndicator
        accessibilityLabel="Bitrate choices"
      >
        {choices.map((value) => (
          <DesktopBitrateChoice
            key={value ?? "auto"}
            value={value}
            selected={bitrate === value}
            onBitrate={onBitrate}
            disabled={disabled}
          />
        ))}
      </ScrollView>
      <DropdownMenuLabel>
        Higher limits use more network bandwidth. Actual speed adapts.
      </DropdownMenuLabel>
    </>
  );
}

function DesktopConnectionOptions({
  showStats,
  showCompactStats,
  showWarnings,
  onToggleStats,
  onToggleCompactStats,
  onToggleWarnings,
  onCopyReport,
}: {
  showStats: boolean;
  showCompactStats: boolean;
  showWarnings: boolean;
  onToggleStats(): void;
  onToggleCompactStats(): void;
  onToggleWarnings(): void;
  onCopyReport(): void;
}) {
  return (
    <>
      <DropdownMenuItem selected={showStats} onSelect={onToggleStats}>
        Show performance stats
      </DropdownMenuItem>
      <DropdownMenuItem selected={showCompactStats} onSelect={onToggleCompactStats}>
        Compact performance overlay
      </DropdownMenuItem>
      <DropdownMenuItem selected={showWarnings} onSelect={onToggleWarnings}>
        Connection quality warnings
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={onCopyReport}>Copy connection report</DropdownMenuItem>
    </>
  );
}

function desktopReportStatus(
  live: boolean,
  errorCode: string,
  state: string,
): "live" | "ended" | "reconnecting" | "connecting" {
  if (live) return "live";
  if (errorCode) return "ended";
  if (state.startsWith("Reconnecting")) return "reconnecting";
  return "connecting";
}

function DesktopPointerOptions({
  mode,
  onDirect,
  onTrackpad,
}: {
  mode: DesktopPointerMode;
  onDirect(): void;
  onTrackpad(): void;
}) {
  return (
    <>
      <DropdownMenuLabel>Touch interaction</DropdownMenuLabel>
      <DropdownMenuItem selected={mode === "direct"} onSelect={onDirect}>
        Direct touch
      </DropdownMenuItem>
      <DropdownMenuItem selected={mode === "trackpad"} onSelect={onTrackpad}>
        Use touchscreen as a virtual trackpad
      </DropdownMenuItem>
      {mode === "trackpad" && (
        <DropdownMenuLabel>
          Use the trackpad below the desktop to move, click or scroll. Pinch the desktop to zoom.
        </DropdownMenuLabel>
      )}
    </>
  );
}

const AUDIO_QUALITY_CHOICES: readonly RemoteAudioQuality[] = [
  "default",
  "stereo",
  "high",
  "highest",
];

function DesktopAudioOptions({
  hasRemoteAudio,
  audioEnabled,
  muteWhenInactive,
  audioQuality,
  onToggleAudio,
  onToggleMuteWhenInactive,
  onChooseAudioQuality,
  feedback,
}: {
  hasRemoteAudio: boolean;
  audioEnabled: boolean;
  muteWhenInactive: boolean;
  audioQuality: RemoteAudioQuality;
  onToggleAudio(): void;
  onToggleMuteWhenInactive(): void;
  onChooseAudioQuality(quality: RemoteAudioQuality): void;
  feedback?: string;
}) {
  const { t } = useTranslation();
  return hasRemoteAudio ? (
    <>
      <DropdownMenuLabel>
        System audio plays on this device. Host speakers stay unchanged.
      </DropdownMenuLabel>
      <DropdownMenuItem selected={audioEnabled} onSelect={onToggleAudio}>
        Play host audio
      </DropdownMenuItem>
      {feedback ? <DropdownMenuLabel>{feedback}</DropdownMenuLabel> : null}
      <DropdownMenuItem selected={muteWhenInactive} onSelect={onToggleMuteWhenInactive}>
        Mute stream when client is inactive
      </DropdownMenuItem>
      <DropdownMenuLabel>{t("remoteAudioQuality.title")}</DropdownMenuLabel>
      {AUDIO_QUALITY_CHOICES.map((choice) => (
        <DropdownMenuItem
          key={choice}
          selected={audioQuality === choice}
          onSelect={audioQuality === choice ? undefined : () => onChooseAudioQuality(choice)}
        >
          {t(`remoteAudioQuality.${choice}`)}
        </DropdownMenuItem>
      ))}
      <DropdownMenuLabel>{t("remoteAudioQuality.hint")}</DropdownMenuLabel>
    </>
  ) : (
    <>
      <DropdownMenuLabel>Host audio is unavailable in this stream.</DropdownMenuLabel>
      <DropdownMenuLabel>Host speaker mute and stereo selection are unavailable.</DropdownMenuLabel>
    </>
  );
}

function DesktopSignalOverlay({
  quality,
  showStats,
  showCompactStats,
  showWarnings,
}: {
  quality: StreamQualityUpdate | null;
  showStats: boolean;
  showCompactStats: boolean;
  showWarnings: boolean;
}) {
  const [decodeCapability, setDecodeCapability] = useState<DecodeCapability | null>(null);
  useEffect(() => {
    if (!showStats || decodeCapability) return;
    let cancelled = false;
    void (async () => {
      const measured = await measureDecodeCapability();
      if (!cancelled) setDecodeCapability(measured);
    })();
    return () => {
      cancelled = true;
    };
  }, [showStats, decodeCapability]);
  if (!showStats && !showCompactStats && (!showWarnings || !quality?.warning)) return null;
  const stats = desktopStatsText(quality);
  const capabilityText = decodeCapabilityText(decodeCapability);
  const warning = desktopWarningText(quality?.warning);
  return (
    <View style={styles.qualityOverlay} pointerEvents="none">
      {showCompactStats && (
        <CompactDesktopPerformance
          metrics={quality?.availability === "measured" ? (quality.metrics ?? null) : null}
        />
      )}
      {showStats && <Text style={styles.qualityText}>{stats}</Text>}
      {showStats && capabilityText && <Text style={styles.qualityText}>{capabilityText}</Text>}
      {showWarnings && warning && <Text style={styles.qualityText}>{warning}</Text>}
    </View>
  );
}

function desktopStatsText(quality: StreamQualityUpdate | null): string {
  const metrics = quality?.metrics;
  if (quality?.availability !== "measured" || !metrics)
    return i18n.t("remoteDesktopSession.stats.unavailable");
  const stat = (key: string, value: number | string) =>
    i18n.t(`remoteDesktopSession.stats.${key}`, { value });
  let frames: string | null = null;
  if (metrics.decodedFrames !== undefined) {
    frames = i18n.t("remoteDesktopSession.stats.frames", { decoded: metrics.decodedFrames });
    if (metrics.displayedFrames !== undefined)
      frames = i18n.t("remoteDesktopSession.stats.framesShown", {
        decoded: metrics.decodedFrames,
        displayed: metrics.displayedFrames,
      });
  }
  const routeText = {
    relay: i18n.t("remoteDesktopSession.stats.relay"),
    direct: i18n.t("remoteDesktopSession.stats.direct"),
  };
  return [
    metrics.width && metrics.height ? `${metrics.width}×${metrics.height}` : null,
    metrics.decodedFps !== undefined ? stat("fps", metrics.decodedFps) : null,
    metrics.bitrateKbps !== undefined ? stat("kbps", metrics.bitrateKbps) : null,
    metrics.packetLossPercent !== undefined ? stat("loss", metrics.packetLossPercent) : null,
    metrics.jitterMs !== undefined ? stat("jitter", metrics.jitterMs) : null,
    metrics.jitterBufferDelayMs !== undefined ? stat("buffer", metrics.jitterBufferDelayMs) : null,
    metrics.roundTripTimeMs !== undefined ? stat("roundTrip", metrics.roundTripTimeMs) : null,
    metrics.meanDecodeMs !== undefined ? stat("decode", metrics.meanDecodeMs) : null,
    frames,
    metrics.route ? routeText[metrics.route] : null,
    metrics.codec ? metrics.codec.toUpperCase() : null,
    metrics.decoder ? stat("decoder", metrics.decoder) : null,
    describeAudioMetrics(metrics.audio),
    ...hostEncoderFields(metrics),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** What the host itself reports about its encoder; absent for a host that does not say. */
function hostEncoderFields(metrics: NonNullable<StreamQualityUpdate["metrics"]>): string[] {
  return [
    metrics.encoder ? `host ${metrics.encoder} encoding` : null,
    metrics.hostEncodeMs !== undefined ? `${metrics.hostEncodeMs} ms host encode` : null,
    metrics.hostFps !== undefined ? `${metrics.hostFps} fps host` : null,
  ].filter((field): field is string => field !== null);
}

function desktopWarningText(warning: StreamQualityUpdate["warning"] | undefined): string | null {
  switch (warning) {
    case "packet-loss":
      return i18n.t("remoteDesktopSession.warnings.packetLoss");
    case "high-jitter":
      return i18n.t("remoteDesktopSession.warnings.highJitter");
    case "high-latency":
      return i18n.t("remoteDesktopSession.warnings.highLatency");
    case "slow-decode":
      return i18n.t("remoteDesktopSession.warnings.slowDecode");
    case "host-busy":
      return "The computer is too busy to send full quality.";
    default:
      return null;
  }
}

/**
 * A transient `disconnected` is common on a phone changing network and is not a
 * dead session. The same peer gets a bounded grace period and, if it returns,
 * resumes with its own session; `failed`, a host end, a stop, a revocation or an
 * expired session stay terminal.
 */
const PEER_RECONNECT_GRACE_MS = 8_000;

// The native and legacy session lifecycles share teardown ordering; keep that ordering visible here.
interface DesktopViewerProps {
  serverId: string;
  title: string;
  onStop(): void;
  createNativePeer?: typeof createWebRtcPeer;
  viewerClient?: DaemonClient;
  source?: DesktopSource | null;
  panelInstanceId?: string;
  embedded?: boolean;
  /** The computer's operating system, when known: a Mac pastes with Command. */
  hostPlatform?: string | null;
  onScreenChange?: (screenId: string) => void;
  onRouteChange?: (mode: "native" | "legacy", screenId?: string) => void;
  watch?: DesktopWatch;
}

export function DesktopViewer(props: DesktopViewerProps) {
  // Fresh host/panel state must still await the retiring child's owned session.
  const stopBeforeOpen = useRef<Promise<void>>(Promise.resolve());
  return (
    <DesktopViewerForHost
      key={`${props.serverId}:${props.panelInstanceId ?? ""}`}
      {...props}
      stopBeforeOpen={stopBeforeOpen}
    />
  );
}

interface DesktopViewerForHostProps extends DesktopViewerProps {
  stopBeforeOpen: RefObject<Promise<void>>;
}

// oxlint-disable-next-line eslint(complexity)
function DesktopViewerForHost({
  serverId,
  title,
  onStop,
  createNativePeer,
  viewerClient,
  source,
  panelInstanceId,
  hostPlatform,
  onScreenChange,
  stopBeforeOpen,
  watch,
}: DesktopViewerForHostProps) {
  const runtimeClient = useHostRuntimeClient(serverId);
  const runtimeConnected = useHostRuntimeIsConnected(serverId);
  const client = viewerClient ?? runtimeClient;
  const connected = viewerClient ? viewerClient.isConnected : runtimeConnected;
  // A retained panel keeps this viewer mounted while the person reads Agent. The
  // signal gates audio and input admission; it never reaches the session effect,
  // so hiding cannot reopen or close the stream.
  const panelActive = useRetainedPanelActive();
  const agentReturnScope = useDesktopAgentReturnScope();
  const {
    preference: viewingPreference,
    setFit,
    setZoom,
    setPointerMode,
    setTrackpadSensitivity,
    setShowStats,
    setShowCompactStats,
    setShowWarnings,
    setShowLocalCursor,
    setMuteWhenInactive,
    setAudioQuality,
    setCaptureSystemShortcuts,
    setSwapMouseButtons,
    setReverseScrolling,
    setCapturedMouse,
    setSendPenTouch,
    setPreferModernCodecs,
    setSendGamepad,
    setShowKeyboardTools,
  } = useDesktopViewerViewingPreferences(serverId);
  const compactViewer = useIsCompactFormFactor();
  const {
    showKeyboardTools,
    fit,
    zoom,
    pointerMode,
    showStats,
    showCompactStats,
    showWarnings,
    showLocalCursor,
    muteWhenInactive,
    audioQuality,
  } = viewingPreference;
  // Read when the host's offer is answered, so a change applies to the next connection.
  const audioQualityRef = useRef<RemoteAudioQuality>(audioQuality);
  audioQualityRef.current = audioQuality;
  const inputPreferenceRef = useRef(viewingPreference);
  inputPreferenceRef.current = viewingPreference;
  const [keyboardCaptureDenied, setKeyboardCaptureDenied] = useState(false);
  const toggleKeyboardCapture = useCallback(() => {
    setKeyboardCaptureDenied(false);
    setCaptureSystemShortcuts((value) => !value);
  }, [setCaptureSystemShortcuts]);
  // COMPAT(pointerModes): what this host advertised for this session. Empty means absolute input only.
  const [hostPointerModes, setHostPointerModes] = useState<readonly StreamPointerMode[]>([]);
  const hostPointerModesRef = useRef<readonly StreamPointerMode[]>([]);
  hostPointerModesRef.current = hostPointerModes;
  const capturedMouseController = useRef<ReturnType<typeof attachCapturedMouse> | null>(null);
  const [capturedState, setCapturedState] = useState<CapturedMouseState>({
    armed: false,
    captured: false,
  });
  const capturedMouseChoice = viewingPreference.capturedMouse;
  useEffect(() => {
    capturedMouseController.current?.setEnabled(
      pointerForwarding(
        { capturedMouse: capturedMouseChoice, sendPenTouch: false },
        hostPointerModes,
      ).relative,
    );
  }, [capturedMouseChoice, hostPointerModes]);
  const surface = useRef<View>(null);
  const root = useRef<View>(null);
  const stopOwnedSession = useRef<() => Promise<void>>(async () => {});
  const setInputSuspended = useRef<(suspended: boolean) => void>(() => {});
  // The one place that can hand a key to this viewer's input route; the key bar and the
  // Keyboard tools sheet reach the host only through it.
  const keyboardInput = useRef<ViewerKeyboardInput | null>(null);
  const [fullscreenActive, setFullscreenActive] = useState(false);
  const [showFullscreenHint, setShowFullscreenHint] = useState(false);
  const nativeVideo = useRef<HTMLVideoElement | null>(null);
  const zoomController = useRef<ReturnType<typeof attachDesktopZoom> | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const fitRef = useRef<"cover" | "contain">("contain");
  // New viewers take control; a host that only allows viewing drops this to View only.
  // Opened from a chat to watch an agent, it starts view only.
  const [control, setControl] = useState(!watch);
  const { takeControl, failed: takeControlFailed } = useTakeControlFromAgent(
    serverId,
    watch?.agentId,
  );
  const [controlAllowed, setControlAllowed] = useState(true);
  const {
    preference: qualityPreference,
    requestPreference: requestedQuality,
    ready: qualityReady,
    update: updateQuality,
    saveLiveBitrate,
    getCapturePreference,
    beginCalibration,
  } = useDesktopViewerQualityPreferences(serverId);
  const resolution = savedResolutionPreset(qualityPreference.resolution);
  const bitrate = qualityPreference.bitrateKbps;
  const frameRate = qualityPreference.frameRate;
  const videoPreference = qualityPreference.videoPreference;
  const setResolution = useCallback(
    (value: ResolutionPreset) => {
      if (value === "custom") return;
      const size = value === "native" ? null : resolutionLimits[value];
      updateQuality({ resolution: size ? { width: size[0], height: size[1] } : null });
    },
    [updateQuality],
  );
  const reconnectBitrate = useCallback(
    (value: number | null) => updateQuality({ bitrateKbps: value }),
    [updateQuality],
  );
  const setFrameRate = useCallback(
    (value: number | null) => updateQuality({ frameRate: value }),
    [updateQuality],
  );
  const setVideoPreference = useCallback(
    (value: StreamVideoPreference) => updateQuality({ videoPreference: value }),
    [updateQuality],
  );
  const [supportsFrameRate, setSupportsFrameRate] = useState(false);
  const [supportsMotion, setSupportsMotion] = useState(false);
  const [maxBitrateKbps, setMaxBitrateKbps] = useState<number | null>(null);
  const [qualityUpdate, setQualityUpdate] = useState<StreamQualityUpdate | null>(null);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [audioFeedback, setAudioFeedback] = useState<{ owner: object; message: string } | null>(
    null,
  );
  const audioPlaybackRevision = useRef(0);
  const [hasRemoteAudio, setHasRemoteAudio] = useState(false);
  const [clientActive, setClientActive] = useState(true);
  const muteWhenInactiveRef = useRef(muteWhenInactive);
  const audioEnabledRef = useRef(audioEnabled);
  const clientActiveRef = useRef(clientActive);
  const panelActiveRef = useRef(panelActive);
  muteWhenInactiveRef.current = muteWhenInactive;
  audioEnabledRef.current = audioEnabled;
  clientActiveRef.current = clientActive;
  panelActiveRef.current = panelActive;
  fitRef.current = fit;
  // Switching to Agent gates playback without touching a saved preference: an
  // already-muted stream stays muted on return, and an unmuted one resumes.
  const playbackActive = panelActive && (clientActive || !muteWhenInactive);
  useEffect(() => {
    if (nativeVideo.current) nativeVideo.current.style.objectFit = fit;
  }, [fit]);
  useEffect(() => {
    const update = () =>
      setClientActive(document.visibilityState === "visible" && document.hasFocus());
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    document.addEventListener("visibilitychange", update);
    update();
    return () => {
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  useEffect(() => {
    const video = nativeVideo.current;
    if (video)
      applyLocalStreamPlayback(video, {
        active: playbackActive,
        muted: !audioEnabled,
        volume: 1,
      });
  }, [audioEnabled, playbackActive]);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState(() => i18n.t("remoteDesktopSession.viewer.connecting"));
  const [errorCode, setErrorCode] = useState("");
  const [live, setLive] = useState(false);
  const [inputProtected, setInputProtected] = useState(false);
  const { t: tElevated } = useTranslation();
  const elevatedRef = useRef<ReturnType<typeof createDesktopViewerElevated>>(null);
  const [elevatedStatus, setElevatedStatus] = useState<ElevatedInputStatus | null>(null);
  const [lockPicture, setLockPicture] = useState<ElevatedScreenPicture | null>(null);
  const lockModeRef = useRef(false);
  const serviceLockRef = useRef<(unlocked: boolean) => void>(() => {});
  // True only after the host answered the gamepad probe; the Settings item shows then.
  const gamepadRef = useRef<GamepadController | null>(null);
  const [gamepadSupported, setGamepadSupported] = useState(false);
  const toggleGamepad = useCallback(
    () => setSendGamepad(!inputPreferenceRef.current.sendGamepad),
    [setSendGamepad],
  );
  useEffect(() => {
    // A toggled setting takes effect at once: turning it off lifts every held button.
    gamepadRef.current?.refresh();
  }, [viewingPreference.sendGamepad, clientActive, panelActive]);
  const [clipboardMessage, setClipboardMessage] = useState("");
  const [protocol, setProtocol] = useState<"native" | "rdp" | "vnc" | null>(null);
  const [nativeSessionId, setNativeSessionId] = useState<string | null>(null);
  const [nativeClipboardAvailable, setNativeClipboardAvailable] = useState(false);
  const [nativeClipboardSyncAvailable, setNativeClipboardSyncAvailable] = useState(false);
  const [liveBitrateSupported, setLiveBitrateSupported] = useState(false);
  const diagnostics = useRef<{ owner: object; recorder: DesktopDiagnosticRecorder } | null>(null);
  const nativeSessionOwner = useRef<{
    owner: object;
    client: DaemonClient;
    sessionId: string;
  } | null>(null);
  const reportSessionOwner = useRef<{
    owner: object;
    client: DaemonClient;
    protocol: "native" | "rdp" | "vnc";
    ended: boolean;
  } | null>(null);
  const qualityOwner = useRef<object | null>(null);
  const pointerController = useRef<ReturnType<typeof attachDesktopPointerInput> | null>(null);
  const { settings: deviceSettings } = useAppSettings();
  // The one-surface keyboard points through the trackpad's own contacts, so while it is on the
  // pointer is in trackpad mode. The saved choice is not touched; with the switch off nothing changes.
  const oneSurface = deviceSettings.remoteDesktopOneSurfaceKeyboard && control;
  const pointerModeRef = useRef(oneSurface ? "trackpad" : pointerMode);
  pointerModeRef.current = oneSurface ? "trackpad" : pointerMode;
  const [draggingOwner, setDraggingOwner] = useState<object | null>(null);
  const [screens, setScreens] = useState<StreamDesktopScreen[]>([]);
  // Read per input event by elevated input: one display is the whole virtual screen.
  const screensRef = useRef(screens);
  screensRef.current = screens;
  const [displaySettingsOpen, setDisplaySettingsOpen] = useState(false);
  const openDisplaySettings = useCallback(() => setDisplaySettingsOpen(true), []);
  const closeDisplaySettings = useCallback(() => setDisplaySettingsOpen(false), []);
  const [screenSelection, setScreenSelection] = useState<{ serverId: string; id: string } | null>(
    null,
  );
  const [routeSelection, _setRouteSelection] = useState<{
    serverId: string;
    mode: "native" | "legacy";
  } | null>(null);
  const screenId = screenSelection?.serverId === serverId ? screenSelection.id : source?.id;
  const mode = routeSelection?.serverId === serverId ? routeSelection.mode : undefined;
  const selectedDisplay =
    screens.find((screen) => screen.id === screenId) ??
    (screenId === undefined ? screens[0] : undefined);
  const agentReturn = useDesktopAgentReturnAction(
    serverId,
    agentReturnScope,
    JSON.stringify([panelInstanceId, source, screenId, mode]),
  );
  const viewingKey = `whole-desktop:${serverId}:${panelInstanceId ?? "default"}`;
  const effectOwner = useMemo(
    () => ({
      client,
      connected,
      serverId,
      title,
      attempt,
      control,
      screenId,
      mode,
      createNativePeer,
      viewingKey,
      requestedQuality,
      qualityReady,
    }),
    [
      client,
      connected,
      serverId,
      title,
      attempt,
      control,
      screenId,
      mode,
      createNativePeer,
      viewingKey,
      requestedQuality,
      qualityReady,
    ],
  );
  const currentEffectOwner = useRef(effectOwner);
  currentEffectOwner.current = effectOwner;
  const trackpadDragging = draggingOwner === effectOwner;
  const keyboardCaptureAllowed = useRef(false);
  keyboardCaptureAllowed.current =
    viewingPreference.captureSystemShortcuts &&
    control &&
    live &&
    connected &&
    panelActive &&
    clientActive;
  const keyboardCapture = useRef<ReturnType<typeof attachDesktopKeyboardCapture> | null>(null);
  useEffect(() => {
    const element = root.current as unknown as HTMLElement | null;
    const keyboard = desktopKeyboardLock();
    if (!element || !keyboard) return;
    const owner = attachDesktopKeyboardCapture(
      element,
      keyboard,
      () => keyboardCaptureAllowed.current,
      () => setKeyboardCaptureDenied(true),
      () => setKeyboardCaptureDenied(false),
    );
    keyboardCapture.current = owner;
    return () => {
      keyboardCaptureAllowed.current = false;
      owner.detach();
      if (keyboardCapture.current === owner) keyboardCapture.current = null;
    };
  }, []);
  useEffect(() => {
    keyboardCapture.current?.update();
  }, [
    viewingPreference.captureSystemShortcuts,
    control,
    live,
    connected,
    panelActive,
    clientActive,
  ]);

  useEffect(() => {
    let hintTimer: number | undefined;
    const update = () => {
      const active = document.fullscreenElement === (root.current as unknown as HTMLElement);
      setFullscreenActive(active);
      setShowFullscreenHint(active);
      window.clearTimeout(hintTimer);
      if (active) hintTimer = window.setTimeout(() => setShowFullscreenHint(false), 3000);
    };
    document.addEventListener("fullscreenchange", update);
    return () => {
      document.removeEventListener("fullscreenchange", update);
      window.clearTimeout(hintTimer);
    };
  }, []);

  useEffect(() => {
    // The host's cursor is already part of the desktop image. Keep the local
    // pointer available for setup/recovery and hide it only over a live fullscreen viewer.
    const cursor = fullscreenActive && live && !showLocalCursor ? "none" : "default";
    const node = root.current as unknown as HTMLElement | null;
    if (node) node.style.cursor = cursor;
    if (nativeVideo.current) nativeVideo.current.style.cursor = cursor;
  }, [fullscreenActive, live, showLocalCursor]);

  useEffect(() => {
    const node = surface.current as unknown as HTMLElement | null;
    if (!qualityReady) {
      setState(i18n.t("remoteDesktopSession.viewer.loadingPreferences"));
      setLive(false);
      return;
    }
    if (!client || !connected || !node) {
      setState(i18n.t("remoteDesktopSession.viewer.reconnecting"));
      setLive(false);
      return;
    }
    let disposed = false;
    let terminal = false;
    let mediaConnected = true;
    let sessionId: string | undefined;
    let activeProtocol: "native" | "rdp" | "vnc" | null = null;
    let offData = () => {};
    let offEnd = () => {};
    let cleanupDisplay = () => {};
    let stopQuality = () => {};
    let calibration: DesktopQualityCalibration | null = null;
    let nativePlaybackReady = false;
    let signalQueue = Promise.resolve();
    let startPromise: Promise<void> | null = null;
    let stopPromise: Promise<void> | null = null;
    let failedSessionStop: Promise<unknown> = Promise.resolve();
    const mediaAttempt = ++nextDesktopMediaAttempt;
    const recorder = createDesktopDiagnosticRecorder();
    diagnostics.current = { owner: effectOwner, recorder };
    const mediaPhase = (
      phase: DesktopMediaPhase,
      details?: { code?: string; reason?: string; width?: number; height?: number },
    ) => {
      recorder.record(phase);
      recordDesktopMediaPhase(mediaAttempt, phase, details);
    };
    const priorStop = stopBeforeOpen.current;
    const stopSession = (): Promise<void> => {
      if (stopPromise) return stopPromise;
      disposed = true;
      if (nativeSessionOwner.current?.owner === effectOwner) nativeSessionOwner.current = null;
      if (keyboardInput.current?.owner === effectOwner) keyboardInput.current = null;
      if (reportSessionOwner.current?.owner === effectOwner)
        reportSessionOwner.current.ended = true;
      if (qualityOwner.current === effectOwner) qualityOwner.current = null;
      offData();
      offEnd();
      cleanupDisplay();
      stopQuality();
      calibration?.dispose();
      setQualityUpdate(null);
      setNativeSessionId(null);
      setNativeClipboardAvailable(false);
      setNativeClipboardSyncAvailable(false);
      setHasRemoteAudio(false);
      setAudioEnabled(false);
      useRemoteViewingStatus.getState().stop(viewingKey);
      stopPromise = (async () => {
        await startPromise;
        await failedSessionStop;
        const id = sessionId;
        sessionId = undefined;
        if (id) await client.stopDesktopSession(id).catch(() => {});
      })();
      return stopPromise;
    };
    stopOwnedSession.current = stopSession;
    setState("Connecting…");
    setLive(false);
    setInputProtected(false);
    setErrorCode("");
    setProtocol(null);
    setNativeSessionId(null);
    setLiveBitrateSupported(false);
    setNativeClipboardAvailable(false);
    setNativeClipboardSyncAvailable(false);
    setScreens([]);
    const fail = (code: string) => {
      if (disposed || terminal || currentEffectOwner.current !== effectOwner) return;
      terminal = true;
      calibration?.dispose();
      if (nativeSessionOwner.current?.owner === effectOwner) nativeSessionOwner.current = null;
      if (keyboardInput.current?.owner === effectOwner) keyboardInput.current = null;
      if (reportSessionOwner.current?.owner === effectOwner)
        reportSessionOwner.current.ended = true;
      setNativeSessionId(null);
      setNativeClipboardAvailable(false);
      setNativeClipboardSyncAvailable(false);
      if (activeProtocol === "native")
        mediaPhase("viewer-failed", {
          code: StreamDenialCodeSchema.safeParse(code).success ? code : "STREAM_UNAVAILABLE",
        });
      setLive(false);
      setErrorCode(code);
      setState(desktopErrorMessage(code, activeProtocol));
      // STREAM_ACCESS_DENIED is also how the host says the Free remote viewing time is
      // used up. Replace its generic text only when the allowance is shown to be why.
      if (code === "STREAM_ACCESS_DENIED")
        void showAllowanceDenial(serverId, code, () => !disposed, setState);
      if (sessionId) {
        const id = sessionId;
        sessionId = undefined;
        failedSessionStop = client.stopDesktopSession(id).catch(() => {});
      }
      offData();
      offEnd();
      offData = () => {};
      offEnd = () => {};
      cleanupDisplay();
      cleanupDisplay = () => {};
      useRemoteViewingStatus.getState().stop(viewingKey);
    };
    // Session authorization, transport, and owned cleanup must remain in one ordered transaction.
    // oxlint-disable-next-line eslint(complexity)
    const start = async () => {
      await priorStop;
      if (disposed || currentEffectOwner.current !== effectOwner) return;
      const status = await client.getDesktopStatus();
      if (disposed || currentEffectOwner.current !== effectOwner) return;
      const canControl = status.availability.grant !== "desktop-view";
      setControlAllowed(canControl);
      if (control && !canControl) {
        setControl(false);
        return;
      }
      setMaxBitrateKbps(status.availability.quality?.maxBitrateKbps ?? null);
      setSupportsFrameRate(status.availability.quality?.maxFrameRate === 120);
      setSupportsMotion(
        mode !== "legacy" &&
          status.availability.quality?.videoPreferences?.includes("motion") === true,
      );
      setScreens(status.availability.screens ?? []);
      if (screenId && !status.availability.screens?.some((screen) => screen.id === screenId)) {
        fail("STREAM_UNAVAILABLE");
        return;
      }
      if (mode !== "legacy" && status.availability.protocol === "native") {
        const chosen = screenId
          ? status.availability.screens?.find((screen) => screen.id === screenId)
          : status.availability.screens?.[0];
        calibration = beginCalibration(
          chosen,
          status.availability.quality,
          () =>
            !disposed &&
            !terminal &&
            currentEffectOwner.current === effectOwner &&
            panelActiveRef.current &&
            clientActiveRef.current &&
            document.visibilityState === "visible" &&
            nativePlaybackReady,
        );
      }
      const response = await client.openDesktopSession({
        grant: control ? "desktop-control" : "desktop-view",
        ...(screenId !== undefined ? { screenId } : {}),
        mode,
        ...(mode !== "legacy"
          ? desktopQualityRequest(
              calibration?.preference ?? getCapturePreference(),
              status.availability.quality,
            )
          : {}),
        ...(mode !== "legacy" && status.availability.systemAudio === true
          ? { systemAudio: true }
          : {}),
        ...(mode !== "legacy" && control && status.availability.directInput === true
          ? { directInput: true as const }
          : {}),
      });
      if (response.result.status !== "opened") {
        fail(response.result.code);
        return;
      }
      const session = response.result.session;
      if (disposed || currentEffectOwner.current !== effectOwner) {
        sessionId = session.sessionId;
        return;
      }
      sessionId = session.sessionId;
      activeProtocol = session.protocol;
      reportSessionOwner.current = {
        owner: effectOwner,
        client,
        protocol: session.protocol,
        ended: false,
      };
      if (session.protocol === "native") mediaPhase("session-opened");
      setProtocol(session.protocol);
      if (session.protocol === "native") {
        nativeSessionOwner.current = { owner: effectOwner, client, sessionId: session.sessionId };
        // Relative mouse, pen and touch ride the direct input channel only; without it the host is
        // never sent them and keeps absolute input.
        const modes = sessionPointerModes({
          control,
          directInput: session.directInput === true,
          advertised: status.availability.pointerModes,
        });
        hostPointerModesRef.current = modes;
        setHostPointerModes(modes);
        setLiveBitrateSupported(session.liveBitrateUpdate === true);
        setNativeSessionId(session.sessionId);
        setNativeClipboardAvailable(session.nativeClipboard === true);
        setNativeClipboardSyncAvailable(
          session.nativeClipboard === true && session.nativeClipboardSync === true,
        );
        const video = document.createElement("video");
        video.autoplay = true;
        video.muted = true;
        video.playsInline = true;
        video.tabIndex = 0;
        video.setAttribute("aria-label", `${title} remote desktop`);
        video.style.cssText = `width:100%;height:100%;object-fit:${fitRef.current};background:#000;cursor:default;user-select:none`;
        let firstFrameTimer: ReturnType<typeof setTimeout> | undefined;
        let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
        let decodedFrame = false;
        let playResolved = false;
        let playbackGeneration = 0;
        let liveReported = false;
        let recovering = false;
        let attachedStream: MediaStream | null = null;
        const inputDetachers: Array<() => void> = [];
        let retiringInput = false;
        // Both owners release held keys and buttons when detached, so input
        // stops reaching the host before the transport is unusable.
        const suspendInput = () => {
          pointerController.current = null;
          setDraggingOwner(null);
          retiringInput = true;
          try {
            for (const detach of inputDetachers.splice(0)) detach();
          } finally {
            retiringInput = false;
          }
        };
        const clearReconnectTimer = () => {
          if (reconnectTimer === undefined) return;
          clearTimeout(reconnectTimer);
          reconnectTimer = undefined;
        };
        const showReconnecting = () => {
          suspendInput();
          liveReported = false;
          nativePlaybackReady = false;
          setState("Reconnecting…");
          setLive(false);
          useRemoteViewingStatus.getState().stop(viewingKey);
        };
        const markLiveIfReady = () => {
          if (
            disposed ||
            terminal ||
            currentEffectOwner.current !== effectOwner ||
            liveReported ||
            !mediaConnected ||
            !decodedFrame ||
            !playResolved
          )
            return;
          liveReported = true;
          nativePlaybackReady = true;
          calibration?.start();
          attachInput();
          clearTimeout(firstFrameTimer);
          setState("Live");
          setLive(true);
          useRemoteViewingStatus
            .getState()
            .start({ serverId: viewingKey, label: `${title} desktop`, role: "viewer" });
        };
        const onDecodedFrame = () => {
          if (
            disposed ||
            terminal ||
            decodedFrame ||
            video.videoWidth <= 0 ||
            video.videoHeight <= 0
          )
            return;
          decodedFrame = true;
          mediaPhase("decoded-frame", {
            width: Math.min(video.videoWidth, 16384),
            height: Math.min(video.videoHeight, 16384),
          });
          markLiveIfReady();
        };
        const onVideoError = () => {
          if (disposed || terminal) return;
          mediaPhase("video-error");
          fail("STREAM_UNAVAILABLE");
        };
        video.addEventListener("loadeddata", onDecodedFrame);
        video.addEventListener("resize", onDecodedFrame);
        video.addEventListener("error", onVideoError);
        nativeVideo.current = video;
        node.appendChild(video);
        zoomController.current = attachDesktopZoom(
          video,
          setZoom,
          // A pinch is the computer's own touch gesture while fingers are sent as touch.
          () =>
            pointerModeRef.current === "direct" &&
            pointerForwarding(inputPreferenceRef.current, hostPointerModesRef.current).touch,
        );
        zoomController.current.setScale(zoomRef.current);
        const peer: RemotePeer | null = (createNativePeer ?? createWebRtcPeer)(
          session.iceServers ?? [],
          { preferModernCodecs: inputPreferenceRef.current.preferModernCodecs },
        );
        if (!peer) {
          zoomController.current?.dispose();
          zoomController.current = null;
          video.remove();
          fail("STREAM_UNAVAILABLE");
          return;
        }
        // Browser viewers never get this (no desktop key bridge). It stays dormant
        // until the host reports a protected window.
        let sendingFallback = false;
        const elevatedBridge = getDesktopHost()?.elevatedViewer;
        const elevated = createDesktopViewerElevated({
          keys: elevatedBridge ? createDesktopElevatedKeyStore(elevatedBridge) : null,
          peer,
          directInput: session.directInput === true,
          computerId: serverId,
          pointerCoversScreen: () => screensRef.current.length === 1,
          onScreen: (picture) => {
            if (!disposed && currentEffectOwner.current === effectOwner) setLockPicture(picture);
          },
          onServiceLock: (unlocked) => serviceLockRef.current(unlocked),
          redeliver: (events) => {
            sendingFallback = true;
            try {
              for (const event of events) routeInput(event);
            } finally {
              sendingFallback = false;
            }
          },
        });
        elevatedRef.current = elevated;
        const offElevated = elevated?.onChange((next) => {
          if (!disposed && currentEffectOwner.current === effectOwner) setElevatedStatus(next);
        });
        const gamepad = createDesktopViewerGamepad({
          peer,
          directInput: session.directInput === true,
          enabled: () => inputPreferenceRef.current.sendGamepad,
          admitted: () =>
            !disposed &&
            !terminal &&
            currentEffectOwner.current === effectOwner &&
            clientActiveRef.current &&
            panelActiveRef.current &&
            document.visibilityState === "visible" &&
            liveReported &&
            mediaConnected,
        });
        gamepadRef.current = gamepad;
        const offGamepad = gamepad?.onSupportChange((value) => {
          if (!disposed && currentEffectOwner.current === effectOwner) setGamepadSupported(value);
        });
        gamepad?.start();
        peer.setInputProtectedHandler?.((value) => {
          if (!disposed && currentEffectOwner.current === effectOwner) {
            setInputProtected(value);
            elevated?.setProtected(value);
          }
        });
        // A hidden document is neither measuring nor recovering. Polling then
        // costs nothing and cannot spend the session's recovery budget; the
        // monitors keep their state, so a return to view resumes the same
        // session instead of starting a new one.
        const readStatsWhenVisible = async (): Promise<readonly unknown[]> => {
          if (
            disposed ||
            terminal ||
            document.visibilityState !== "visible" ||
            !clientActiveRef.current ||
            !panelActiveRef.current ||
            !mediaConnected
          )
            return [];
          return (await peer.getStats?.()) ?? [];
        };
        stopQuality = startStreamQualityMonitor({
          readStats: readStatsWhenVisible,
          onUpdate: (update) => {
            if (!disposed && currentEffectOwner.current === effectOwner) {
              qualityOwner.current = effectOwner;
              setQualityUpdate(update);
              calibration?.start();
              calibration?.observe(update.metrics ?? null);
            }
          },
        });
        // Playback that stops making progress while media keeps arriving is
        // recovered by re-attaching the stream this viewer already owns. The
        // host session, its capture window and its peer are never restarted.
        const stopFreshness = startPlaybackFreshnessMonitor({
          readStats: readStatsWhenVisible,
          canRecover: () =>
            !disposed &&
            !terminal &&
            connected &&
            mediaConnected &&
            clientActiveRef.current &&
            panelActiveRef.current &&
            session.sessionId === sessionId &&
            document.visibilityState === "visible",
          reattach: async () => {
            const stream = attachedStream;
            if (disposed || terminal || !stream) return;
            mediaPhase("playback-recovering");
            showReconnecting();
            // Re-prime the decoder from the same MediaStream. A different
            // stream object would restart capture, which is not this decision.
            video.srcObject = null;
            video.srcObject = stream;
            await video.play().catch(() => {});
          },
          onState: (update) => {
            if (disposed || terminal) return;
            if (update.status === "recovering") {
              recovering = true;
              return;
            }
            if (!recovering) return;
            if (update.status === "exhausted") {
              recovering = false;
              mediaPhase("playback-exhausted");
              fail("STREAM_UNAVAILABLE");
              return;
            }
            if (
              update.status === "fresh" &&
              update.reason === "advancing" &&
              mediaConnected &&
              clientActiveRef.current &&
              panelActiveRef.current &&
              document.visibilityState === "visible"
            ) {
              recovering = false;
              mediaPhase("playback-recovered");
              liveReported = false;
              attachInput();
              markLiveIfReady();
            }
          },
        });
        const mapInput = createDesktopInputMapper(() => inputPreferenceRef.current);
        const routeInput = createDesktopInputRoute({
          elevated: (event) => !sendingFallback && elevated?.take(event) === true,
          direct: (event) =>
            session.directInput === true && peer.sendInput?.(JSON.stringify(event)) === true,
          relay: (event) => client.sendDesktopNativeInput(session.sessionId, event),
        });
        // Locked: typing may be a password, so only the elevated service may take it.
        const deliverInput = (
          event: Parameters<typeof client.sendDesktopNativeInput>[1],
          release: boolean,
        ) => {
          if (lockModeRef.current && !release) elevated?.take(event);
          else routeInput(event);
        };
        const sendNativeInput = (event: Parameters<typeof client.sendDesktopNativeInput>[1]) => {
          const ownedRelease =
            retiringInput &&
            (event.kind === "key" || event.kind === "pointer" || event.kind === "pointer-relative"
              ? event.down === false
              : event.kind === "pen"
                ? event.phase === "up" || event.phase === "cancel" || event.phase === "leave"
                : event.kind === "touch"
                  ? event.phase === "up" || event.phase === "cancel"
                  : false);
          // A hidden panel refuses new input. Releases the viewer itself still owns
          // pass through the detach owner, so nothing is left held on the host.
          if (
            !ownedRelease &&
            (!panelActiveRef.current ||
              disposed ||
              terminal ||
              currentEffectOwner.current !== effectOwner ||
              !liveReported ||
              !mediaConnected ||
              inputDetachers.length === 0)
          )
            return;
          deliverInput(mapInput(event), Boolean(ownedRelease));
        };
        const keyInputAdmitted = () =>
          !disposed &&
          !terminal &&
          currentEffectOwner.current === effectOwner &&
          panelActiveRef.current &&
          liveReported &&
          mediaConnected &&
          inputDetachers.length > 0;
        keyboardInput.current = createViewerKeyboardInput({
          owner: effectOwner,
          generation: `${serverId}:${session.sessionId}`,
          admitted: keyInputAdmitted,
          route: sendNativeInput,
        });
        const attachInput = () => {
          if (
            disposed ||
            terminal ||
            currentEffectOwner.current !== effectOwner ||
            !control ||
            !liveReported ||
            !mediaConnected ||
            !panelActiveRef.current ||
            inputDetachers.length > 0
          )
            return;
          const inputLive = () =>
            !disposed &&
            !terminal &&
            currentEffectOwner.current === effectOwner &&
            control &&
            liveReported &&
            mediaConnected &&
            panelActiveRef.current &&
            clientActiveRef.current &&
            !document.hidden;
          // Registered before the absolute pointer path, so a pointer they claim never also reaches
          // it. The captured mouse and the pen and touch capture each stand down on their own.
          const captured = attachCapturedMouse({
            element: video as unknown as LockableElement,
            send: sendNativeInput,
            active: inputLive,
            scale: () => remoteScale(video, fitRef.current),
            onChange: (next) => {
              if (!disposed && currentEffectOwner.current === effectOwner) setCapturedState(next);
            },
          });
          captured.setEnabled(
            pointerForwarding(inputPreferenceRef.current, hostPointerModesRef.current).relative,
          );
          capturedMouseController.current = captured;
          const penTouch = attachPenTouchInput({
            element: video,
            send: sendNativeInput,
            active: inputLive,
            modes: () => {
              const forwarding = pointerForwarding(
                inputPreferenceRef.current,
                hostPointerModesRef.current,
              );
              return { pen: forwarding.pen, touch: forwarding.touch };
            },
            touchMode: () => pointerModeRef.current,
            getFit: () => fitRef.current,
          });
          inputDetachers.push(
            () => {
              captured.detach();
              if (capturedMouseController.current === captured)
                capturedMouseController.current = null;
              setCapturedState({ armed: false, captured: false });
            },
            () => penTouch.detach(),
          );
          const pointer = attachDesktopPointerInput(
            video,
            sendNativeInput,
            () => fitRef.current,
            () =>
              !disposed &&
              !terminal &&
              currentEffectOwner.current === effectOwner &&
              liveReported &&
              mediaConnected &&
              panelActiveRef.current,
            {
              captureClicks: () =>
                !disposed &&
                !terminal &&
                currentEffectOwner.current === effectOwner &&
                control &&
                liveReported &&
                mediaConnected &&
                panelActiveRef.current &&
                clientActiveRef.current &&
                inputPreferenceRef.current.captureSystemShortcuts &&
                document.fullscreenElement === (root.current as unknown as HTMLElement | null) &&
                !document.hidden &&
                document.hasFocus(),
            },
          );
          pointer.setMode(pointerModeRef.current);
          pointer.setSensitivity(
            trackpadSensitivityScale(inputPreferenceRef.current.trackpadSensitivity),
          );
          pointerController.current = pointer;
          inputDetachers.push(
            () => {
              pointer.detach();
              if (pointerController.current === pointer) pointerController.current = null;
            },
            attachKeyboardInput(video, sendNativeInput),
          );
        };
        const detachInput = suspendInput;
        // Navigation hides this viewer without ending its session: the existing
        // detach owner releases held keys and buttons, and reattaching resumes the
        // same session rather than reopening one.
        setInputSuspended.current = (suspended) => {
          if (suspended) {
            suspendInput();
            return;
          }
          attachInput();
        };
        attachInput();
        let reportedFirstCandidate = false;
        offData = client.on("stream.desktop.signal", (message) => {
          if (disposed || terminal || message.payload.sessionId !== session.sessionId) return;
          const signalKind = message.payload.signal.kind;
          const reportSignal = signalKind !== "candidate" || !reportedFirstCandidate;
          if (signalKind === "candidate") reportedFirstCandidate = true;
          if (reportSignal) mediaPhase("signal-received", { reason: signalKind });
          signalQueue = signalQueue
            .then(() =>
              applyRemoteSignal(peer, message.payload.signal, {
                audioQuality: audioQualityRef.current,
              }),
            )
            .then((answer) => {
              if (!disposed && !terminal && reportSignal)
                mediaPhase("signal-applied", { reason: signalKind });
              if (answer && !disposed && !terminal)
                client.sendDesktopSignal(session.sessionId, answer);
              return undefined;
            })
            .catch(() => {
              if (disposed || terminal) return;
              mediaPhase("signal-failed", { reason: message.payload.signal.kind });
              fail("STREAM_UNAVAILABLE");
            });
        });
        offEnd = client.on("stream.desktop.ended", (message) => {
          if (!disposed && !terminal && message.payload.sessionId === session.sessionId) {
            mediaPhase("host-ended", {
              code: StreamDenialCodeSchema.safeParse(message.payload.code).success
                ? message.payload.code
                : "STREAM_UNAVAILABLE",
            });
            fail(message.payload.code);
          }
        });
        peer.setIceCandidateHandler(({ candidate }) => {
          if (candidate && !disposed && !terminal)
            client.sendDesktopSignal(session.sessionId, toStreamCandidate(candidate));
        });
        peer.setConnectionStateHandler?.((next) => {
          if (disposed || terminal) return;
          if (next === "connected") {
            mediaConnected = true;
            clearReconnectTimer();
            mediaPhase("peer-connected");
            // The same peer resumes: no host restart, no new session, no input
            // re-grant. Only re-attach input once the transport is back.
            if (!recovering) {
              liveReported = false;
              attachInput();
              markLiveIfReady();
            }
            return;
          }
          if (next === "disconnected") {
            mediaConnected = false;
            mediaPhase("peer-disconnected");
            showReconnecting();
            if (reconnectTimer !== undefined) return;
            reconnectTimer = setTimeout(() => {
              reconnectTimer = undefined;
              if (disposed || terminal) return;
              mediaPhase("peer-grace-expired");
              fail("STREAM_UNAVAILABLE");
            }, PEER_RECONNECT_GRACE_MS);
            return;
          }
          if (next === "failed") {
            mediaConnected = false;
            mediaPhase("peer-failed");
            clearReconnectTimer();
            fail("STREAM_UNAVAILABLE");
          }
        });
        peer.setTrackHandler(({ streams }) => {
          if (disposed || terminal) return;
          if (!streams[0]) {
            mediaPhase("track-empty");
            return;
          }
          const incomingStream = streams[0] as MediaStream;
          const streamChanged =
            video.srcObject !== incomingStream &&
            !(video.srcObject instanceof MediaStream && video.srcObject.id === incomingStream.id);
          // Audio and video emit separate track events for the same stream. Reassigning
          // srcObject interrupts a pending play(), even when the stream is identical.
          mediaPhase("track-received");
          if (streamChanged) video.srcObject = incomingStream;
          attachedStream = incomingStream;
          for (const track of incomingStream.getAudioTracks())
            track.addEventListener(
              "ended",
              () => {
                if (disposed || terminal) return;
                setHasRemoteAudio(false);
                setAudioEnabled(false);
              },
              { once: true },
            );
          const playback = applyLocalStreamPlayback(video, {
            active:
              panelActiveRef.current && (clientActiveRef.current || !muteWhenInactiveRef.current),
            muted: !audioEnabledRef.current,
            volume: 1,
          });
          setHasRemoteAudio(playback.hasAudio);
          if (!streamChanged) return;
          const generation = ++playbackGeneration;
          decodedFrame = false;
          playResolved = false;
          clearTimeout(firstFrameTimer);
          firstFrameTimer = setTimeout(() => {
            if (disposed || terminal || (decodedFrame && playResolved)) return;
            mediaPhase("playback-timeout");
            fail("STREAM_UNAVAILABLE");
          }, 20_000);
          void video.play().then(
            () => {
              if (!disposed && !terminal && generation === playbackGeneration) {
                playResolved = true;
                mediaPhase("play-resolved");
                onDecodedFrame();
                markLiveIfReady();
              }
              return;
            },
            (error: unknown) => {
              if (disposed || terminal || generation !== playbackGeneration) return;
              mediaPhase("play-rejected", { reason: playbackRejectionReason(error) });
              fail("STREAM_UNAVAILABLE");
            },
          );
        });
        cleanupDisplay = () => {
          clearTimeout(firstFrameTimer);
          clearReconnectTimer();
          video.removeEventListener("loadeddata", onDecodedFrame);
          video.removeEventListener("resize", onDecodedFrame);
          video.removeEventListener("error", onVideoError);
          zoomController.current?.dispose();
          zoomController.current = null;
          stopQuality();
          stopFreshness();
          detachInput();
          attachedStream = null;
          offElevated?.();
          offGamepad?.();
          gamepad?.stop();
          if (gamepadRef.current === gamepad) gamepadRef.current = null;
          setGamepadSupported(false);
          elevated?.dispose();
          if (elevatedRef.current === elevated) elevatedRef.current = null;
          setElevatedStatus(null);
          setLockPicture(null);
          peer.close();
          video.srcObject = null;
          video.remove();
          if (nativeVideo.current === video) nativeVideo.current = null;
        };
        client.connectDesktopSession(session.sessionId, session.transport!);
        video.focus();
        return;
      }
      // The external RDP/VNC gateway is not ported: only the native stream opens.
      fail("STREAM_UNAVAILABLE");
    };
    startPromise = start().catch(() => fail("STREAM_UNAVAILABLE"));
    return () => {
      if (stopOwnedSession.current === stopSession) stopOwnedSession.current = async () => {};
      setInputSuspended.current = () => {};
      stopBeforeOpen.current = stopSession();
    };
  }, [
    client,
    connected,
    serverId,
    title,
    attempt,
    control,
    screenId,
    mode,
    createNativePeer,
    viewingKey,
    requestedQuality,
    getCapturePreference,
    beginCalibration,
    qualityReady,
    effectOwner,
    stopBeforeOpen,
    setZoom,
  ]);

  // Hiding the retained panel suspends input admission through the existing
  // detach owner. It runs after the session effect so a viewer that mounts hidden
  // is suspended once its input exists, and it never reopens the session.
  useEffect(() => {
    setInputSuspended.current(!panelActive);
  }, [panelActive]);

  const voiceContextAgent = useViewerAgentContext(serverId, watch?.agentId, agentReturn.target);
  const returnToAgent = useCallback(() => {
    // A retained but hidden viewer, and a viewer that has already unmounted, must
    // not move the person out of the tab they are now reading.
    if (!panelActiveRef.current || !root.current) return false;
    // Full screen uses Esc first; the restored chrome keeps this same callback.
    return agentReturn.returnToAgent();
  }, [agentReturn]);

  const actionScopeKey = JSON.stringify([
    serverId,
    panelInstanceId,
    agentReturnScope,
    source,
    panelActive,
    attempt,
    control,
    screenId,
    mode,
    resolution,
    bitrate,
    frameRate,
    videoPreference,
  ]);
  const actionScope = useRef({ key: actionScopeKey, client });
  if (actionScope.current.key !== actionScopeKey || actionScope.current.client !== client)
    actionScope.current = { key: actionScopeKey, client };
  const ownedScope = actionScope.current;
  const ownsNativeSession =
    nativeSessionOwner.current?.owner === effectOwner &&
    nativeSessionOwner.current.client === client &&
    nativeSessionOwner.current.sessionId === nativeSessionId;
  const focusAdmission = useRef(false);
  focusAdmission.current = Boolean(
    ownsNativeSession && protocol === "native" && live && panelActive && clientActive && connected,
  );
  useEffect(() => {
    if (!nativeSessionId || !client) return;
    return registerDesktopFocusView({
      serverId,
      workspaceId: agentReturnScope?.workspaceId,
      title,
      available: () =>
        focusAdmission.current &&
        client.isConnected &&
        nativeSessionOwner.current?.sessionId === nativeSessionId,
      focus: (args) => {
        const scale = zoomController.current?.focusRegion(
          args.region ?? { x: 0, y: 0, width: 1, height: 1 },
        );
        if (scale == null) throw new Error("Desktop video is not ready.");
        return { scale };
      },
    });
  }, [serverId, title, agentReturnScope?.workspaceId, nativeSessionId, client]);
  // A Windows lock screen is shown and typed into through the elevated service, so the
  // viewer has to know about the lock while the session is still open.
  const lockScreen = useLockScreen({
    client,
    enabled: control && hostPlatform === "windows" && panelActive && clientActive && connected,
  });
  // While it is, the lock screen covers the stream and takes all input, and the clipboard
  // is left alone: it must not carry a password either way.
  // A panel that is not on screen stops looking, which frees the service for another viewer.
  const lockMode = control && hostPlatform === "windows" && panelActive && lockScreen.covered;
  useEffect(() => {
    serviceLockRef.current = lockScreen.serviceReported;
    lockModeRef.current = lockMode;
    elevatedRef.current?.setLocked(lockMode);
  }, [lockMode, live, lockScreen.serviceReported]);
  const requestLockAccess = useCallback(() => elevatedRef.current?.requestAccess(), []);
  const sendLockScreen = useCallback((event: StreamInputEvent, madeOn: number | undefined) => {
    elevatedRef.current?.take(event, madeOn);
  }, []);
  const nativeClipboard = useDesktopClipboard(
    client && nativeSessionId && protocol === "native"
      ? {
          client,
          sessionId: nativeSessionId,
          scope: effectOwner,
          allowed:
            ownsNativeSession &&
            nativeClipboardAvailable &&
            !lockMode &&
            live &&
            panelActive &&
            clientActive &&
            connected,
          control,
        }
      : null,
    webClipboard,
  );
  const clipboardSync = useClipboardAutoSync(
    client && nativeSessionId && protocol === "native"
      ? {
          client,
          sessionId: nativeSessionId,
          scope: effectOwner,
          allowed:
            ownsNativeSession &&
            nativeClipboardAvailable &&
            nativeClipboardSyncAvailable &&
            !lockMode &&
            live &&
            panelActive &&
            connected,
          control,
          focused: panelActive && clientActive,
        }
      : null,
    webClipboard,
    nativeClipboard.pending,
  );
  const clipboardSyncNote = clipboardSyncMessage(tElevated, clipboardSync.status);
  const bitrateControl = useDesktopBitrateControl({
    scope: effectOwner,
    client,
    sessionId: nativeSessionId,
    supported: ownsNativeSession && liveBitrateSupported,
    allowed: panelActive && clientActive && connected && !errorCode,
    ready: ownsNativeSession && live,
    onReconnect: reconnectBitrate,
    onApplied: saveLiveBitrate,
  });
  const keyBar = useDesktopKeyBarChoice({
    hostId: serverId,
    compact: compactViewer,
    optIn: showKeyboardTools,
  });
  const keyboardGeneration =
    ownsNativeSession && protocol === "native" && nativeSessionId
      ? `${serverId}:${nativeSessionId}`
      : null;
  const keyboardAdmission = useMemo<KeyboardToolsAdmission>(
    () => ({
      generation: keyboardGeneration,
      connected,
      controlAllowed: control && controlAllowed,
      ready:
        (keyBar.enabled || oneSurface) && live && panelActive && clientActive && !fullscreenActive,
    }),
    [
      keyboardGeneration,
      connected,
      control,
      controlAllowed,
      keyBar.enabled,
      oneSurface,
      live,
      panelActive,
      clientActive,
      fullscreenActive,
    ],
  );
  const keyboardAdmissionRef = useRef(keyboardAdmission);
  keyboardAdmissionRef.current = keyboardAdmission;
  const getKeyboardAdmission = useCallback((): KeyboardToolsAdmission => {
    const current = keyboardAdmissionRef.current;
    const input = keyboardInput.current;
    const currentGeneration = input?.generation ?? null;
    return {
      ...current,
      generation: currentGeneration,
      ready:
        current.ready && Boolean(input?.admitted()) && currentGeneration === current.generation,
    };
  }, []);
  const sendKeyboardKey = useCallback<KeyboardToolSender>(
    (event, generation) => keyboardInput.current?.send(event, generation) ?? false,
    [],
  );
  // A tap on the bar moves focus off the video; give it back so a hardware keyboard keeps working.
  const returnFocusToVideo = useCallback(() => nativeVideo.current?.focus(), []);
  // Ctrl+Alt+Del exists as a button only while the computer says this device holds it.
  const secureAttentionGranted =
    elevatedStatus?.capabilities?.includes("secure-attention") === true;
  const secureAttention = useMemo(
    () =>
      secureAttentionGranted ? () => elevatedRef.current?.secureAttention() === true : undefined,
    [secureAttentionGranted],
  );
  // Learns the capability for an enrolled device once the desktop is live and controlled.
  useEffect(() => {
    if (live && control) void elevatedRef.current?.probe();
  }, [live, control]);
  const renderKeyBar = useCallback(
    ({ open, expanded }: KeyboardToolsLauncherState) => (
      <DesktopKeyBar
        admission={keyboardAdmission}
        getAdmission={getKeyboardAdmission}
        sendKey={sendKeyboardKey}
        expanded={expanded}
        onOpenTools={open}
        onKeySent={returnFocusToVideo}
        hostPlatform={hostPlatform}
        onSecureAttention={secureAttention}
      />
    ),
    [
      keyboardAdmission,
      getKeyboardAdmission,
      sendKeyboardKey,
      returnFocusToVideo,
      hostPlatform,
      secureAttention,
    ],
  );
  const { byDefault: keyBarByDefault, toggleDefault: toggleKeyBarDefault } = keyBar;
  const toggleKeyboardTools = useCallback(() => {
    if (keyBarByDefault) toggleKeyBarDefault();
    else setShowKeyboardTools((value) => !value);
  }, [keyBarByDefault, toggleKeyBarDefault, setShowKeyboardTools]);
  const watching = Boolean(watch);
  const toggleControl = useCallback(() => {
    if (!watching || control) {
      setControl((value) => !value);
      return;
    }
    void takeControl().then((stopped) => stopped && setControl(true));
  }, [control, takeControl, watching]);
  const toggleLocalCursor = useCallback(
    () => setShowLocalCursor((value) => !value),
    [setShowLocalCursor],
  );
  const toggleStats = useCallback(() => setShowStats((value) => !value), [setShowStats]);
  const toggleCompactStats = useCallback(
    () => setShowCompactStats((value) => !value),
    [setShowCompactStats],
  );
  const toggleWarnings = useCallback(() => setShowWarnings((value) => !value), [setShowWarnings]);
  const copyConnectionReport = useCallback(() => {
    const visible = () =>
      Boolean(
        root.current &&
        panelActiveRef.current &&
        clientActiveRef.current &&
        document.visibilityState === "visible" &&
        currentEffectOwner.current === effectOwner &&
        actionScope.current === ownedScope,
      );
    if (!visible()) return;
    const recorder =
      diagnostics.current?.owner === effectOwner
        ? diagnostics.current.recorder
        : createDesktopDiagnosticRecorder();
    const reportStatus = connected ? ("connecting" as const) : ("ended" as const);
    const reportOwner = reportSessionOwner.current;
    const ownsReport = reportOwner?.owner === effectOwner && reportOwner.client === client;
    let status = desktopReportStatus(live, errorCode, state);
    if (!ownsReport) status = reportStatus;
    else if (reportOwner.ended) status = "ended";
    const report = recorder.report({
      quality: ownsReport && qualityOwner.current === effectOwner ? qualityUpdate : null,
      protocol: ownsReport ? reportOwner.protocol : null,
      status,
    });
    void navigator.clipboard.writeText(report).then(
      () => {
        if (visible()) setClipboardMessage(i18n.t("remoteDesktopSession.viewer.reportCopied"));
        return undefined;
      },
      () => {
        if (visible()) setClipboardMessage(i18n.t("remoteDesktopSession.viewer.reportDenied"));
        return undefined;
      },
    );
  }, [ownedScope, effectOwner, client, qualityUpdate, live, errorCode, state, connected]);
  const canUseNativePointer = useCallback(
    () =>
      Boolean(
        currentEffectOwner.current === effectOwner &&
        nativeSessionOwner.current?.owner === effectOwner &&
        nativeSessionOwner.current.client === client &&
        nativeSessionOwner.current.sessionId === nativeSessionId &&
        root.current &&
        panelActiveRef.current &&
        clientActiveRef.current &&
        document.visibilityState === "visible" &&
        connected &&
        control &&
        live,
      ),
    [effectOwner, client, nativeSessionId, connected, control, live],
  );
  const choosePointerMode = useCallback(
    (value: DesktopPointerMode) => {
      if (!canUseNativePointer()) return;
      pointerController.current?.setMode(value);
      pointerModeRef.current = value;
      setPointerMode(value);
      setDraggingOwner(null);
    },
    [canUseNativePointer, setPointerMode],
  );
  const directPointer = useCallback(() => choosePointerMode("direct"), [choosePointerMode]);
  const trackpadPointer = useCallback(() => choosePointerMode("trackpad"), [choosePointerMode]);
  const chooseTrackpadSensitivity = useCallback(
    (value: TrackpadSensitivity) => {
      if (!canUseNativePointer()) return;
      pointerController.current?.setSensitivity(trackpadSensitivityScale(value));
      inputPreferenceRef.current = { ...inputPreferenceRef.current, trackpadSensitivity: value };
      setTrackpadSensitivity(value);
    },
    [canUseNativePointer, setTrackpadSensitivity],
  );
  const trackpadContact = useCallback(
    (phase: TrackpadPhase, contact: TrackpadContact, width: number, height: number) => {
      if (!canUseNativePointer()) return;
      pointerController.current?.trackpadContact(phase, contact, width, height);
      if (phase === "end" || phase === "cancel") setDraggingOwner(null);
    },
    [canUseNativePointer],
  );
  const accelerate = deviceSettings.remoteDesktopPointerAcceleration;
  const renderOneSurface = useCallback(
    (launcher: KeyboardToolsLauncherState) => (
      <OneSurfaceKeyboard
        key={keyboardAdmission.generation ?? "none"}
        admission={keyboardAdmission}
        getAdmission={getKeyboardAdmission}
        sendKey={sendKeyboardKey}
        enabled={canUseNativePointer()}
        accelerate={accelerate}
        launcher={launcher}
        onContact={trackpadContact}
        onKeySent={returnFocusToVideo}
      />
    ),
    [
      keyboardAdmission,
      getKeyboardAdmission,
      sendKeyboardKey,
      canUseNativePointer,
      accelerate,
      trackpadContact,
      returnFocusToVideo,
    ],
  );
  const appRow = useAppRowApps(serverId, connected && control && live && protocol === "native");
  const appRowSwitch = useAppRowSwitch(serverId);
  useEffect(() => {
    pointerController.current?.setMode(pointerModeRef.current);
  }, [oneSurface, pointerMode]);
  const trackpadClick = useCallback(() => {
    if (canUseNativePointer()) pointerController.current?.click();
    setDraggingOwner(null);
  }, [canUseNativePointer]);
  const trackpadScroll = useCallback(
    (dx: number, dy: number) => {
      if (canUseNativePointer()) pointerController.current?.scroll(dx, dy);
    },
    [canUseNativePointer],
  );
  const rightClick = useCallback(() => {
    if (canUseNativePointer()) pointerController.current?.rightClick();
    setDraggingOwner(null);
  }, [canUseNativePointer]);
  const toggleTrackpadDrag = useCallback(() => {
    if (!canUseNativePointer() || !pointerController.current) return;
    pointerController.current.setDragging(!trackpadDragging);
    setDraggingOwner(trackpadDragging ? null : effectOwner);
  }, [canUseNativePointer, trackpadDragging, effectOwner]);
  const toggleMuteWhenInactive = useCallback(
    () => setMuteWhenInactive((value) => !value),
    [setMuteWhenInactive],
  );
  const toggleAudio = useCallback(() => {
    const video = nativeVideo.current;
    if (!video || !hasRemoteAudio) return;
    const next = !audioEnabled;
    const revision = ++audioPlaybackRevision.current;
    setAudioFeedback(null);
    setAudioEnabled(next);
    if (video)
      applyLocalStreamPlayback(video, {
        active: playbackActive,
        muted: !next,
        volume: 1,
      });
    const refused = () => {
      if (
        currentEffectOwner.current !== effectOwner ||
        nativeVideo.current !== video ||
        audioPlaybackRevision.current !== revision
      )
        return;
      if (video)
        applyLocalStreamPlayback(video, { active: playbackActive, muted: true, volume: 1 });
      setAudioEnabled(false);
      setAudioFeedback({
        owner: effectOwner,
        message: i18n.t("remoteDesktopSession.viewer.audioBlocked"),
      });
    };
    if (next && video) {
      // Keep play() in the explicit user gesture, including on Mac browsers.
      try {
        void video.play().catch(refused);
      } catch {
        refused();
      }
    }
  }, [audioEnabled, hasRemoteAudio, playbackActive, effectOwner]);
  const toggleFit = useCallback(
    () => setFit((value) => (value === "cover" ? "contain" : "cover")),
    [setFit],
  );
  const zoomIn = useCallback(() => zoomController.current?.setScale(zoom + 0.25), [zoom]);
  const zoomOut = useCallback(() => zoomController.current?.setScale(zoom - 0.25), [zoom]);
  const zoomActions = useMemo(
    () =>
      protocol === "native" ? (
        <View style={styles.zoomControls}>
          <Button size="sm" variant="ghost" onPress={zoomOut} disabled={zoom <= 1}>
            {i18n.t("remoteDesktopSession.viewer.zoomOut")}
          </Button>
          <View style={styles.zoomReadout}>
            <Text style={styles.zoomReadoutText} accessibilityLiveRegion="polite">
              {Math.round(zoom * 100)}%
            </Text>
          </View>
          <Button size="sm" variant="ghost" onPress={zoomIn} disabled={zoom >= 4}>
            {i18n.t("remoteDesktopSession.viewer.zoomIn")}
          </Button>
        </View>
      ) : null,
    [protocol, zoom, zoomIn, zoomOut],
  );
  const chooseScreen = useCallback(
    (id: string) => {
      setScreenSelection({ serverId, id });
      onScreenChange?.(id);
    },
    [onScreenChange, serverId],
  );
  const fullscreen = useCallback(() => {
    if (document.fullscreenElement === (root.current as unknown as HTMLElement)) {
      void document.exitFullscreen().catch(() => {});
      return;
    }
    void (root.current as unknown as HTMLElement)
      ?.requestFullscreen?.()
      .then(() => {
        if (inputPreferenceRef.current.captureSystemShortcuts)
          (surface.current as unknown as HTMLElement | null)
            ?.querySelector<HTMLElement>("video, [tabindex='0']")
            ?.focus();
        return true;
      })
      .catch(() => {});
  }, []);
  const exitFullscreen = useCallback(() => {
    if (document.fullscreenElement === (root.current as unknown as HTMLElement))
      void document.exitFullscreen().catch(() => {});
  }, []);
  const disconnect = useCallback(() => {
    if (document.fullscreenElement === (root.current as unknown as HTMLElement))
      void document.exitFullscreen().catch(() => {});
    void stopOwnedSession.current().then(onStop);
  }, [onStop]);
  const shortcutBindings = useKeybindings();
  useEffect(() => {
    const element = root.current as unknown as HTMLElement | null;
    if (!element) return;
    return attachDesktopShortcuts(element, {
      bindings: shortcutBindings,
      isMac: getShortcutOs() === "mac",
      usesDesktopBindings,
      canAct: () =>
        panelActiveRef.current && clientActiveRef.current && document.visibilityState === "visible",
      isCapturing: () => useKeyboardShortcutsStore.getState().capturingShortcut,
      isFullscreen: () => document.fullscreenElement === element,
      disconnect,
      exitFullscreen,
    });
  }, [disconnect, exitFullscreen, shortcutBindings, panelActive, clientActive]);
  const reconnect = useCallback(() => setAttempt((value) => value + 1), []);
  const hostLocked = useHostLocked({
    client,
    failed: Boolean(errorCode) && panelActive && clientActive && connected,
    recover: reconnect,
  });
  const openReplacement = useCallback(
    (next: DesktopSource) => chooseScreen(next.id),
    [chooseScreen],
  );
  let audioStatus = "Unavailable";
  if (hasRemoteAudio) audioStatus = audioEnabled ? "On" : "Off";
  // Full screen has no chrome to swipe, and its Esc path is the existing one. A
  // hidden retained viewer offers nothing: it is not the surface in front.
  const canReturnToAgent = panelActive && agentReturn.available && !fullscreenActive;
  return (
    <View ref={root} style={styles.desktopViewer} testID="whole-desktop-viewer">
      <View style={fullscreenActive ? styles.hidden : styles.desktopChrome}>
        {watch && (
          <AgentDesktopWatchBar
            serverId={serverId}
            watch={watch}
            takeControlFailed={takeControlFailed}
          />
        )}
        <ViewSwitchGesture
          style={switchChromeStyle}
          enabled={canReturnToAgent}
          scopeKey={JSON.stringify([
            serverId,
            panelInstanceId ?? "default",
            canReturnToAgent,
            agentReturn.target?.tabId ?? "",
          ])}
          onSwipeLeft={returnToAgent}
        >
          <RemotePreviewToolbar
            title={`${title} · ${i18n.t(
              selectedDisplay?.kind === "virtual"
                ? "remoteDesktopSession.viewer.titleVirtual"
                : "remoteDesktopSession.viewer.titleDesktop",
            )}`}
            status={
              live
                ? i18n.t("remoteDesktopSession.viewer.statusLive", {
                    mode: i18n.t(
                      control
                        ? "remoteDesktopSession.viewer.modeControl"
                        : "remoteDesktopSession.viewer.modeViewOnly",
                    ),
                  })
                : i18n.t("remoteDesktopSession.viewer.statusNotConnected")
            }
            live={live}
            onFullscreen={fullscreen}
            fullscreenActive={fullscreenActive}
            onDisconnect={disconnect}
            extraActions={
              <>
                {protocol === "native" && screens.length > 1 && (
                  <View
                    style={styles.screenSwitches}
                    accessibilityRole="radiogroup"
                    accessibilityLabel={i18n.t("remoteDesktopSession.viewer.screensLabel")}
                  >
                    {screens.map((screen) => (
                      <DesktopScreenOption
                        key={screen.id}
                        screen={screen}
                        selected={screen.id === (screenId ?? screens[0]?.id)}
                        onChoose={chooseScreen}
                      />
                    ))}
                  </View>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={toggleControl}
                  disabled={!control && !controlAllowed}
                  accessibilityHint={
                    !controlAllowed
                      ? i18n.t("remoteDesktopSession.viewer.viewOnlyByOwner")
                      : undefined
                  }
                >
                  {i18n.t(
                    control
                      ? "remoteDesktopSession.viewer.modeViewOnly"
                      : "remoteDesktopSession.viewer.takeControl",
                  )}
                </Button>
                {zoomActions}
              </>
            }
            details={i18n.t("remoteDesktopSession.viewer.details")}
            optionPages={[
              {
                id: "desktop-interaction",
                title: "Interaction",
                content: (
                  <>
                    <DropdownMenuItem
                      selected={control}
                      disabled={!controlAllowed}
                      onSelect={control ? undefined : toggleControl}
                    >
                      Control
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      selected={!control}
                      onSelect={!control ? undefined : toggleControl}
                    >
                      View only
                    </DropdownMenuItem>
                    {!controlAllowed ? (
                      <Text style={styles.feedback}>
                        {i18n.t("remoteDesktopSession.viewer.viewOnlyByOwner")}
                      </Text>
                    ) : null}
                    {protocol === "native" && control && (
                      <DesktopPointerOptions
                        mode={pointerMode}
                        onDirect={directPointer}
                        onTrackpad={trackpadPointer}
                      />
                    )}
                    <DesktopMouseOptions
                      swapMouseButtons={viewingPreference.swapMouseButtons}
                      reverseScrolling={viewingPreference.reverseScrolling}
                      setSwapMouseButtons={setSwapMouseButtons}
                      setReverseScrolling={setReverseScrolling}
                    />
                    {protocol === "native" && control && hostPointerModes.length > 0 && (
                      <DesktopPointerModeOptions
                        hostModes={hostPointerModes}
                        capturedMouse={viewingPreference.capturedMouse}
                        sendPenTouch={viewingPreference.sendPenTouch}
                        setCapturedMouse={setCapturedMouse}
                        setSendPenTouch={setSendPenTouch}
                      />
                    )}
                    {gamepadSupported && control && controlAllowed && (
                      <DropdownMenuItem
                        selected={viewingPreference.sendGamepad}
                        onSelect={toggleGamepad}
                      >
                        {tElevated("gamepad.toggle")}
                      </DropdownMenuItem>
                    )}
                    {keyBar.byDefault && protocol === "native" && control && (
                      <DropdownMenuItem selected={keyBar.enabled} onSelect={toggleKeyboardTools}>
                        Show keyboard tools
                      </DropdownMenuItem>
                    )}
                    {pointerMode === "trackpad" && (
                      <TrackpadSensitivityControl
                        value={viewingPreference.trackpadSensitivity}
                        onChange={chooseTrackpadSensitivity}
                        disabled={!canUseNativePointer()}
                      />
                    )}
                    <DropdownMenuItem
                      selected={viewingPreference.captureSystemShortcuts}
                      onSelect={toggleKeyboardCapture}
                    >
                      Capture keyboard and mouse clicks (fullscreen only)
                    </DropdownMenuItem>
                    {!desktopKeyboardLock() && (
                      <DropdownMenuLabel>
                        {i18n.t("remoteDesktopSession.viewer.shortcutUnsupported")}
                      </DropdownMenuLabel>
                    )}
                    {keyboardCaptureDenied && (
                      <DropdownMenuLabel>
                        {i18n.t("remoteDesktopSession.viewer.shortcutDenied")}
                      </DropdownMenuLabel>
                    )}
                    <DropdownMenuLabel>
                      Esc exits fullscreen. Ctrl+Alt+Shift+Q disconnects.
                    </DropdownMenuLabel>
                  </>
                ),
              },
              {
                id: "desktop-quality",
                title: "Video quality",
                content: (
                  <>
                    <DesktopQualityOptions
                      preference={qualityPreference}
                      protocol={protocol}
                      fit={fit}
                      resolution={resolution}
                      frameRate={frameRate}
                      supportsFrameRate={supportsFrameRate}
                      supportsResolution={maxBitrateKbps !== null}
                      videoPreference={videoPreference}
                      supportsMotion={supportsMotion}
                      refreshHz={
                        screens.find((screen) => screen.id === screenId)?.refreshHz ??
                        (screenId === undefined ? screens[0]?.refreshHz : undefined)
                      }
                      onVideoPreference={setVideoPreference}
                      onToggleFit={toggleFit}
                      onResolution={setResolution}
                      onFrameRate={setFrameRate}
                    />
                    {protocol === "native" && (
                      <DesktopCodecOption
                        preferModernCodecs={viewingPreference.preferModernCodecs}
                        setPreferModernCodecs={setPreferModernCodecs}
                      />
                    )}
                  </>
                ),
              },
              {
                id: "desktop-bitrate",
                title: "Bitrate",
                content:
                  maxBitrateKbps === null ? null : (
                    <DesktopBitrateWheel
                      bitrate={bitrate}
                      maxBitrateKbps={maxBitrateKbps}
                      onBitrate={bitrateControl.select}
                      liveUpdate={liveBitrateSupported && ownsNativeSession}
                      disabled={
                        bitrateControl.pending ||
                        (ownsNativeSession && liveBitrateSupported && !live)
                      }
                    />
                  ),
              },
              {
                id: "desktop-connection",
                title: "Connection",
                content: (
                  <DesktopConnectionOptions
                    showStats={showStats}
                    showCompactStats={showCompactStats}
                    showWarnings={showWarnings}
                    onToggleStats={toggleStats}
                    onToggleCompactStats={toggleCompactStats}
                    onToggleWarnings={toggleWarnings}
                    onCopyReport={copyConnectionReport}
                  />
                ),
              },
              {
                id: "desktop-audio",
                title: "Audio",
                content: (
                  <DesktopAudioOptions
                    hasRemoteAudio={hasRemoteAudio}
                    audioEnabled={audioEnabled}
                    muteWhenInactive={muteWhenInactive}
                    audioQuality={audioQuality}
                    onToggleAudio={toggleAudio}
                    onToggleMuteWhenInactive={toggleMuteWhenInactive}
                    onChooseAudioQuality={setAudioQuality}
                    feedback={
                      audioFeedback?.owner === effectOwner ? audioFeedback.message : undefined
                    }
                  />
                ),
              },
              {
                id: "desktop-other",
                title: "Other",
                content: (
                  <DropdownMenuItem selected={showLocalCursor} onSelect={toggleLocalCursor}>
                    Show local mouse pointer in full screen
                  </DropdownMenuItem>
                ),
              },
            ]}
            options={
              <>
                {protocol === "native" && selectedDisplay?.kind === "virtual" && (
                  <DropdownMenuItem onSelect={openDisplaySettings}>
                    Display settings
                  </DropdownMenuItem>
                )}
                <DropdownMenuSubTrigger
                  id="desktop-interaction"
                  value={control ? "Control" : "View only"}
                >
                  Interaction
                </DropdownMenuSubTrigger>
                {protocol === "native" && (
                  <DropdownMenuSubTrigger
                    id="desktop-quality"
                    value={`${fit === "cover" ? "Fill" : "Fit"} · ${
                      resolution === "native" ? "Native" : resolution
                    }${
                      supportsFrameRate
                        ? ` · ${frameRate === null ? "Auto" : `${frameRate} fps`}`
                        : ""
                    }${supportsMotion ? ` · ${videoPreference === "motion" ? "Motion" : "Text"}` : ""}`}
                  >
                    Video quality
                  </DropdownMenuSubTrigger>
                )}
                {protocol === "native" && maxBitrateKbps !== null && (
                  <DropdownMenuSubTrigger
                    id="desktop-bitrate"
                    value={bitrate === null ? "Auto" : `${bitrate / 1000} Mbps`}
                  >
                    Bitrate
                  </DropdownMenuSubTrigger>
                )}
                <DropdownMenuSubTrigger id="desktop-connection">Connection</DropdownMenuSubTrigger>
                <DropdownMenuSubTrigger id="desktop-audio" value={audioStatus}>
                  Audio
                </DropdownMenuSubTrigger>
                <DropdownMenuSubTrigger id="desktop-other">Other</DropdownMenuSubTrigger>
                {canReturnToAgent ? (
                  <DropdownMenuItem onSelect={returnToAgent}>
                    {i18n.t("remoteDesktopSession.viewer.returnToAgent")}
                  </DropdownMenuItem>
                ) : null}
                {protocol === "native" && nativeClipboardAvailable && live && !lockMode && (
                  <>
                    {control && (
                      <DropdownMenuItem
                        disabled={nativeClipboard.pending}
                        onSelect={nativeClipboard.send}
                      >
                        Send clipboard
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      disabled={nativeClipboard.pending}
                      onSelect={nativeClipboard.copy}
                    >
                      Copy remote clipboard
                    </DropdownMenuItem>
                    {nativeClipboardSyncAvailable && control && (
                      <ClipboardSyncMenuItems sync={clipboardSync} t={tElevated} />
                    )}
                  </>
                )}
                {live &&
                control &&
                !lockMode &&
                hostPlatform === "windows" &&
                getDesktopHost()?.elevatedViewer &&
                !elevatedStatus?.capabilities?.includes("lock-screen") ? (
                  <DropdownMenuItem onSelect={requestLockAccess}>
                    {tElevated("elevatedInput.requestAccess")}
                  </DropdownMenuItem>
                ) : null}
              </>
            }
          />
        </ViewSwitchGesture>
      </View>
      {displaySettingsOpen && connected && client && selectedDisplay?.kind === "virtual" && (
        <VirtualDisplaySettingsSheet
          key={`${serverId}:${selectedDisplay.id}`}
          serverId={serverId}
          client={client}
          connected={connected}
          visible={panelActive}
          screen={selectedDisplay}
          hostName={title}
          onClose={closeDisplaySettings}
          onOpen={openReplacement}
          onBack={disconnect}
        />
      )}
      {!fullscreenActive && clipboardMessage ? (
        <Text style={styles.feedback} accessibilityLiveRegion="polite">
          {clipboardMessage}
        </Text>
      ) : null}
      {clipboardSyncNote ? (
        <Text style={styles.feedback} accessibilityLiveRegion="polite">
          {clipboardSyncNote}
        </Text>
      ) : null}
      {!fullscreenActive && nativeClipboard.message ? (
        <Text style={styles.feedback} accessibilityLiveRegion="polite">
          {nativeClipboard.message}
        </Text>
      ) : null}
      {keyboardCaptureDenied && (
        <Text style={styles.feedback} accessibilityLiveRegion="polite">
          {i18n.t("remoteDesktopSession.viewer.shortcutDenied")}
        </Text>
      )}
      {live && elevatedStatus?.phase === "enrolling" && elevatedStatus.code ? (
        <View testID="elevated-enrollment-prompt" accessibilityLiveRegion="polite">
          <Text style={styles.feedback}>{tElevated("elevatedInput.enrollTitle")}</Text>
          <Text style={styles.feedback} testID="elevated-enrollment-code">
            {tElevated("elevatedInput.enrollCode", { code: elevatedStatus.code })}
          </Text>
          <Text style={styles.feedback}>{tElevated("elevatedInput.enrollBody")}</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button onPress={() => void elevatedRef.current?.confirmEnrollment()}>
              {tElevated("elevatedInput.enrollConfirm")}
            </Button>
            <Button variant="secondary" onPress={() => elevatedRef.current?.cancelEnrollment()}>
              {tElevated("elevatedInput.enrollCancel")}
            </Button>
          </View>
        </View>
      ) : null}
      {live && elevatedStatus?.phase === "waiting" ? (
        <Text style={styles.feedback} accessibilityLiveRegion="polite">
          {tElevated("elevatedInput.enrollWaiting")}
        </Text>
      ) : null}
      {live && lockMode && !lockPicture ? (
        <Text style={styles.feedback} accessibilityLiveRegion="polite">
          {i18n.t("remoteDesktopSession.errors.hostLocked")}
        </Text>
      ) : null}
      {live && inputProtected && !lockMode ? (
        <Text style={styles.feedback} accessibilityLiveRegion="polite">
          Windows is protecting this window. Remote input can’t reach it; answer it at the computer.
        </Text>
      ) : null}
      {bitrateControl.feedback ? (
        <Text style={styles.feedback} accessibilityLiveRegion="polite">
          {bitrateControl.feedback}
        </Text>
      ) : null}
      <View style={previewStyles.stage}>
        <View ref={surface} style={styles.display} testID="whole-desktop-display" />
        {live && lockMode && (
          <LockScreenOverlay
            picture={lockPicture}
            label={i18n.t("remoteDesktopSession.viewer.lockScreen")}
            send={sendLockScreen}
            returnLabel={i18n.t("remoteDesktopSession.viewer.lockScreenReturn")}
            onReturn={lockScreen.canReturn ? lockScreen.returnToScreen : undefined}
          />
        )}
        {showFullscreenHint && (
          <View style={styles.fullscreenHint} pointerEvents="none" testID="desktop-fullscreen-hint">
            <Text style={styles.fullscreenHintText} accessibilityLiveRegion="polite">
              {i18n.t("remoteDesktopSession.viewer.fullscreenHint")}
            </Text>
          </View>
        )}
        {protocol === "native" && control && <CapturedMouseHint state={capturedState} />}
        {live && (
          <DesktopSignalOverlay
            quality={qualityUpdate}
            showStats={showStats}
            showCompactStats={showCompactStats}
            showWarnings={showWarnings}
          />
        )}
        {!viewerClient && (
          <AgentVoiceOverlay
            viewedServerId={serverId}
            contextAgent={voiceContextAgent}
            active={panelActive}
            pickerAvailable={!fullscreenActive}
          />
        )}
        {!live && (
          <RemotePreviewNotice
            title={i18n.t(
              errorCode
                ? "remoteDesktopSession.viewer.unavailableTitle"
                : "remoteDesktopSession.viewer.connectingTitle",
            )}
            message={hostLocked ? i18n.t("remoteDesktopSession.errors.hostLocked") : state}
            detail={hostLocked ? HOST_LOCKED_CODE : errorCode || undefined}
            onRetry={errorCode ? reconnect : undefined}
          />
        )}
      </View>
      {protocol === "native" && control && live && !fullscreenActive && appRow.visible && (
        <DesktopAppRow
          apps={appRow.apps}
          pendingId={appRowSwitch.pendingId}
          failedId={appRowSwitch.failedId}
          onSwitch={appRowSwitch.switchTo}
        />
      )}
      {protocol === "native" && control && !oneSurface && pointerMode === "trackpad" && (
        <DesktopTrackpad
          key={nativeSessionId ?? "pending"}
          accelerate={accelerate}
          enabled={canUseNativePointer()}
          dragging={trackpadDragging}
          onContact={trackpadContact}
          onScroll={trackpadScroll}
          onClick={trackpadClick}
          onRightClick={rightClick}
          onDrag={toggleTrackpadDrag}
        />
      )}
      <DesktopKeyboardTools
        visible={
          (keyBar.enabled || oneSurface) &&
          protocol === "native" &&
          control &&
          live &&
          panelActive &&
          !fullscreenActive
        }
        admission={keyboardAdmission}
        getAdmission={getKeyboardAdmission}
        sendKey={sendKeyboardKey}
        shortcutModifier={hostPlatform === "macos" ? "Meta" : undefined}
        launcher={oneSurface ? renderOneSurface : renderKeyBar}
      />
      <FullscreenExitEdges
        active={fullscreenActive && panelActive}
        scopeKey={JSON.stringify([viewingKey, nativeSessionId, fullscreenActive, panelActive])}
        onExit={exitFullscreen}
      />
    </View>
  );
}
