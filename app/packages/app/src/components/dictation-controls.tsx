// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, Pressable, type LayoutChangeEvent } from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import X from "lucide-react-native/icons/x";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import RefreshCcw from "lucide-react-native/icons/refresh-ccw";
import Check from "lucide-react-native/icons/check";
import Mic from "lucide-react-native/icons/mic";
import Pencil from "lucide-react-native/icons/pencil";
import Download from "lucide-react-native/icons/download";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { VolumeMeter } from "./volume-meter";
import { TOOLBAR_CONTROL_HEIGHT } from "@/components/ui/control-geometry";
import {
  COMPOSER_CORNER_RADIUS,
  COMPOSER_PADDING_BOTTOM,
  COMPOSER_PADDING_HORIZONTAL,
} from "@/composer/input/toolbar-rails";
import { awaitsDictationDecision, type DictationStatus } from "@/hooks/use-dictation";
import type { DictationEmptyReason } from "@/dictation/result";

interface DictationControlsProps {
  volume: number;
  duration: number;
  transcript?: string;
  isRecording: boolean;
  isProcessing: boolean;
  status: DictationStatus;
  onStart: () => void;
  onCancel: () => void;
  onAccept: () => void;
  onAcceptAndSend: () => void;
  onRetry?: () => void;
  onDiscard?: () => void;
  /** Present while there is a kept recording that can be saved to this device. */
  onSave?: () => void;
  disabled?: boolean;
}

const EMPTY_REASON_MESSAGE_KEYS = {
  "no-audio": "message.dictation.empty.noAudio",
  "no-transcript": "message.dictation.empty.noTranscript",
} as const satisfies Record<DictationEmptyReason, string>;

function resolveResultText(input: {
  t: TFunction;
  status: DictationStatus;
  errorText?: string;
}): string | null {
  const { t, status, errorText } = input;
  if (status.kind === "empty") {
    return t(EMPTY_REASON_MESSAGE_KEYS[status.reason]);
  }
  if (status.kind !== "failed") {
    return null;
  }
  return errorText
    ? t("message.dictation.failed", { error: errorText })
    : t("message.dictation.failedRetry");
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

export function DictationControls({
  volume,
  duration,
  isRecording,
  isProcessing,
  status,
  onStart,
  onCancel,
  onAccept,
  onAcceptAndSend,
  onRetry,
  onDiscard,
  disabled = false,
}: DictationControlsProps) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  const isFailed = status.kind === "failed";
  const isWaiting = status.kind === "waiting";
  const showActiveState = isRecording || isProcessing || isFailed;
  const actionsDisabled = isProcessing;
  const handleCancel = isFailed && onDiscard ? onDiscard : onCancel;

  const micButtonStyle = useMemo(
    () => [styles.micButton, disabled && styles.buttonDisabled],
    [disabled],
  );
  const timerTextStyle = useMemo(
    () => [styles.timerText, { color: theme.colors.foreground }],
    [theme.colors.foreground],
  );
  const cancelButtonStyle = useMemo(
    () => [
      styles.actionButton,
      styles.actionButtonCancel,
      actionsDisabled && !isFailed && !isWaiting ? styles.buttonDisabled : undefined,
    ],
    [actionsDisabled, isFailed, isWaiting],
  );

  if (!showActiveState) {
    return (
      <Pressable
        onPress={onStart}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={t("message.dictation.start")}
        style={micButtonStyle}
      >
        <Mic size={theme.iconSize.md} color={theme.colors.foreground} />
      </Pressable>
    );
  }

  return (
    <View style={styles.activeContainer}>
      <View style={styles.meterWrapper}>
        <VolumeMeter volume={volume} isMuted={false} isSpeaking={false} orientation="horizontal" />
      </View>
      <Text style={timerTextStyle}>
        {status.kind === "paused" ? t("message.dictation.paused") : formatDuration(duration)}
      </Text>
      <View style={styles.actionGroup}>
        <Pressable
          onPress={handleCancel}
          disabled={actionsDisabled && !isFailed && !isWaiting}
          accessibilityLabel={t("message.dictation.cancel")}
          style={cancelButtonStyle}
        >
          <X size={theme.iconSize.sm} color={theme.colors.foreground} />
        </Pressable>
        {isWaiting ? (
          <Text style={timerTextStyle}>{t("agentPanel.states.reconnecting")}</Text>
        ) : null}
        {actionsDisabled ? (
          <View style={styles.loadingContainer}>
            <LoadingSpinner size="small" color={theme.colors.foreground} />
          </View>
        ) : null}
        {!actionsDisabled && isFailed ? (
          <Pressable
            onPress={onRetry}
            accessibilityLabel={t("message.dictation.retry")}
            style={[styles.actionButton, styles.actionButtonConfirm]}
          >
            <RefreshCcw size={theme.iconSize.sm} color={theme.colors.surface0} />
          </Pressable>
        ) : null}
        {!actionsDisabled && !isFailed ? (
          <>
            <Pressable
              onPress={onAccept}
              accessibilityLabel={t("message.dictation.insert")}
              style={[styles.actionButton, styles.actionButtonSecondary]}
            >
              <Check size={theme.iconSize.sm} color={theme.colors.foreground} />
            </Pressable>
            <Pressable
              onPress={onAcceptAndSend}
              accessibilityLabel={t("message.dictation.insertAndSend")}
              style={[styles.actionButton, styles.actionButtonConfirm]}
            >
              <ArrowUp size={theme.iconSize.sm} color={theme.colors.surface0} />
            </Pressable>
          </>
        ) : null}
      </View>
    </View>
  );
}

