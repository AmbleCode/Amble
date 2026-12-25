import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import GripVertical from "lucide-react-native/icons/grip-vertical";
import Mic from "lucide-react-native/icons/mic";
import Send from "lucide-react-native/icons/send";
import X from "lucide-react-native/icons/x";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useAppSettings } from "@/hooks/use-settings";
import type { Theme } from "@/styles/theme";
import { AgentPicker } from "./agent-picker";
import { VoiceNotice } from "./notice";
import type { VoiceAgentRef } from "./targets";
import { useDraggablePosition } from "./use-draggable-position";
import { useVoiceMessage, type VoiceMessage } from "./use-voice-message";

interface AgentVoiceOverlayProps {
  /** The computer on screen. */
  viewedServerId: string;
  /** The chat this viewer was opened from, when there is one. */
  contextAgent: VoiceAgentRef | null;
  /** False while the viewer is hidden: recording stops. */
  active: boolean;
  /** Menus render outside the full screen element, so the chat cannot be changed there. */
  pickerAvailable: boolean;
}

/**
 * A small microphone over the live desktop. It takes only its own space, so the rest of the
 * picture keeps receiving mouse and touch input.
 */
export function AgentVoiceOverlay(props: AgentVoiceOverlayProps) {
  const { settings } = useAppSettings();
  if (!settings.remoteDesktopAgentVoice) return null;
  return <AgentVoice key={props.viewedServerId} {...props} />;
}

function AgentVoice(props: AgentVoiceOverlayProps) {
  const { t } = useTranslation();
  const voice = useVoiceMessage(props);
  const drag = useDraggablePosition();
  const busy =
    voice.recording ||
    voice.transcribing ||
    voice.transcriptionFailed ||
    voice.delivery.state === "sending";
  return (
    <View style={styles.layer} pointerEvents="box-none" onLayout={drag.onParentLayout}>
      <View
        style={[styles.dock, drag.position]}
        pointerEvents="box-none"
        onLayout={drag.onDockLayout}
      >
        <VoiceNotice voice={voice} pickerAvailable={props.pickerAvailable} />
        <View style={styles.pill} testID="remote-desktop-agent-voice">
          <View
            {...drag.handlers}
            style={styles.grip}
            accessibilityLabel={t("remoteDesktopAgentVoice.move")}
          >
            <ThemedGrip size={16} uniProps={mutedColor} />
          </View>
          <AgentPicker
            target={voice.target}
            onPick={voice.pick}
            disabled={busy || !props.pickerAvailable}
          />
          <CaptureStatus voice={voice} />
          <MicButton voice={voice} />
        </View>
      </View>
    </View>
  );
}

/** Elapsed time and Cancel, only while something is being captured or transcribed. */
function CaptureStatus({ voice }: { voice: VoiceMessage }) {
  const { t } = useTranslation();
  if (!voice.recording && !voice.transcribing) return null;
  const seconds = String(voice.duration % 60).padStart(2, "0");
  return (
    <>
      {voice.recording ? (
        <Text style={styles.duration}>{`${Math.floor(voice.duration / 60)}:${seconds}`}</Text>
      ) : null}
      <PressHighlight
        style={styles.iconButton}
        onPress={voice.cancel}
        accessibilityRole="button"
        accessibilityLabel={t("remoteDesktopAgentVoice.cancel")}
        testID="remote-desktop-agent-voice-cancel"
      >
        <ThemedX size={18} uniProps={mutedColor} />
      </PressHighlight>
    </>
  );
}

function MicButton({ voice }: { voice: VoiceMessage }) {
  const { t } = useTranslation();
  const { recording } = voice;
  const disabled =
    !voice.target ||
    !voice.connected ||
    Boolean(voice.unavailable) ||
    voice.transcribing ||
    voice.transcriptionFailed;
  // The ring follows the voice so a silent microphone is visible.
  const ring = recording && {
    borderWidth: 1 + Math.round(Math.min(1, voice.volume) * 5),
  };
  return (
    <PressHighlight
      style={[styles.mic, recording && styles.micRecording, ring, disabled && styles.disabled]}
      highlightStyle={styles.micPressed}
      onPress={recording ? voice.finish : voice.start}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={t(
        recording ? "remoteDesktopAgentVoice.stopAndSend" : "remoteDesktopAgentVoice.talk",
      )}
      testID="remote-desktop-agent-voice-mic"
    >
      <MicGlyph voice={voice} />
    </PressHighlight>
  );
}

function MicGlyph({ voice }: { voice: VoiceMessage }) {
  if (voice.transcribing) return <ThemedSpinner uniProps={micColor} />;
  if (voice.recording) return <ThemedSend size={18} uniProps={micColor} />;
  return <ThemedMic size={20} uniProps={micColor} />;
}

const ThemedGrip = withUnistyles(GripVertical);
const ThemedX = withUnistyles(X);
const ThemedMic = withUnistyles(Mic);
const ThemedSend = withUnistyles(Send);
const ThemedSpinner = withUnistyles(LoadingSpinner);
const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const micColor = (theme: Theme) => ({ color: theme.colors.accentForeground });

const styles = StyleSheet.create((theme) => ({
  layer: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  dock: { position: "absolute", alignItems: "flex-end", gap: theme.spacing[2], maxWidth: 320 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    padding: theme.spacing[1],
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  grip: { height: 40, width: 24, alignItems: "center", justifyContent: "center" },
  duration: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  iconButton: { height: 40, width: 32, alignItems: "center", justifyContent: "center" },
  mic: {
    height: 40,
    width: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.accent,
  },
  micPressed: { opacity: 0.8 },
  micRecording: { borderColor: theme.colors.destructive },
  disabled: { opacity: 0.5 },
}));
