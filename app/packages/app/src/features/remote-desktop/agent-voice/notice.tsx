import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import type { VoiceMessage } from "./use-voice-message";

/** One line about the latest thing that happened, the most urgent first. */
function noticeText(voice: VoiceMessage, pickerAvailable: boolean, t: TFunction): string | null {
  if (voice.startError) return t(`message.dictation.${voice.startError}`);
  if (voice.transcriptionFailed) return t("remoteDesktopAgentVoice.transcriptionFailed");
  if (voice.transcribing) return t("remoteDesktopAgentVoice.transcribing");
  if (voice.delivery.state === "sending") return t("remoteDesktopAgentVoice.sending");
  if (voice.delivery.state === "failed") return t("remoteDesktopAgentVoice.sendFailed");
  if (voice.delivery.state === "sent") return t("remoteDesktopAgentVoice.sent");
  if (voice.error && !voice.recording) return voice.error;
  if (voice.unavailable) return voice.unavailable;
  if (!voice.target && !pickerAvailable) {
    return t("remoteDesktopAgentVoice.chooseOutsideFullscreen");
  }
  return null;
}

export function VoiceNotice({
  voice,
  pickerAvailable,
}: {
  voice: VoiceMessage;
  pickerAvailable: boolean;
}) {
  const { t } = useTranslation();
  const text = noticeText(voice, pickerAvailable, t);
  if (!text) return null;
  const { delivery } = voice;
  const transcript =
    delivery.state === "sent" || delivery.state === "failed" ? delivery.text : null;
  const retryable = voice.transcriptionFailed || delivery.state === "failed";
  return (
    <View style={styles.notice} testID="remote-desktop-agent-voice-notice">
      <Text style={styles.text} accessibilityLiveRegion="polite">
        {text}
      </Text>
      {transcript ? (
        <Text style={styles.transcript} numberOfLines={3}>
          {transcript}
        </Text>
      ) : null}
      {retryable ? (
        <View style={styles.actions}>
          <Button size="sm" onPress={voice.retry}>
            {t("common.actions.retry")}
          </Button>
          <Button size="sm" variant="ghost" onPress={voice.discard}>
            {t("remoteDesktopAgentVoice.discard")}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  notice: {
    maxWidth: 280,
    padding: theme.spacing[3],
    gap: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  transcript: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  actions: { flexDirection: "row", gap: theme.spacing[2] },
}));
