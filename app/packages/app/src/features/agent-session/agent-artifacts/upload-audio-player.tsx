import { useCallback } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { StyleSheet } from "react-native-unistyles";

function formatSeconds(value: number | undefined): string {
  if (!value || !Number.isFinite(value)) return "0:00";
  const total = Math.floor(value);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Minimal playback control for a shared audio recording. */
export function UploadAudioPlayer({ uri }: { uri: string }) {
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  const handlePress = useCallback(() => {
    if (status.playing) {
      player.pause();
      return;
    }
    player.play();
  }, [player, status.playing]);

  return (
    <View style={styles.root} testID="agent-artifact-upload-audio">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={status.playing ? "Pause recording" : "Play recording"}
        onPress={handlePress}
        style={styles.button}
        testID="agent-artifact-upload-audio-toggle"
      >
        <Text style={styles.buttonLabel}>{status.playing ? "Pause" : "Play"}</Text>
      </Pressable>
      <Text style={styles.time}>
        {formatSeconds(status.currentTime)} / {formatSeconds(status.duration)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  button: {
    minHeight: 40,
    minWidth: 84,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  buttonLabel: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, fontWeight: "600" },
  time: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