const WAVE_BAR_WIDTH = 2;
const WAVE_BAR_GAP = 3;
const WAVE_MAX_HEIGHT = 18;
const WAVE_SAMPLE_MS = 90;

function waveBarStyle(level: number) {
  return [overlayStyles.waveBar, { height: 3 + Math.sqrt(level) * (WAVE_MAX_HEIGHT - 3) }];
}

/** Recent microphone levels, newest on the right. Holds still while `active` is false. */
function DictationWaveform({ volume, active }: { volume: number; active: boolean }) {
  const [width, setWidth] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const count = Math.floor((width + WAVE_BAR_GAP) / (WAVE_BAR_WIDTH + WAVE_BAR_GAP));
  useEffect(() => {
    if (!active || count <= 0) return;
    const timer = setInterval(() => {
      const level = Math.min(1, Math.max(0, volumeRef.current));
      setLevels((previous) => [...previous, level].slice(-count));
    }, WAVE_SAMPLE_MS);
    return () => clearInterval(timer);
  }, [active, count]);
  const handleLayout = useMemo(
    () => (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    [],
  );
  const bars = [];
  for (let index = 0; index < count; index++) {
    const level = levels[levels.length - count + index] ?? 0;
    bars.push(<View key={index} style={waveBarStyle(level)} />);
  }
  return (
    <View
      style={active ? overlayStyles.wave : overlayStyles.waveIdle}
      onLayout={handleLayout}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      {bars}
    </View>
  );
}

function overlayMessage(input: {
  t: TFunction;
  status: DictationStatus;
  errorText?: string;
}): string | null {
  const { t, status } = input;
  if (status.kind === "waiting") return t("agentPanel.states.reconnecting");
  if (status.kind === "paused") return t("message.dictation.paused");
  if (status.kind === "failed" && status.kept) return t("message.dictation.kept");
  return resolveResultText(input);
}

function SaveRecordingButton({ onSave }: { onSave: (() => void) | undefined }) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  if (!onSave) return null;
  return (
    <Pressable
      onPress={onSave}
      accessibilityRole="button"
      accessibilityLabel={t("message.dictation.saveRecording")}
      style={overlayStyles.iconButton}
    >
      <Download size={theme.iconSize.md} color={theme.colors.foregroundMuted} />
    </Pressable>
  );
}

function RetryRecordingButton({ onRetry }: { onRetry: (() => void) | undefined }) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  if (!onRetry) return null;
  return (
    <Pressable
      onPress={onRetry}
      accessibilityRole="button"
      accessibilityLabel={t("message.dictation.retry")}
      style={overlayStyles.confirmButton}
    >
      <RefreshCcw size={theme.iconSize.md} color={theme.colors.accentForeground} />
    </Pressable>
  );
}

function SendRecordingButton({ onSend }: { onSend: (() => void) | undefined }) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  if (!onSend) return null;
  return (
    <Pressable
      onPress={onSend}
      accessibilityRole="button"
      accessibilityLabel={t("message.dictation.insertAndSend")}
      style={overlayStyles.confirmButton}
    >
      <ArrowUp size={theme.iconSize.md} color={theme.colors.accentForeground} />
    </Pressable>
  );
}

/**
 * Recording controls for the composer. They take the place of the composer's toolbar row, so the
 * draft (and the words recognised so far) stays readable above them.
 *
 * Layout follows Live Dictation for Paseo (june-oh/paseo-live-dictation, Apache-2.0): a red
 * recording marker and a waveform beside the prompt. No code is copied from it.
 */
