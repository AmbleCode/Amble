import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { Mic, Send, Square, Trash2, X } from "lucide-react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { durationLabel } from "./model";
import type { VoiceMessageController } from "./use-voice-message";

/** The composer's microphone button: tap to start recording a voice message. */
export function VoiceMessageButton({
  controller,
  enabled,
}: {
  controller: VoiceMessageController;
  enabled: boolean;
}) {
  const { t } = useTranslation();
  if (!enabled) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("voiceMessages.record")}
      testID="composer-voice-message-button"
      disabled={controller.busy}
      onPress={() => void controller.start()}
      style={[styles.iconButton, controller.busy && styles.disabled]}
    >
      <Mic size={16} color="#8a8a93" />
    </Pressable>
  );
}

/** While recording or after stopping: time, buttons to stop/cancel or send/discard. */
export function VoiceMessageBar({ controller }: { controller: VoiceMessageController }) {
  const { t } = useTranslation();
  if (controller.phase === "idle") return null;
  const seconds =
    controller.phase === "recording" ? controller.elapsed : (controller.recording?.duration ?? 0);
  const busy = controller.phase === "sending";
  const error = controller.error;
  return (
    <View style={styles.bar} testID="voice-message-bar" accessibilityLiveRegion="polite">
      <View style={styles.row}>
        {controller.phase === "recording" ? (
          <>
            <View style={styles.dot} />
            <Text style={styles.time}>{durationLabel(seconds)}</Text>
            <View style={styles.spacer} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("voiceMessages.stop")}
              testID="voice-message-stop"
              onPress={() => void controller.stop()}
              style={styles.action}
            >
              <Square size={14} color="#ffffff" fill="#ffffff" />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("voiceMessages.cancel")}
              testID="voice-message-cancel"
              onPress={() => void controller.cancel()}
              style={styles.action}
            >
              <X size={16} color="#8a8a93" />
            </Pressable>
          </>
        ) : (
          <>
            <Mic size={14} color="#8a8a93" />
            <Text style={styles.time}>
              {controller.phase === "sending"
                ? t("voiceMessages.sending")
                : t("voiceMessages.ready", { duration: durationLabel(seconds) })}
            </Text>
            <View style={styles.spacer} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("voiceMessages.discard")}
              testID="voice-message-discard"
              disabled={busy}
              onPress={controller.discard}
              style={[styles.action, busy && styles.disabled]}
            >
              <Trash2 size={16} color="#8a8a93" />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("voiceMessages.send")}
              testID="voice-message-send"
              disabled={busy}
              onPress={() => void controller.send()}
              style={[styles.sendButton, busy && styles.disabled]}
            >
              <Send size={14} color="#111318" />
            </Pressable>
          </>
        )}
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error} testID="voice-message-error">
          {error === "too-short"
            ? t("voiceMessages.tooShort")
            : error === "empty"
              ? t("voiceMessages.empty")
              : error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  bar: {
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface1,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  spacer: { flex: 1 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#ef4444" },
  time: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontVariant: ["tabular-nums"],
  },
  action: {
    minWidth: 34,
    minHeight: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 17,
    backgroundColor: theme.colors.surface2,
  },
  sendButton: {
    minWidth: 34,
    minHeight: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 17,
    backgroundColor: theme.colors.accent,
  },
  iconButton: {
    minWidth: 34,
    minHeight: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 17,
  },
  disabled: { opacity: 0.45 },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
}));