export function DictationOverlay({
  volume,
  duration,
  isRecording,
  isProcessing,
  status,
  errorText,
  onCancel,
  onAccept,
  onAcceptAndSend,
  onRetry,
  onDiscard,
  onSave,
}: Omit<DictationControlsProps, "onStart" | "disabled" | "transcript" | "onAcceptAndSend"> & {
  /** Absent off screen, where nothing is sent for the user. */
  onAcceptAndSend?: () => void;
  errorText?: string;
}) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  // An empty result is a finished attempt the user has to acknowledge, like a failure.
  const isFailed = awaitsDictationDecision(status);
  const canRetry = status.kind !== "empty" || status.reason !== "no-audio";
  const showActiveState = isRecording || isProcessing || isFailed;
  const actionsDisabled = isProcessing;
  const handleCancel = isFailed && onDiscard ? onDiscard : onCancel;

  if (!showActiveState) {
    return null;
  }

  const message = overlayMessage({ t, status, errorText });
  const listening = isRecording && !isProcessing && message === null;

  return (
    <View style={overlayStyles.container}>
      {/* Stays enabled while transcribing: it is the only way out of a slow or stuck one. */}
      <Pressable
        onPress={handleCancel}
        accessibilityRole="button"
        accessibilityLabel={t("message.dictation.cancel")}
        style={overlayStyles.iconButton}
      >
        <X size={theme.iconSize.md} color={theme.colors.foregroundMuted} />
      </Pressable>

      <View style={overlayStyles.centerContainer}>
        {message ? (
          <Text
            numberOfLines={status.kind === "empty" ? undefined : 2}
            accessibilityRole={isFailed ? "alert" : "text"}
            style={status.kind === "failed" ? overlayStyles.errorText : overlayStyles.messageText}
          >
            {message}
          </Text>
        ) : (
          <>
            <View style={listening ? overlayStyles.recordingDot : overlayStyles.recordingDotIdle} />
            <Text style={overlayStyles.timerText}>{formatDuration(duration)}</Text>
            <DictationWaveform volume={volume} active={listening} />
          </>
        )}
      </View>

      <View style={overlayStyles.actionButtonsContainer}>
        <SaveRecordingButton onSave={onSave} />
        {actionsDisabled ? (
          <View style={overlayStyles.iconButton}>
            <LoadingSpinner size="small" color={theme.colors.foregroundMuted} />
          </View>
        ) : null}
        {!actionsDisabled && isFailed && canRetry ? (
          <RetryRecordingButton onRetry={onRetry} />
        ) : null}
        {!actionsDisabled && !isFailed ? (
          <>
            <Pressable
              onPress={onAccept}
              accessibilityRole="button"
              accessibilityLabel={t("message.dictation.insert")}
              style={overlayStyles.iconButton}
            >
              <Pencil size={theme.iconSize.md} color={theme.colors.foregroundMuted} />
            </Pressable>
            <SendRecordingButton onSend={onAcceptAndSend} />
          </>
        ) : null}
      </View>
    </View>
  );
}

const BUTTON_SIZE = 32;

const styles = StyleSheet.create((theme) => ({
  micButton: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: theme.borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface0,
  },
  activeContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  meterWrapper: {
    width: 80,
    alignItems: "center",
    justifyContent: "center",
  },
  timerText: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
    fontVariant: ["tabular-nums"],
  },
  actionGroup: {
    flexDirection: "row",
    gap: theme.spacing[2],
  },
  actionButton: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: theme.borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: theme.borderWidth[1],
  },
  actionButtonCancel: {
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface0,
  },
  actionButtonSecondary: {
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface0,
  },
  actionButtonConfirm: {
    borderColor: theme.colors.foreground,
    backgroundColor: theme.colors.foreground,
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  loadingContainer: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  statusLabel: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
  },
}));

const overlayStyles = StyleSheet.create((theme) => ({
  // Painted like the composer itself and inset by its border, so it reads as the toolbar row.
  container: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    gap: theme.spacing[2],
    margin: theme.borderWidth[1],
    paddingTop: theme.spacing[1],
    paddingBottom: COMPOSER_PADDING_BOTTOM,
    paddingHorizontal: COMPOSER_PADDING_HORIZONTAL,
    backgroundColor: theme.colors.surface1,
    borderBottomLeftRadius: COMPOSER_CORNER_RADIUS,
    borderBottomRightRadius: COMPOSER_CORNER_RADIUS,
  },
  centerContainer: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.destructive,
  },
  recordingDotIdle: {
    width: 8,
    height: 8,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.foregroundMuted,
  },
  timerText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    fontVariant: ["tabular-nums"],
  },
  wave: {
    flex: 1,
    minWidth: 0,
    height: WAVE_MAX_HEIGHT,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    gap: WAVE_BAR_GAP,
  },
  waveIdle: {
    flex: 1,
    minWidth: 0,
    height: WAVE_MAX_HEIGHT,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    gap: WAVE_BAR_GAP,
    opacity: 0.4,
  },
  waveBar: {
    width: WAVE_BAR_WIDTH,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.foregroundMuted,
  },
  messageText: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  errorText: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    color: theme.colors.destructive,
  },
  actionButtonsContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  iconButton: {
    width: TOOLBAR_CONTROL_HEIGHT,
    height: TOOLBAR_CONTROL_HEIGHT,
    borderRadius: theme.borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmButton: {
    width: TOOLBAR_CONTROL_HEIGHT,
    height: TOOLBAR_CONTROL_HEIGHT,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
}));
